#pragma once

#include <drogon/WebSocketController.h>

#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

namespace iot
{
/**
 * Thread-safe registry of WebSocket connections subscribed to device keys.
 * The C++ service only pushes telemetry; it performs no user CRUD.
 */
class WsRegistry
{
public:
    static WsRegistry &Instance();

    void Subscribe(const std::string &device_key,
                   const drogon::WebSocketConnectionPtr &conn);
    void Unsubscribe(const drogon::WebSocketConnectionPtr &conn);
    void Broadcast(const std::string &device_key, const std::string &payload);
    size_t SubscriberCount(const std::string &device_key) const;

private:
    mutable std::mutex mu_;
    std::unordered_map<std::string,
                       std::vector<drogon::WebSocketConnectionPtr>>
        subscribers_;
    std::unordered_map<const drogon::WebSocketConnection *, std::string>
        conn_keys_;
};

class WsController : public drogon::WebSocketController<WsController>
{
public:
    void handleNewMessage(const drogon::WebSocketConnectionPtr &conn,
                          std::string &&message,
                          const drogon::WebSocketMessageType &type) override;
    void handleNewConnection(const drogon::HttpRequestPtr &req,
                             const drogon::WebSocketConnectionPtr &conn) override;
    void handleConnectionClosed(
        const drogon::WebSocketConnectionPtr &conn) override;

    WS_PATH_LIST_BEGIN
    WS_PATH_ADD("/ws", drogon::Get);
    WS_PATH_LIST_END
};
}  // namespace iot
