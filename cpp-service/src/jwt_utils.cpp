#include "jwt_utils.h"

#include <openssl/evp.h>

#include <json/json.h>

#include <array>
#include <chrono>
#include <cstdint>
#include <cstring>

namespace iot
{
namespace
{
const char *const kBase64UrlChars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const std::array<int8_t, 256> &Base64UrlLookup()
{
    static const std::array<int8_t, 256> table = [] {
        std::array<int8_t, 256> t{};
        t.fill(-1);
        for (std::size_t i = 0; i < std::strlen(kBase64UrlChars); ++i)
        {
            t[static_cast<unsigned char>(kBase64UrlChars[i])] =
                static_cast<int8_t>(i);
        }
        return t;
    }();
    return table;
}

std::string Base64UrlDecode(const std::string &in)
{
    std::string out;
    out.reserve(in.size() * 3 / 4 + 3);
    const auto &lookup = Base64UrlLookup();
    std::uint32_t acc = 0;
    int bits = -8;
    for (unsigned char ch : in)
    {
        if (ch == '=')
        {
            break;
        }
        int pos = lookup[ch];
        if (pos < 0)
        {
            return "";
        }
        acc = (acc << 6) | static_cast<std::uint32_t>(pos);
        bits += 6;
        if (bits >= 0)
        {
            out.push_back(static_cast<char>((acc >> bits) & 0xFF));
            bits -= 8;
        }
    }
    return out;
}

std::string Base64UrlEncode(const unsigned char *data, size_t len)
{
    std::string out;
    out.reserve((len + 2) / 3 * 4);
    std::size_t i = 0;
    while (i + 3 <= len)
    {
        std::uint32_t n = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        out.push_back(kBase64UrlChars[(n >> 18) & 0x3F]);
        out.push_back(kBase64UrlChars[(n >> 12) & 0x3F]);
        out.push_back(kBase64UrlChars[(n >> 6) & 0x3F]);
        out.push_back(kBase64UrlChars[n & 0x3F]);
        i += 3;
    }
    if (i + 1 == len)
    {
        std::uint32_t n = data[i] << 16;
        out.push_back(kBase64UrlChars[(n >> 18) & 0x3F]);
        out.push_back(kBase64UrlChars[(n >> 12) & 0x3F]);
    }
    else if (i + 2 == len)
    {
        std::uint32_t n = (data[i] << 16) | (data[i + 1] << 8);
        out.push_back(kBase64UrlChars[(n >> 18) & 0x3F]);
        out.push_back(kBase64UrlChars[(n >> 12) & 0x3F]);
        out.push_back(kBase64UrlChars[(n >> 6) & 0x3F]);
    }
    return out;
}

bool ConstantTimeEquals(const std::string &a, const std::string &b)
{
    if (a.size() != b.size())
    {
        return false;
    }
    unsigned char diff = 0;
    for (std::size_t i = 0; i < a.size(); ++i)
    {
        diff |= static_cast<unsigned char>(a[i] ^ b[i]);
    }
    return diff == 0;
}

bool HmacSha256(const std::string &key,
                const std::string &data,
                unsigned char *out,
                size_t *outLen)
{
    EVP_MAC *mac = EVP_MAC_fetch(nullptr, "HMAC", nullptr);
    if (mac == nullptr)
    {
        return false;
    }
    EVP_MAC_CTX *ctx = EVP_MAC_CTX_new(mac);
    if (ctx == nullptr)
    {
        EVP_MAC_free(mac);
        return false;
    }
    OSSL_PARAM params[2];
    params[0] = OSSL_PARAM_construct_utf8_string(
        const_cast<char *>("digest"), const_cast<char *>("SHA256"), 0);
    params[1] = OSSL_PARAM_construct_end();

    bool ok = EVP_MAC_init(ctx,
                           reinterpret_cast<const unsigned char *>(key.data()),
                           key.size(),
                           params) == 1 &&
              EVP_MAC_update(ctx,
                             reinterpret_cast<const unsigned char *>(data.data()),
                             data.size()) == 1 &&
              EVP_MAC_final(ctx, out, outLen, EVP_MAX_MD_SIZE) == 1;
    EVP_MAC_CTX_free(ctx);
    EVP_MAC_free(mac);
    return ok;
}

bool ParseJson(const std::string &text, Json::Value &root)
{
    Json::CharReaderBuilder builder;
    builder["collectComments"] = false;
    std::unique_ptr<Json::CharReader> reader(builder.newCharReader());
    std::string errors;
    return reader->parse(text.data(),
                         text.data() + text.size(),
                         &root,
                         &errors);
}
}  // namespace

bool VerifyJwtHs256(const std::string &token,
                    const std::string &secret,
                    std::string &subject)
{
    const std::size_t firstDot = token.find('.');
    if (firstDot == std::string::npos)
    {
        return false;
    }
    const std::size_t secondDot = token.find('.', firstDot + 1);
    if (secondDot == std::string::npos)
    {
        return false;
    }
    const std::string headerB64 = token.substr(0, firstDot);
    const std::string payloadB64 =
        token.substr(firstDot + 1, secondDot - firstDot - 1);
    std::string signature = token.substr(secondDot + 1);
    while (!signature.empty() && signature.back() == '=')
    {
        signature.pop_back();
    }

    Json::Value header;
    if (!ParseJson(Base64UrlDecode(headerB64), header))
    {
        return false;
    }
    if (!header.isMember("alg") || header["alg"].asString() != "HS256")
    {
        return false;
    }

    unsigned char mac[EVP_MAX_MD_SIZE];
    size_t macLen = 0;
    const std::string signingInput = headerB64 + "." + payloadB64;
    if (!HmacSha256(secret, signingInput, mac, &macLen))
    {
        return false;
    }
    const std::string expected = Base64UrlEncode(mac, macLen);
    if (!ConstantTimeEquals(expected, signature))
    {
        return false;
    }

    Json::Value payload;
    if (!ParseJson(Base64UrlDecode(payloadB64), payload))
    {
        return false;
    }
    if (payload.isMember("exp") && payload["exp"].isInt64())
    {
        const std::int64_t now =
            std::chrono::duration_cast<std::chrono::seconds>(
                std::chrono::system_clock::now().time_since_epoch())
                .count();
        if (now >= payload["exp"].asInt64())
        {
            return false;
        }
    }
    if (!payload.isMember("sub") || !payload["sub"].isString())
    {
        return false;
    }
    subject = payload["sub"].asString();
    return !subject.empty();
}
}  // namespace iot
