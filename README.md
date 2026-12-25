<img width="2559" height="1098" alt="image" src="https://github.com/user-attachments/assets/5344df43-1913-4599-bc64-0dcce457286f" /># Sentio — платформа мониторинга IoT-датчиков

**Sentio** (от лат. «чувствую») — учебная платформа мониторинга датчиков: веб-сайт,
C++-сервис телеметрии и Go-бэкенд с PostgreSQL.

Три элемента, развёрнутых одной командой через `docker-compose`:

```
┌──────────────────────┐   REST + JWT   ┌────────────────────┐
│  Веб-сайт (React)    │ ──────────────▶ │  Go-сервис :8080    │
│  React 18 + TS+Vite  │ ◀────────────── │  chi, pgx, JWT,     │
│  TanStack Query,     │   WebSocket+JWT │  фоновая проверка   │
│  Recharts            │                 │  правил → alerts    │
└──────────────────────┘                 └─────────┬──────────┘
        │ WebSocket (JWT)                         │
        ▼                                          ▼
┌──────────────────────┐                 ┌────────────────────┐
│  C++-сервис :8081    │ ────────────────▶ │   PostgreSQL 16     │
│  Drogon + libpqxx    │   батчевая запись │  партиции telemetry │
│  POST /ingest, /ws   │                 │  JSONB, FK CASCADE  │
└──────────────────────┘                 └────────────────────┘
```

- **C++-сервис** — только приём телеметрии, WebSocket-push и батчевая запись в PostgreSQL. Никакого CRUD и регистрации.
- **Go-сервис** — вся бизнес-логика: пользователи, JWT, датчики, правила, оповещения, история телеметрии, фоновая проверка правил.
- **Веб-сайт** — отображение и вызовы API. Авторизация обязательна.
- **Симулятор** — отдельный бинарный файл Go-сервиса (`/simulator`), который раз в
  1.5 с отправляет правдоподобные показания всех 40 датчиков в C++-сервис
  (`POST /ingest`). Так телеметрия и график в реальном времени работают «из коробки»
  без настоящих устройств. Отключается переменной `SIMULATOR_ENABLED=false`.
  
<img width="2559" height="1098" alt="image" src="https://github.com/user-attachments/assets/3e6ff768-c137-49f0-a42a-16139544fa6e" />

## Стек

| Слой | Технологии |
| --- | --- |
| Веб | React 18, TypeScript, Vite, TanStack Query, Recharts, React Router, Axios, нативный WebSocket |
| C++-сервис | C++20, Drogon 1.9, libpqxx 7.8, OpenSSL (HS256), CMake |
| Go-сервис | Go 1.22+, chi, pgx/v5, golang-jwt/jwt/v5, bcrypt |
| БД | PostgreSQL 16, партиционирование `telemetry` по месяцам, JSONB, составные индексы, FK `ON DELETE CASCADE` |
| Инфра | docker-compose, SQL-миграции в `db/migrations` |

## Быстрый старт

Требуется только Docker с плагином Compose.

```bash
cd project
docker compose up --build
```

Первый сборочный этап C++-сервиса компилирует Trantor, libpqxx и Drogon — это занимает
несколько минут. После запуска:

- веб-сайт: http://localhost:3000
- Go-сервис: http://localhost:8080 (`GET /health`)
- C++-сервис: http://localhost:8081 (`GET /health`)
- PostgreSQL: `localhost:5432`, пользователь/пароль/БД `postgres`/`postgres`/`iot`

Миграции из `db/migrations` применяются автоматически при первом создании объёма
PostgreSQL (каталог монтируется в `/docker-entrypoint-initdb.d`). Они идемпотентны,
и Go-сервис применяет их ещё и при старте (учёт в `schema_migrations`) — поэтому,
если вы обновили проект и появились новые миграции, делать ничего не нужно:
они применятся к существующей базе. `docker compose down -v` нужен только для
полного сброса данных.

### Тестовые учётки

| Email | Пароль | Роль |
| --- | --- | --- |
| `admin@example.com` | `admin123` | admin (создание/удаление датчиков и правил) |
| `viewer@example.com` | `viewer123` | viewer (только просмотр) |

### Остановка и чистый перезапуск

```bash
docker compose down            # остановить
docker compose down -v         # остановить и удалить данные БД (миграции применятся заново)
```

## Проверка работы

### 1. Логин и получение JWT

```bash
curl -s -X POST http://localhost:8080/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"admin123"}'
```

Ответ: `{"token":"…","user":{"id":1,"email":"admin@example.com","role":"admin"}}`.

### 2. Приём телеметрии (C++-сервис)

