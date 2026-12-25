-- 006_seed_more_devices.sql — добавляет ещё 25 датчиков (sensor-16..sensor-40),
-- итого 40. Идемпотентно: безопасно применять и на свежей БД после 005,
-- и на уже работающем томе.

-- Индекс по ts нужен для агрегаций по часам (дашборд, тепловая карта).
CREATE INDEX IF NOT EXISTS telemetry_ts_idx ON telemetry (ts DESC);

INSERT INTO devices (device_key, name, location, owner_id, metadata)
SELECT v.device_key,
       v.name,
       v.location,
       u.id,
       v.metadata::jsonb
FROM (VALUES
      ('sensor-16', 'Датчик 16 — Теплица 2', 'Теплица, ряд 5',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-17', 'Датчик 17 — Крыша', 'Крыша, южная сторона',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "pressure"]}'),
      ('sensor-18', 'Датчик 18 — Подвал 2', 'Подвал, стеллаж 5',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-19', 'Датчик 19 — Офис 3', 'Офис, 4 этаж',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
      ('sensor-20', 'Датчик 20 — Склад 3', 'Склад, зона D',
       '{"model": "DS18B20", "firmware": "1.4.2", "metrics": ["temperature"]}'),
      ('sensor-21', 'Датчик 21 — Гараж 2', 'Гараж, у ворот',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-22', 'Датчик 22 — Спальня 2', 'Спальня, 3 этаж',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
      ('sensor-23', 'Датчик 23 — Кухня 2', 'Кухня, 2 этаж',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-24', 'Датчик 24 — Чердак 2', 'Чердак, северная сторона',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "pressure"]}'),
      ('sensor-25', 'Датчик 25 — Балкон 2', 'Балкон, 4 этаж',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "pressure"]}'),
      ('sensor-26', 'Датчик 26 — Ванная 2', 'Ванная, 3 этаж',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-27', 'Датчик 27 — Серверная 3', 'Серверная, стойка C',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
      ('sensor-28', 'Датчик 28 — Стойка A', 'Серверная, стойка A1',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "pressure"]}'),
      ('sensor-29', 'Датчик 29 — Стойка B', 'Серверная, стойка B2',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "pressure"]}'),
      ('sensor-30', 'Датчик 30 — Котельная', 'Котельная, котёл 2',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
      ('sensor-31', 'Датчик 31 — Конференц-зал', 'Конференц-зал, центр',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
      ('sensor-32', 'Датчик 32 — Переговорная', 'Переговорная 1',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-33', 'Датчик 33 — Архив', 'Архив, стеллаж 1',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-34', 'Датчик 34 — Коридор', 'Коридор, 2 этаж',
       '{"model": "DS18B20", "firmware": "1.4.2", "metrics": ["temperature"]}'),
      ('sensor-35', 'Датчик 35 — Лестница', 'Лестница, проём',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "pressure"]}'),
      ('sensor-36', 'Датчик 36 — Паркинг', 'Паркинг, секция 2',
       '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
      ('sensor-37', 'Датчик 37 — Вход 2', 'Входная группа, дверь 2',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "pressure"]}'),
      ('sensor-38', 'Датчик 38 — Двор', 'Двор, въезд',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
      ('sensor-39', 'Датчик 39 — Крыша 2', 'Крыша, северная сторона',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "pressure"]}'),
      ('sensor-40', 'Датчик 40 — Серверная 4', 'Серверная, стойка D',
       '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}')
     ) AS v(device_key, name, location, metadata)
         CROSS JOIN users u
WHERE u.email = 'admin@example.com'
  AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.device_key = v.device_key);

-- Ещё два правила для новых датчиков.
INSERT INTO alert_rules (device_id, metric, condition, threshold, enabled, created_by)
SELECT d.id, v.metric, v.condition, v.threshold, true, u.id
FROM devices d
         CROSS JOIN users u
         JOIN (VALUES ('sensor-20', 'temperature', 'gt', 30.0),
                      ('sensor-16', 'humidity', 'lt', 20.0)) AS v(device_key, metric, condition, threshold)
              ON d.device_key = v.device_key
WHERE u.email = 'admin@example.com'
  AND NOT EXISTS (SELECT 1 FROM alert_rules r WHERE r.device_id = d.id AND r.metric = v.metric);

-- История за 2 часа для устройств без телеметрии (все новые датчики).
INSERT INTO telemetry (device_id, ts, metric, value)
SELECT d.id,
       now() - (g.minute || ' minutes')::interval,
       m.metric,
       CASE m.metric
           WHEN 'temperature' THEN round((17.0 + 5.0 * sin(g.minute / 14.0) + random() * 2.5)::numeric, 2)
           WHEN 'humidity' THEN round((45.0 + 12.0 * sin(g.minute / 16.0) + random() * 3.5)::numeric, 2)
           WHEN 'pressure' THEN round((1009.0 + 7.0 * cos(g.minute / 20.0) + random() * 1.2)::numeric, 2)
           END
FROM devices d
         CROSS JOIN generate_series(1, 120) AS g (minute)
         CROSS JOIN LATERAL jsonb_array_elements_text(d.metadata -> 'metrics') AS m (metric)
WHERE NOT EXISTS (SELECT 1 FROM telemetry t WHERE t.device_id = d.id);
