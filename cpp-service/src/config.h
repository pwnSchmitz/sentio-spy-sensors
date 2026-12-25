#pragma once

#include <cstdlib>
#include <memory>
#include <string>
#include <vector>

namespace iot
{
struct Config
{
    int port{8081};
    std::string pg_conn;
    std::string jwt_secret;
    std::vector<std::string> allowed_origins;

    static Config FromEnv()
    {
        Config c;
        if (const char *v = std::getenv("PORT"))
        {
            c.port = std::atoi(v);
        }
        if (const char *v = std::getenv("PG_CONN"))
        {
            c.pg_conn = v;
        }
        if (c.pg_conn.empty())
        {
            c.pg_conn = "host=postgres port=5432 dbname=iot user=postgres "
                        "password=postgres sslmode=disable";
        }
        if (const char *v = std::getenv("JWT_SECRET"))
        {
            c.jwt_secret = v;
        }
        if (c.jwt_secret.empty())
        {
            c.jwt_secret = "dev-secret-change-me";
        }
        std::string origins =
            "http://localhost:3000,http://localhost:5173,"
            "http://127.0.0.1:3000,http://127.0.0.1:5173";
        if (const char *v = std::getenv("WS_ALLOWED_ORIGINS"))
        {
            origins = v;
        }
        std::string cur;
        for (char ch : origins + ",")
        {
            if (ch == ',')
            {
                if (!cur.empty())
                {
                    c.allowed_origins.push_back(cur);
                    cur.clear();
                }
            }
            else if (ch != ' ')
            {
                cur.push_back(ch);
            }
        }
        return c;
    }

    bool IsOriginAllowed(const std::string &origin) const
    {
        if (origin.empty())
        {
            return true;
        }
        for (const auto &o : allowed_origins)
        {
            if (o == "*" || o == origin)
            {
                return true;
            }
        }
        return false;
    }
};

class ConnPool;
class DbWriter;

// Process-wide state shared by the controllers (created in main.cpp).
struct AppState
{
    Config config;
    std::shared_ptr<DbWriter> writer;
    std::shared_ptr<ConnPool> pool;
};

extern std::shared_ptr<AppState> g_app;
}  // namespace iot
