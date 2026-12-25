-- 005_seed_extra_devices.sql — добавляет 12 датчиков (итого 15) и историю для них.
-- Идемпотентно: на свежей БД после 003/004 добавляет недостающие устройства,
-- на уже существующем томе (где 001-004 применены ранее) — тоже безопасно.

INSERT INTO devices (device_key, name, location, owner_id, metadata)
SELECT v.device_key,
       v.name,
       v.location,
       u.id,
       v.metadata::jsonb
FROM (VALUES
      ('sensor-4', 'Датчик 4 — Теплица', 'Теплица, ряд 3',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-5', 'Датчик 5 — Кухня', 'Кухня, 1 этаж',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-6', 'Датчик 6 — Спальня', 'Спальня, 2 этаж',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
      ('sensor-7', 'Датчик 7 — Балкон', 'Балкон, 3 этаж',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "pressure"]}'),
      ('sensor-8', 'Датчик 8 — Подвал', 'Подвал, стеллаж 2',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-9', 'Датчик 9 — Чердак', 'Чердак',
       '{"model": "DS18B20", "firmware": "1.4.2", "metrics": ["temperature"]}'),
      ('sensor-10', 'Датчик 10 — Гараж', 'Гараж, ворота',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
      ('sensor-11', 'Датчик 11 — Ванная', 'Ванная, 2 этаж',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-12', 'Датчик 12 — Серверная 2', 'Серверная, стойка B',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
      ('sensor-13', 'Датчик 13 — Склад 2', 'Склад, зона C',
       '{"model": "DS18B20", "firmware": "1.4.2", "metrics": ["temperature"]}'),
      ('sensor-14', 'Датчик 14 — Офис 2', 'Офис, 3 этаж',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
      ('sensor-15', 'Датчик 15 — Улица', 'Улица, входная группа',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "pressure"]}')
     ) AS v(device_key, name, location, metadata)
         CROSS JOIN users u
WHERE u.email = 'admin@example.com'
  AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.device_key = v.device_key);

-- Ещё два правила, чтобы оповещения были разнообразнее.
INSERT INTO alert_rules (device_id, metric, condition, threshold, enabled, created_by)
SELECT d.id, v.metric, v.condition, v.threshold, true, u.id
FROM devices d
         CROSS JOIN users u
         JOIN (VALUES ('sensor-8', 'humidity', 'lt', 15.0),
                      ('sensor-2', 'pressure', 'gt', 1025.0)) AS v(device_key, metric, condition, threshold)
              ON d.device_key = v.device_key
WHERE u.email = 'admin@example.com'
  AND NOT EXISTS (SELECT 1 FROM alert_rules r WHERE r.device_id = d.id AND r.metric = v.metric);

-- История за 2 часа для устройств, у которых её ещё нет (новые датчики).
INSERT INTO telemetry (device_id, ts, metric, value)
SELECT d.id,
       now() - (g.minute || ' minutes')::interval,
       m.metric,
       CASE m.metric
           WHEN 'temperature' THEN round((18.0 + 6.0 * sin(g.minute / 12.0) + random() * 3.0)::numeric, 2)
           WHEN 'humidity' THEN round((40.0 + 15.0 * sin(g.minute / 18.0) + random() * 4.0)::numeric, 2)
           WHEN 'pressure' THEN round((1010.0 + 6.0 * cos(g.minute / 22.0) + random())::numeric, 2)
           END
FROM devices d
         CROSS JOIN generate_series(1, 120) AS g (minute)
         CROSS JOIN LATERAL jsonb_array_elements_text(d.metadata -> 'metrics') AS m (metric)
WHERE NOT EXISTS (SELECT 1 FROM telemetry t WHERE t.device_id = d.id);
