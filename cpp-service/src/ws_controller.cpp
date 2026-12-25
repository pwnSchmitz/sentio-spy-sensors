#include "ws_controller.h"

#include "config.h"
#include "jwt_utils.h"

#include <trantor/utils/Logger.h>

#include <algorithm>

namespace iot
{
namespace
{
constexpr uint16_t kCloseUnauthorized = 4001;
constexpr uint16_t kCloseOriginForbidden = 4003;
}  // namespace

WsRegistry &WsRegistry::Instance()
{
    static WsRegistry instance;
    return instance;
}

void WsRegistry::Subscribe(const std::string &device_key,
                           const drogon::WebSocketConnectionPtr &conn)
{
    std::lock_guard<std::mutex> lock(mu_);
    conn_keys_[conn.get()] = device_key;
    subscribers_[device_key].push_back(conn);
    LOG_INFO << "ws: subscribed conn=" << conn.get() << " device_key="
             << device_key << " (subscribers="
             << subscribers_[device_key].size() << ")";
}

void WsRegistry::Unsubscribe(const drogon::WebSocketConnectionPtr &conn)
{
    std::lock_guard<std::mutex> lock(mu_);
    auto keyIt = conn_keys_.find(conn.get());
    if (keyIt == conn_keys_.end())
    {
        return;
    }
    auto listIt = subscribers_.find(keyIt->second);
    if (listIt != subscribers_.end())
    {
        auto &list = listIt->second;
        list.erase(std::remove_if(list.begin(),
                                  list.end(),
                                  [&conn](const drogon::WebSocketConnectionPtr &c) {
                                      return c.get() == conn.get();
                                  }),
                   list.end());
    }
    conn_keys_.erase(keyIt);
    LOG_INFO << "ws: unsubscribed conn=" << conn.get();
}

void WsRegistry::Broadcast(const std::string &device_key,
                           const std::string &payload)
{
    std::vector<drogon::WebSocketConnectionPtr> targets;
    {
        std::lock_guard<std::mutex> lock(mu_);
        auto it = subscribers_.find(device_key);
        if (it == subscribers_.end())
        {
            return;
        }
        auto &list = it->second;
        list.erase(std::remove_if(list.begin(),
                                  list.end(),
                                  [](const drogon::WebSocketConnectionPtr &c) {
                                      return !c || !c->connected();
                                  }),
                   list.end());
        targets = list;
    }
    for (const auto &conn : targets)
    {
        if (conn && conn->connected())
        {
            try
            {
                conn->send(payload);
            }
            catch (const std::exception &e)
            {
                LOG_WARN << "ws: send failed: " << e.what();
            }
        }
    }
}

size_t WsRegistry::SubscriberCount(const std::string &device_key) const
{
    std::lock_guard<std::mutex> lock(mu_);
    auto it = subscribers_.find(device_key);
    return it == subscribers_.end() ? 0 : it->second.size();
}

void WsController::handleNewMessage(const drogon::WebSocketConnectionPtr &,
                                    std::string &&message,
                                    const drogon::WebSocketMessageType &type)
{
    // Telemetry flows server -> client only; incoming frames are ignored.
    if (type == drogon::WebSocketMessageType::Text)
    {
        LOG_DEBUG << "ws: ignoring client message: " << message;
    }
}

void WsController::handleNewConnection(
    const drogon::HttpRequestPtr &req,
    const drogon::WebSocketConnectionPtr &conn)
{
    const std::string deviceKey = req->getParameter("device_key");
    const std::string token = req->getParameter("token");

    std::string subject;
    if (deviceKey.empty() || !g_app ||
        !VerifyJwtHs256(token, g_app->config.jwt_secret, subject))
    {
        LOG_WARN << "ws: rejected connection, invalid token "
                    "(device_key="
                 << deviceKey << ")";
        conn->shutdown(static_cast<drogon::CloseCode>(kCloseUnauthorized),
                       "unauthorized");
        return;
    }

    const std::string origin = req->getHeader("origin");
    if (g_app && !g_app->config.IsOriginAllowed(origin))
    {
        LOG_WARN << "ws: rejected connection, origin not allowed: " << origin;
        conn->shutdown(static_cast<drogon::CloseCode>(kCloseOriginForbidden),
                       "origin not allowed");
        return;
    }

    WsRegistry::Instance().Subscribe(deviceKey, conn);
    conn->send("{\"type\":\"connected\",\"device_key\":\"" + deviceKey +
               "\",\"sub\":\"" + subject + "\"}");
    LOG_INFO << "ws: connection established for device_key=" << deviceKey
             << " user=" << subject;
}

void WsController::handleConnectionClosed(const drogon::WebSocketConnectionPtr &conn)
{
    WsRegistry::Instance().Unsubscribe(conn);
}
}  // namespace iot
