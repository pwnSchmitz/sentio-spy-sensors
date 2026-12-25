#pragma once

#include <string>

namespace iot
{
/**
 * Verifies an HS256 JWT (the same secret as the Go service uses).
 * On success returns true and fills `subject` with the "sub" claim.
 * Checks the signature, the "alg" header and the "exp" claim when present.
 */
bool VerifyJwtHs256(const std::string &token,
                    const std::string &secret,
                    std::string &subject);
}  // namespace iot
