-- 003_seed.sql — тестовые пользователи, датчики и правило оповещения.
-- Пароли: admin@example.com / admin123, viewer@example.com / viewer123 (bcrypt, cost 10).

INSERT INTO users (email, password_hash, role)
VALUES ('admin@example.com', '$2a$10$9i0tAj9Mv.AZrc5zSpvWd.QpEYJ4IB2k0DvqKq0wiM7BpZlanGVte', 'admin'),
       ('viewer@example.com', '$2a$10$fK1M2B2GKxFYzdxYkU3WCuzJO7uva3CcQDX.q0hdROaz6XbuQImkK', 'viewer')
ON CONFLICT (email) DO NOTHING;

INSERT INTO devices (device_key, name, location, owner_id, metadata)
VALUES ('sensor-1', 'Датчик 1 — Серверная', 'Серверная, стойка A',
        (SELECT id FROM users WHERE email = 'admin@example.com'),
        '{"model": "DHT-22", "firmware": "1.4.2", "metrics": ["temperature", "humidity"]}'),
       ('sensor-2', 'Датчик 2 — Офис', 'Офис, 2 этаж',
        (SELECT id FROM users WHERE email = 'admin@example.com'),
        '{"model": "BME-280", "firmware": "1.4.2", "metrics": ["temperature", "humidity", "pressure"]}'),
       ('sensor-3', 'Датчик 3 — Склад', 'Склад, зона B',
        (SELECT id FROM users WHERE email = 'admin@example.com'),
        '{"model": "DS18B20", "firmware": "1.4.2", "metrics": ["temperature"]}')
ON CONFLICT (device_key) DO NOTHING;

INSERT INTO alert_rules (device_id, metric, condition, threshold, enabled, created_by)
SELECT d.id, 'temperature', 'gt', 30.0, true, u.id
FROM devices d
         CROSS JOIN users u
WHERE d.device_key = 'sensor-1'
  AND u.email = 'admin@example.com'
  AND NOT EXISTS (SELECT 1 FROM alert_rules r WHERE r.device_id = d.id AND r.metric = 'temperature');
