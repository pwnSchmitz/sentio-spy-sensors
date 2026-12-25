#include <drogon/drogon.h>
#include <trantor/utils/Logger.h>

#include "config.h"
#include "db_writer.h"
#include "ingest_controller.h"
#include "ws_controller.h"

namespace iot
{
std::shared_ptr<AppState> g_app;
}

int main()
{
    drogon::app().setLogLevel(trantor::Logger::kInfo);

    auto config = iot::Config::FromEnv();

    auto pool = std::make_shared<iot::ConnPool>(config.pg_conn, 2);
    auto writer = std::make_shared<iot::DbWriter>(pool);
    writer->Start();

    iot::g_app = std::make_shared<iot::AppState>();
    iot::g_app->config = config;
    iot::g_app->writer = writer;
    iot::g_app->pool = pool;

    drogon::app().registerHandler(
        "/health",
        [](const drogon::HttpRequestPtr &,
           std::function<void(const drogon::HttpResponsePtr &)> &&callback) {
            Json::Value body;
            body["status"] = "ok";
            callback(drogon::HttpResponse::newHttpJsonResponse(body));
        },
        {drogon::Get});

    drogon::app().addListener("0.0.0.0", config.port);
    LOG_INFO << "cpp-service listening on 0.0.0.0:" << config.port;
    drogon::app().run();

    writer->Stop();
    LOG_INFO << "cpp-service stopped";
    return 0;
}
