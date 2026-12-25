#include "db_writer.h"

#include <trantor/utils/Logger.h>

#include <pqxx/pqxx>

#include <cstdio>
#include <ctime>
#include <iomanip>
#include <sstream>
#include <utility>

namespace iot
{
namespace
{
constexpr auto kFlushInterval = std::chrono::milliseconds(500);
}

std::string ToIso8601(std::chrono::system_clock::time_point tp)
{
    const std::time_t t = std::chrono::system_clock::to_time_t(tp);
    const auto micros = std::chrono::duration_cast<std::chrono::microseconds>(
                            tp.time_since_epoch())
                            .count() %
                        1000000;
    std::tm tm{};
    gmtime_r(&t, &tm);
    char buf[40];
    std::snprintf(buf,
                  sizeof(buf),
                  "%04d-%02d-%02dT%02d:%02d:%02d.%06lldZ",
                  tm.tm_year + 1900,
                  tm.tm_mon + 1,
                  tm.tm_mday,
                  tm.tm_hour,
                  tm.tm_min,
                  tm.tm_sec,
                  static_cast<long long>(micros));
    return std::string(buf);
}

ConnPool::ConnPool(std::string conn, size_t size)
    : conn_str_(std::move(conn)), max_size_(size == 0 ? 2 : size)
{
}

ConnPool::~ConnPool()
{
    {
        std::lock_guard<std::mutex> lock(mu_);
        shutdown_ = true;
    }
    cv_.notify_all();
    std::vector<std::unique_ptr<pqxx::connection>> rest;
    {
        std::lock_guard<std::mutex> lock(mu_);
        rest.swap(idle_);
    }
    for (auto &c : rest)
    {
        c.reset();
    }
}

std::unique_ptr<pqxx::connection> ConnPool::Acquire()
{
    std::unique_lock<std::mutex> lock(mu_);
    cv_.wait(lock, [this] {
        return shutdown_ || !idle_.empty() || created_ < max_size_;
    });
    if (shutdown_)
    {
        return nullptr;
    }
    if (!idle_.empty())
    {
        auto conn = std::move(idle_.back());
        idle_.pop_back();
        return conn;
    }
    ++created_;
    lock.unlock();
    try
    {
        return std::make_unique<pqxx::connection>(conn_str_);
    }
    catch (...)
    {
        lock.lock();
        --created_;
        cv_.notify_all();
        throw;
    }
}

void ConnPool::Release(std::unique_ptr<pqxx::connection> conn)
{
    if (!conn)
    {
        return;
    }
    std::lock_guard<std::mutex> lock(mu_);
    if (shutdown_)
    {
        --created_;
    }
    else if (conn->is_open())
    {
        idle_.push_back(std::move(conn));
    }
    else
    {
        --created_;
    }
    cv_.notify_all();
}

DbWriter::DbWriter(std::shared_ptr<ConnPool> pool) : pool_(std::move(pool))
{
}

DbWriter::~DbWriter()
{
    Stop();
}

void DbWriter::Start()
{
    std::lock_guard<std::mutex> lock(mu_);
    if (started_)
    {
        return;
    }
    started_ = true;
    stop_ = false;
    worker_ = std::thread([this] { WorkerLoop(); });
    LOG_INFO << "db writer started (flush interval 500ms)";
}

void DbWriter::Stop()
{
    {
        std::lock_guard<std::mutex> lock(mu_);
        if (!started_)
        {
            return;
        }
        stop_ = true;
    }
    cv_.notify_all();
    if (worker_.joinable())
    {
        worker_.join();
    }
    started_ = false;
}

void DbWriter::Add(PendingRow row)
{
    {
        std::lock_guard<std::mutex> lock(mu_);
        buffer_.push_back(std::move(row));
    }
    cv_.notify_all();
}

size_t DbWriter::PendingCount() const
{
    std::lock_guard<std::mutex> lock(mu_);
    return buffer_.size();
}

void DbWriter::WorkerLoop()
{
    std::unique_lock<std::mutex> lock(mu_);
    while (!stop_)
    {
        cv_.wait_for(lock, kFlushInterval, [this] {
            return stop_ || !buffer_.empty();
        });
        if (stop_)
        {
            break;
        }
        std::vector<PendingRow> batch;
        batch.swap(buffer_);
        if (batch.empty())
        {
            continue;
        }
        lock.unlock();
        Flush(std::move(batch));
        lock.lock();
    }
    // Final flush of everything that arrived before shutdown.
    std::vector<PendingRow> tail;
    tail.swap(buffer_);
    if (!tail.empty())
    {
        lock.unlock();
        Flush(std::move(tail));
    }
}

void DbWriter::Flush(std::vector<PendingRow> batch)
{
    if (batch.empty() || !pool_)
    {
        return;
    }
    auto conn = pool_->Acquire();
    if (!conn)
    {
        LOG_ERROR << "db writer: no connection available, dropping "
                  << batch.size() << " rows";
        return;
    }
    try
    {
        pqxx::work tx(*conn);
        auto stream = pqxx::stream_to::raw_table(
            tx, "telemetry", "device_id, ts, metric, value");
        for (const auto &row : batch)
        {
            stream << std::make_tuple(
                row.device_id, ToIso8601(row.ts), row.metric, row.value);
        }
        stream.complete();
        tx.commit();
        LOG_INFO << "db writer: flushed " << batch.size()
                 << " telemetry rows to PostgreSQL";
    }
    catch (const std::exception &e)
    {
        LOG_ERROR << "db writer: flush failed: " << e.what();
    }
    pool_->Release(std::move(conn));
}
}  // namespace iot
