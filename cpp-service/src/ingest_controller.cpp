#include "ingest_controller.h"

#include "config.h"
#include "db_writer.h"
#include "ws_controller.h"

#include <trantor/utils/Logger.h>

#include <json/json.h>
#include <pqxx/pqxx>

#include <cmath>
#include <set>
#include <utility>

namespace iot
{
namespace
{
const std::set<std::string> kMetrics = {"temperature", "humidity", "pressure"};

Json::Value ErrorJson(const std::string &message)
{
    Json::Value v;
    v["error"] = message;
    return v;
}

std::string JsonToString(const Json::Value &value)
{
    Json::StreamWriterBuilder builder;
    builder["indentation"] = "";
    builder["precision"] = 10;
    return Json::writeString(builder, value);
}

drogon::HttpResponsePtr JsonError(drogon::HttpStatusCode code,
                                  const std::string &message)
{
    auto resp = drogon::HttpResponse::newHttpJsonResponse(ErrorJson(message));
    resp->setStatusCode(code);
    return resp;
}
}  // namespace

void IngestController::Handle(
    const drogon::HttpRequestPtr &req,
    std::function<void(const drogon::HttpResponsePtr &)> &&callback)
{
    if (!g_app || !g_app->writer)
    {
        callback(JsonError(drogon::k500InternalServerError, "service not ready"));
        return;
    }

    auto body = req->getJsonObject();
    if (!body)
    {
        callback(JsonError(drogon::k400BadRequest, "invalid JSON body"));
        return;
    }

    const auto &deviceKeyField = (*body)["device_key"];
    const auto &metricField = (*body)["metric"];
    const auto &valueField = (*body)["value"];

    if (!deviceKeyField.isString())
    {
        callback(JsonError(drogon::k400BadRequest, "device_key must be a string"));
        return;
    }
    if (!metricField.isString())
    {
        callback(JsonError(drogon::k400BadRequest, "metric must be a string"));
        return;
    }
    if (!valueField.isNumeric())
    {
        callback(JsonError(drogon::k400BadRequest, "value must be a number"));
        return;
    }

    const std::string deviceKey = deviceKeyField.asString();
    const std::string metric = metricField.asString();
    const double value = valueField.asDouble();

    if (deviceKey.empty() || deviceKey.size() > 128)
    {
        callback(JsonError(drogon::k400BadRequest,
                           "device_key must be 1..128 characters"));
        return;
    }
    if (kMetrics.count(metric) == 0)
    {
        callback(JsonError(drogon::k400BadRequest,
                           "metric must be one of temperature, humidity, pressure"));
        return;
    }
    if (!std::isfinite(value))
    {
        callback(JsonError(drogon::k400BadRequest, "value must be finite"));
        return;
    }

    // Resolve device_key -> device_id. Unknown keys are rejected with 404.
    int64_t deviceID = 0;
    auto pool = g_app->writer->Pool();
    auto conn = pool ? pool->Acquire() : nullptr;
    if (!conn)
    {
        callback(JsonError(drogon::k503ServiceUnavailable,
                           "database unavailable"));
        return;
    }
    try
    {
        pqxx::work tx(*conn);
        auto row =
            tx.exec_params1("SELECT id FROM devices WHERE device_key = $1",
                            deviceKey);
        deviceID = row[0].as<int64_t>();
        tx.commit();
    }
    catch (const pqxx::unexpected_rows &)
    {
        pool->Release(std::move(conn));
        LOG_WARN << "ingest: unknown device_key=" << deviceKey;
        callback(JsonError(drogon::k404NotFound, "unknown device_key"));
        return;
    }
    catch (const std::exception &e)
    {
        pool->Release(std::move(conn));
        LOG_ERROR << "ingest: device lookup failed: " << e.what();
        callback(JsonError(drogon::k500InternalServerError,
                           "device lookup failed"));
        return;
    }
    pool->Release(std::move(conn));

    const auto now = std::chrono::system_clock::now();

    PendingRow row;
    row.device_id = deviceID;
    row.metric = metric;
    row.ts = now;
    row.value = value;
    g_app->writer->Add(std::move(row));

    Json::Value payload;
    payload["device_id"] = deviceID;
    payload["metric"] = metric;
    payload["value"] = value;
    payload["ts"] = ToIso8601(now);
    const std::string payloadStr = JsonToString(payload);

    WsRegistry::Instance().Broadcast(deviceKey, payloadStr);

    auto resp = drogon::HttpResponse::newHttpJsonResponse(payload);
    resp->setStatusCode(drogon::k202Accepted);
    callback(resp);
}
}  // namespace iot
