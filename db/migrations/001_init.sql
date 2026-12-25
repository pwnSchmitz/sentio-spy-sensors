-- 001_init.sql — основные таблицы платформы мониторинга датчиков.

CREATE TABLE IF NOT EXISTS users
(
    id            BIGSERIAL PRIMARY KEY,
    email         TEXT UNIQUE NOT NULL,
    password_hash TEXT        NOT NULL,
    role          TEXT        NOT NULL CHECK (role IN ('admin', 'viewer')) DEFAULT 'viewer',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS devices
(
    id         BIGSERIAL PRIMARY KEY,
    device_key TEXT UNIQUE NOT NULL,          -- ключ, которым датчик шлёт телеметрию
    name       TEXT        NOT NULL,
    location   TEXT,
    owner_id   BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    metadata   JSONB       NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS alert_rules
(
    id         BIGSERIAL PRIMARY KEY,
    device_id  BIGINT      NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
    metric     TEXT        NOT NULL,
    condition  TEXT        NOT NULL CHECK (condition IN ('gt', 'lt', 'eq')),
    threshold  DOUBLE PRECISION NOT NULL,
    enabled    BOOLEAN     NOT NULL DEFAULT true,
    created_by BIGINT REFERENCES users (id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS alerts
(
    id           BIGSERIAL PRIMARY KEY,
    rule_id      BIGINT      NOT NULL REFERENCES alert_rules (id) ON DELETE CASCADE,
    device_id    BIGINT      NOT NULL,
    metric       TEXT        NOT NULL,
    value        DOUBLE PRECISION NOT NULL,
    triggered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    acknowledged BOOLEAN     NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_alerts_device_triggered ON alerts (device_id, triggered_at DESC);
CREATE INDEX IF NOT EXISTS idx_alert_rules_device ON alert_rules (device_id);
CREATE INDEX IF NOT EXISTS idx_devices_owner ON devices (owner_id);