```bash
curl -s -X POST http://localhost:8081/ingest \
  -H 'Content-Type: application/json' \
  -d '{"device_key":"sensor-1","metric":"temperature","value":31.5}'
```

Ответ `202 Accepted`: `{"device_id":1,"metric":"temperature","value":31.5,"ts":"…"}`.

Датчики из сида: `sensor-1` … `sensor-40` (все принадлежат admin, у части есть
`pressure`/`humidity`, у части только `temperature` — состав задан в `metadata.metrics`).

### 3. WebSocket (push в реальном времени)

Прямое подключение к C++-сервису:

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"admin123"}' | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')

npx -y wscat -c "ws://localhost:8081/ws?device_key=sensor-1&token=$TOKEN"
```

В другой консоли отправьте показание через `POST /ingest` — оно появится в `wscat`
без перезагрузки. Подключение с невалидным токеном закрывается с кодом `401`/`4001`.

На сайте WebSocket используется на странице `/sensors/:id`; при обрыве соединение
переустанавливается через 3 секунды.

### 4. Фоновая проверка правил (Go-сервис)

Раз в 5 секунд Go-сервис сравнивает последнее значение каждой включённой метрики
с порогом правила. При срабатывании создаётся запись в `alerts` (не чаще одного
оповещения на правило в течение 60 секунд). В сиде есть правила
`sensor-1 / temperature > 30`, `sensor-2 / pressure > 1025`, `sensor-8 / humidity < 15`.

### 5. Симуляция показаний

Контейнер `simulator` читает устройства из PostgreSQL и раз в `SIMULATOR_INTERVAL`
(по умолчанию 1500 мс) отправляет каждому датчику его метрики: базовое значение плюс
дрейф и редкие аномалии, чтобы правила срабатывали естественно. Запуск вручную:

```bash
docker compose run --rm simulator
# или локально при поднятой БД:
PG_CONN="postgres://postgres:postgres@localhost:5432/iot?sslmode=disable" \
CPP_INGEST_URL=http://localhost:8081 SIMULATOR_INTERVAL=1500ms \
  go run ./go-service/cmd/simulator
