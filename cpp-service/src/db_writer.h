#pragma once

#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace pqxx
{
class connection;
}

namespace iot
{
// One telemetry sample waiting to be written to PostgreSQL.
struct PendingRow
{
    int64_t device_id{0};
    std::string metric;
    std::chrono::system_clock::time_point ts{};
    double value{0.0};
};

// Formats a time point as ISO8601 with microseconds, e.g.
// "2026-12-24T20:50:09.123456Z".
std::string ToIso8601(std::chrono::system_clock::time_point tp);

// A tiny blocking pool of libpqxx connections. Connections are created lazily
// by the thread that checks one out, so no connection is shared concurrently.
class ConnPool
{
public:
    ConnPool(std::string conn, size_t size);
    ~ConnPool();

    ConnPool(const ConnPool &) = delete;
    ConnPool &operator=(const ConnPool &) = delete;

    std::unique_ptr<pqxx::connection> Acquire();
    void Release(std::unique_ptr<pqxx::connection> conn);

private:
    std::mutex mu_;
    std::condition_variable cv_;
    std::vector<std::unique_ptr<pqxx::connection>> idle_;
    std::string conn_str_;
    size_t max_size_{2};
    size_t created_{0};
    bool shutdown_{false};
};

// Buffers telemetry rows and flushes them to PostgreSQL in batches from a
// background thread (one pqxx::work per batch).
class DbWriter
{
public:
    explicit DbWriter(std::shared_ptr<ConnPool> pool);
    ~DbWriter();

    DbWriter(const DbWriter &) = delete;
    DbWriter &operator=(const DbWriter &) = delete;

    void Start();
    void Stop();
    void Add(PendingRow row);
    size_t PendingCount() const;
    std::shared_ptr<ConnPool> Pool() const
    {
        return pool_;
    }

private:
    void WorkerLoop();
    void Flush(std::vector<PendingRow> batch);

    std::shared_ptr<ConnPool> pool_;
    mutable std::mutex mu_;
    std::condition_variable cv_;
    std::vector<PendingRow> buffer_;
    std::thread worker_;
    bool started_{false};
    bool stop_{false};
};
}  // namespace iot
