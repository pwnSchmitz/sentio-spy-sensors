-- 004_seed_telemetry.sql — демонстрационная история телеметрии за последние 2 часа,
-- чтобы графики на сайте были наполнены сразу после первого запуска.

INSERT INTO telemetry (device_id, ts, metric, value)
SELECT d.id,
       now() - (g.minute || ' minutes')::interval,
       m.metric,
       CASE m.metric
           WHEN 'temperature' THEN round((20.0 + 5.0 * sin(g.minute / 10.0) + random() * 2.0)::numeric, 2)
           WHEN 'humidity' THEN round((45.0 + 10.0 * sin(g.minute / 15.0) + random() * 3.0)::numeric, 2)
           WHEN 'pressure' THEN round((1013.0 + 5.0 * cos(g.minute / 20.0) + random())::numeric, 2)
           END
FROM devices d
         CROSS JOIN generate_series(1, 120) AS g (minute)
         CROSS JOIN (VALUES ('temperature'), ('humidity'), ('pressure')) AS m (metric)
WHERE NOT EXISTS (SELECT 1 FROM telemetry t WHERE t.device_id = d.id);