```

## Веб-интерфейс

Название системы — **Sentio**, логотип — градиентная плашка с пульсом (SVG, анимирован).

| Страница | Что есть |
| --- | --- |
| `/dashboard` | KPI (всего/онлайн/офлайн/активные оповещения), средние по метрикам с min/max, тепловая карта оповещений за 24 ч, график активности телеметрии по часам, топ нарушений, последние оповещения, устройства без связи, «обновлено N сек назад». **Редактируемая сетка**: кнопка «Редактировать» — виджеты двигаются за «гамбургер» и растягиваются за правый нижний угол, перемещение анимировано плавно; раскладка сохраняется в `localStorage` (`sentio-dashboard-layout`), есть «Сбросить». |
| `/console` | **Общая консоль** шлюза: экран для обращения ко всем датчикам — `list [filter] [on|off|enabled]`, `use <key|id|all>`, `status`, `metrics`, `telemetry`, `enable|disable <key|all>`, `rules`, `alerts`, `thresholds`, `group <metric>`, `top`, `health`, `scan`, `broadcast`, `ping`, `theme`, `date`, `whoami`, `echo`, `clear`, `exit` (26 команд в `help`), история ↑↓, Tab, `&&`. |
| `/sensors` | 40 карточек в сетке 5 колонок, спарклайны 30 мин, поиск, фильтры онлайн/офлайн/«проблемные», сортировка (имя, статус, оповещения, метрики), закреплённые звёздочкой, плитка/таблица, создание/удаление (admin), кнопка обновления. |
| `/sensors/:id` | Живой график по WebSocket, текущее значение и тренд, метрики, диапазоны 15 мин/1 ч/6 ч/24 ч, линии порогов, линия тренда и прогноз +1 ч, сравнение с другим датчиком, экспорт CSV/PNG, пауза live и переподключение, копирование сводки, последние точки, метаданные, **консоль датчика**. |
| `/rules` | CRUD, вкл/выкл одного и пакетно, дублирование, фильтр по статусу и датчику, сортировка, панель покрытия по метрикам. |
| `/alerts` | Активные/все, подтвердить один/все, график частоты за 24 ч, фильтры по датчику и метрике. |

Глобально: тёмная/светлая тема (сохраняется), поиск по датчикам по **Ctrl+K**,
тосты о новых оповещениях, анимированные иконки и карточки.

### Общая консоль шлюза

На отдельном экране `/console` — терминал, который общается со **всеми** датчиками
сразу (а не только с выбранным на странице `/sensors/:id`). Он берёт данные из
реального API: список датчиков, статусы, телеметрия, правила и оповещения.

```bash
help                       # 26 команд
list                       # все 40 датчиков: статус, модель, локация
use sensor-1               # выбрать датчик (или use all)
status                     # онлайн/офлайн, последний контакт, аптайм
telemetry temperature 5    # последние 5 значений
disable sensor-1 && status sensor-1   # выключить и проверить
disable all && enable all              # пакетно
group temperature          # мин/среднее/макс по всем датчикам
health                     # сводка по системе
```

`enable`/`disable` (синонимы `on`/`off`) **реально меняют признак включённости**:
`PATCH /api/sensors/{id}` с телом `{"enabled": true|false}` (только `admin`,
иначе 403). Симулятор читает `devices.enabled` и перестаёт слать телеметрию
выключенным датчикам (список перечитывается каждые 10 с, перезапуск не нужен).

### Консоль датчика

На странице каждого датчика есть терминал: он имитирует подключение к устройству
(`Sentio Edge CLI`). Команды можно объединять через `&&` (следующая выполняется,
только если предыдущая успешна). Работают: история (↑/↓), автодополнение (Tab),
`Ctrl+L` — очистка.

```
help && status && telemetry 5
```

Полный список — командой `help` (28 пунктов): `info`, `status`, `metrics`,
`telemetry [n]`, `history <metric> [n]`, `avg|min|max <metric>`, `rules`,
`alerts [n]`, `thresholds`, `log [n]`, `ping`, `net`, `battery`, `firmware`,
`uptime`, `config`, `reboot`, `ota <version>`, `theme [dark|light]`, `date`,
`whoami`, `echo`, `clear`, `exit`, `ls`, `cat`, `sudo`.

Данные консоль берёт из реального API (устройство, телеметрия, правила,
оповещения), а «устройственные» параметры (RSSI, батарея, аптайм, прошивка)
выводит детерминированно из ключа датчика — они одинаковы между запросами.

## API Go-сервиса (:8080)

Все эндпоинты, кроме `/api/auth/login` и `/api/auth/register`, требуют
заголовок `Authorization: Bearer <JWT>`.

| Метод | Путь | Роль | Описание |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | — | Регистрация (`email`, `password`), роль `viewer` |
| POST | `/api/auth/login` | — | Логин, возвращает `token` и `user` |
| GET | `/api/me` | любая | Текущий пользователь |
| GET | `/api/sensors` | любая | Датчики пользователя: последние значения, онлайн/офлайн |
| POST | `/api/sensors` | admin | Создать датчик (`device_key`, `name`, `location`, `metadata`) |
| DELETE | `/api/sensors/:id` | admin | Удалить датчик (каскадно с телеметрией) |
| PATCH | `/api/sensors/:id` | admin | Включить/выключить: `{"enabled": bool}` |
| GET | `/api/sensors/:id/telemetry?metric=&from=&to=` | любая | История `{ts,value}` ASC, лимит 5000 |
| GET | `/api/rules` | любая | Правила пользователя |
| POST | `/api/rules` | admin | Создать правило (`device_id`, `metric`, `condition`, `threshold`) |
| PATCH | `/api/rules/:id` | admin | `{"enabled": true/false}` |
| DELETE | `/api/rules/:id` | admin | Удалить правило |
| GET | `/api/alerts` | любая | Оповещения, `triggered_at DESC` |
| GET | `/api/stats` | любая | Агрегаты для дашборда: счётчики, средние, оповещения/телеметрия по часам, топ правил |
| PATCH | `/api/alerts/:id/ack` | admin | Подтвердить оповещение |

## API C++-сервиса (:8081)

| Метод | Путь | Описание |
| --- | --- | --- |
| POST | `/ingest` | Приём телеметрии → 202, буфер → батч в PG, push в WS |
| GET | `/ws?device_key=…&token=…` | WebSocket; невалидный JWT → close `4001` |
| GET | `/health` | `{"status":"ok"}` |

## Схема БД

- `users`, `devices`, `alert_rules`, `alerts` — обычные таблицы с FK
  (`devices.owner_id → users ON DELETE CASCADE`, `alert_rules.device_id → devices ON DELETE CASCADE`,
  `alerts.rule_id → alert_rules ON DELETE CASCADE`).
- `telemetry` — partitioned by range `ts` (по месяцам), PK `(id, ts)`,
  индекс `(device_id, metric, ts DESC)`; партиции создаются на ±диапазон вокруг
  текущего месяца плюс `telemetry_default`.
- Миграции: `001_init.sql`, `002_partitions.sql`, `003_seed.sql`,
  `004_seed_telemetry.sql` (2 часа демонстрационной истории для графиков).

## Структура репозитория

```
project/
├── docker-compose.yml
├── db/migrations/           # 001..006 SQL-миграции
├── cpp-service/             # Drogon + libpqxx: /ingest, /ws, батчевая запись
│   ├── CMakeLists.txt
│   ├── Dockerfile
│   └── src/{main,ingest_controller,ws_controller,db_writer,jwt_utils,config}.*
├── go-service/              # chi + pgx + JWT + фоновый чекер правил
│   ├── cmd/server/main.go
│   ├── cmd/simulator/main.go  # симулятор показаний → POST /ingest
│   ├── Dockerfile
│   └── internal/{api,store,alerts,config}
└── web/                     # React + TS + Vite
    ├── src/{api,ws,auth,pages,components}
    ├── Dockerfile
    └── vite.config.ts
