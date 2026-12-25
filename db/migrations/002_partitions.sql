-- 002_partitions.sql — партиционирование telemetry по времени (RANGE, по месяцам).
-- Создаём партиции от трёх месяцев назад до двенадцати месяцев вперёд,
-- плюс DEFAULT-партиция для данных вне этого диапазона.

CREATE TABLE IF NOT EXISTS telemetry
(
    id        BIGSERIAL,
    device_id BIGINT      NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
    ts        TIMESTAMPTZ NOT NULL DEFAULT now(),
    metric    TEXT        NOT NULL,
    value     DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (id, ts)
) PARTITION BY RANGE (ts);

CREATE INDEX IF NOT EXISTS idx_telemetry_device_metric_ts
    ON telemetry (device_id, metric, ts DESC);

DO $$
DECLARE
    d          date;
    part_name  text;
    part_start date;
    part_end   date;
BEGIN
    FOR d IN SELECT generate_series(
                       date_trunc('month', now())::date - interval '3 months',
                       date_trunc('month', now())::date + interval '12 months',
                       interval '1 month')::date
        LOOP
            part_name := 'telemetry_' || to_char(d, 'YYYY_MM');
            part_start := d;
            part_end := d + interval '1 month';
            EXECUTE format(
                    'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.telemetry FOR VALUES FROM (%L) TO (%L)',
                    part_name, part_start, part_end);
        END LOOP;
END $$;

-- Ловим всё, что не попало в месячные партиции.
CREATE TABLE IF NOT EXISTS telemetry_default PARTITION OF telemetry DEFAULT;
