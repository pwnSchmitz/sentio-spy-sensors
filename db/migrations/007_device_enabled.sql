-- 007_device_enabled.sql — флаг «датчик включён». Выключенный датчик не
-- участвует в симуляции и помечается в интерфейсе, а его онлайн-статус
-- постепенно становится «офлайн», когда прекращается поток телеметрии.

ALTER TABLE devices ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT true;