```

## Переменные окружения

| Сервис | Переменная | По умолчанию |
| --- | --- | --- |
| Go | `PORT` | `8080` |
| Go | `PG_CONN` | `postgres://postgres:postgres@postgres:5432/iot?sslmode=disable` |
| Go | `JWT_SECRET` | `dev-secret-change-me` |
| Go | `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` |
| C++ | `PORT` | `8081` |
| C++ | `PG_CONN` | `host=postgres port=5432 dbname=iot user=postgres password=postgres sslmode=disable` |
| C++ | `JWT_SECRET` | `dev-secret-change-me` (должен совпадать с Go) |
| C++ | `WS_ALLOWED_ORIGINS` | `http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173` (`*` — разрешить все) |
| Web | `VITE_API_URL` | `http://localhost:8080` |
| Web | `VITE_WS_URL` | `ws://localhost:8081` |
| Go | `MIGRATIONS_DIR` | `/app/db/migrations` |
| Simulator | `SIMULATOR_ENABLED` | `true` |
| Simulator | `SIMULATOR_INTERVAL` | `1500ms` |
| Simulator | `SIMULATOR_REFRESH` | `10s` — как часто перечитывать список датчиков (учитывает `enabled`) |
| Simulator | `CPP_INGEST_URL` | `http://cpp-service:8081` |

**Важно:** `JWT_SECRET` у Go и C++ должен быть одинаковым — C++-сервис проверяет
JWT тем же HS256-секретом.

### Режим прокси (опционально)

По умолчанию браузер обращается к сервисам напрямую (`http://localhost:8080`,
`ws://localhost:8081`). Если нужно same-origin решение (один хост, превью,
удалённый запуск), задайте `VITE_API_URL=` (пустое значение) и `VITE_WS_URL=`
(пустое значение) — запросы уйдут на тот же хост, что и страница.
Тогда Vite-девсервер проксирует:

- `/api/*` → `VITE_PROXY_API` (по умолчанию `http://go-service:8080`);
- `/ws` → `VITE_PROXY_WS` (по умолчанию `http://cpp-service:8081`, WebSocket).

Цели прокси можно переопределить теми же переменными `VITE_PROXY_API` /
`VITE_PROXY_WS` (например, на `http://127.0.0.1:8080`, если Vite запущен вне
Docker-сети).

## Локальная разработка без Docker (кратко)

```bash
# PostgreSQL
createdb iot
psql -d iot -f db/migrations/001_init.sql   # и далее 002…006

# Go
cd go-service && PG_CONN=… JWT_SECRET=dev-secret-change-me go run ./cmd/server

# C++ (нужны Drogon и libpqxx)
cd cpp-service && cmake -S . -B build && cmake --build build && ./build/cpp_service

# Web
cd web && npm install && npm run dev        # http://localhost:3000
```

## Как проверить чек-лист

1. `docker compose up --build` — 4 контейнера поднимаются.
2. Миграции видны в логах postgres; `telemetry` — partitioned table.
3. Логин на сайте → JWT в `localStorage`, `ProtectedRoute` защищает страницы.
4. Под `viewer` кнопки создания/удаления скрыты, API возвращает 403.
5. `POST /ingest` → в логах C++-сервиса `db writer: flushed N telemetry rows…`.
6. Страница `/sensors/1` получает push по WebSocket, график и текущее значение
   обновляются без перезагрузки.
7. WebSocket с плохим токеном закрывается с кодом `4001`.
8. Отправьте `temperature > 30` для `sensor-1` → через ≤5 с в `GET /api/alerts`
   появится оповещение.
9. `GET /api/sensors` возвращает `last_values` и `online`.
