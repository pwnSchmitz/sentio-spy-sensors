#pragma once

#include <drogon/HttpController.h>

namespace iot
{
/**
 * POST /ingest — accepts telemetry from sensors, buffers it for a batched
 * PostgreSQL write and pushes it to WebSocket subscribers.
 */
class IngestController : public drogon::HttpController<IngestController>
{
public:
    void Handle(
        const drogon::HttpRequestPtr &req,
        std::function<void(const drogon::HttpResponsePtr &)> &&callback);

    METHOD_LIST_BEGIN
    ADD_METHOD_TO(IngestController::Handle, "/ingest", drogon::Post);
    METHOD_LIST_END
};
}  // namespace iot
