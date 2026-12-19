# SIDEWAYS SYNDICATE — DevOps

> Владелец: DevOps / build-инженер. Связанные документы: `SECURITY.md`, `QA.md`, `PRODUCTION.md`.

## 1. Структура репозитория

Сейчас прототип живёт в папке `drift/` монорепозитория (корень — отдельное Next.js-приложение, его **не трогаем**). Целевая раскладка:

```
drift/
  package.json            # скрипты: typecheck, test, build (+ dev, lint, e2e)
  package-lock.json       # обязательно в git — CI использует npm ci
  tsconfig.json
  vite.config.ts
  index.html
  src/
    physics/              # шины, подвеска, диф — чистый TS без DOM, тестируется в vitest
    tuning/               # детали, карточки, расчёт до/после, PI-класс
    economy/              # цены, награды, реставрация, вылазки
    input/                # клавиатура, Gamepad API, профили устройств, ребайнд
    render/               # Three.js сцена, погода, render scale
    ui/                   # меню, HUD, фокус-навигация
    save/                 # localStorage, миграции версий сейва
    data/                 # JSON/TS-таблицы машин, деталей, локаций
  tests/                  # vitest (unit/integration)
  e2e/                    # Playwright
  docs/                   # BRIEF, PRODUCTION, SECURITY, DEVOPS, QA, UX
  .github-ci-drift.yml    # перенести в .github/workflows/drift-ci.yml
  src-tauri/              # (позже) обёртка Tauri для десктопа
```

Принцип: `physics/`, `tuning/`, `economy/` не импортируют Three.js и DOM — этот же код потом запускается в Node для серверной верификации реплеев и симуляции экономики.

Будущий бэкенд — отдельный репозиторий или `services/` в монорепо (решает техдир): `services/auth`, `services/economy`, `services/store`, `services/leaderboard`, `services/replay-verifier`.

## 2. Ветвление

- **Trunk-based**: основная ветка `main`, всегда зелёная и собираемая.
- Короткие фича-ветки `feat/…`, `fix/…`, живут ≤ 3 дней; PR с обязательным зелёным CI и 1 ревью (2 — для `physics/`, `economy/`, `save/`, платёжного кода).
- Незаконченные фичи — за feature flag, а не в долгоживущих ветках.
- Релизы: ветка `release/x.y` отрезается от `main` на code freeze; в неё — только cherry-pick фиксов. Теги `vX.Y.Z` (SemVer; для Steam билдов также build number).
- Защита `main`: запрет force-push, обязательные проверки, linear history (squash merge).
- Conventional Commits → автогенерация CHANGELOG и патчноутов.
- Для UE5-продакшна: Git + LFS или Perforce (Helix Core) для бинарных ассетов — **Perforce рекомендуем**, когда арт-команда > 5 человек (lock-файлы на .uasset).

## 3. CI

### 3.1 Стадии

| Стадия | Команда | Когда | Порог |
|---|---|---|---|
| Install | `npm ci` | Всегда | lock-файл обязателен |
| Lint | `npm run lint` (ESLint + Prettier check) | Всегда (как появится скрипт) | 0 ошибок |
| Typecheck | `npm run typecheck` (`tsc --noEmit`) | Всегда | 0 ошибок |
| Unit/Integration | `npm test` (vitest) | Всегда | 100% проходят; покрытие `physics/tuning/economy` ≥ 80% |
| Build | `npm run build` (vite) | Всегда | Размер бандла: алерт при росте > 10% |
| E2E | `npx playwright test` | PR в `main`, nightly | Смоук-сценарии из `QA.md` |
| Perf | Playwright + сбор кадров на эталонной сцене | Nightly на self-hosted раннере с GPU | Бюджеты из `QA.md` |
| Security | `npm audit --audit-level=high`, gitleaks, Dependabot | Всегда / еженедельно | 0 high/critical |
| Package | Tauri-сборки Win/Linux/macOS | Теги `v*` и nightly | Подписанные артефакты |

Стартовый workflow — `drift/.github-ci-drift.yml` (install → typecheck → test → build). Перенести в `.github/workflows/drift-ci.yml`.

### 3.2 Правила для workflow

- `permissions: contents: read` по умолчанию; расширять только в конкретном джобе (например, `contents: write` для релиза).
- Actions — минимум на мажорные версии (`@v4`); для релизных джобов — пиннинг на SHA коммита.
- `concurrency` — отменять устаревшие прогоны одной ветки.
- Кэш npm через `actions/setup-node` (`cache: npm`, `cache-dependency-path: drift/package-lock.json`).
- Никаких секретов в PR из форков; `pull_request_target` не используем.

## 4. Упаковка для десктопа

### 4.1 Tauri vs Electron

| | **Tauri 2** (рекомендуем) | Electron |
|---|---|---|
| Размер установщика | ~5–15 МБ + ассеты | ~80–150 МБ + ассеты |
| Рендер | Системный WebView: WebView2 (Win), WebKitGTK (Linux), WKWebView (macOS) | Встроенный Chromium — одинаковый везде |
| WebGL/WebGPU | Зависит от системного WebView; на Linux WebKitGTK слабее по WebGL-производительности | Предсказуемо, WebGPU доступен |
| Gamepad API | Работает в WebView2 и WKWebView; на WebKitGTK — проверять, возможно потребуется нативный плагин (gilrs) через Tauri-команды | Стабильно (Chromium) |
| Безопасность | Rust-бэкенд, явный allowlist команд (capabilities), меньше поверхность | Node в главном процессе — нужна дисциплина (contextIsolation, без nodeIntegration) |
| Steamworks | Через Rust-крейт (`steamworks-rs`) | Через `steamworks.js`/`greenworks` |
| Память | Меньше | Больше (~150–300 МБ базово) |

**Решение:** Tauri для прототипа/демо в Steam (Next Fest). Риск — Linux WebKitGTK: если Gamepad API или WebGL-перф на Linux/Steam Deck не устроят, на Linux собираем Electron либо выносим ввод в нативный плагин. Продакшн-игра всё равно переезжает на UE5 (нативные сборки из UE, Tauri/Electron не нужны).

### 4.2 Пайплайн сборки

```
tag v*  ──► matrix:
             windows-latest  → tauri build → .msi/.exe (NSIS) → подпись → артефакт
             ubuntu-22.04    → tauri build → .AppImage/.deb   → (опц. GPG-подпись) → артефакт
             macos-14        → tauri build → .app/.dmg (universal) → подпись + нотаризация → артефакт
          ──► steam-upload (ручной аппрув окружения "steam") → steamcmd → ветка beta
```

### 4.3 Подпись кода

- **Windows:** сертификат OV/EV или Azure Trusted Signing (ключ в облаке, не на машине разработчика). Без подписи SmartScreen пугает игроков. Подпись `signtool` с timestamp-сервером.
- **macOS:** Apple Developer ID Application + `notarytool` + staple. Без нотаризации Gatekeeper блокирует запуск. Hardened runtime + entitlements (сеть, без лишнего).
- **Linux:** подпись не обязательна; для Steam достаточно депота. Для прямых загрузок — GPG-подпись + SHA256SUMS.
- Ключи — в KMS/HSM; джоб подписи запускается только в защищённом окружении (GitHub Environment с ревьюером), OIDC-доступ к KMS.

### 4.4 Steam: депоты и steamcmd

- App ID + депоты: `depot_win`, `depot_linux`, `depot_mac` (+ общий `depot_content` для ассетов, когда вырастет).
- VDF-скрипты в репозитории (`steam/app_build.vdf`, `steam/depot_*.vdf`) без секретов.
- Загрузка: отдельный билд-аккаунт Steam с минимальными правами (только загрузка билдов, **не** установка на live-ветку), Steam Guard через сохранённый `config.vdf` в секрете CI.
  ```
  steamcmd +login $STEAM_BUILD_USER +run_app_build ../steam/app_build.vdf +quit
  ```
- Ветки Steam: `internal` (пароль, ежедневно) → `beta` (плейтестеры) → `default` (live). Перевод на `default` — **руками** в Steamworks человеком с правами релиз-менеджера.
- Steam Deck: проверка «Verified» (контроллер-глифы, текст ≥ 9 px при 1280×800, без лаунчера).

## 5. Крэш-репорты

- **Прототип (веб/Tauri):** Sentry JS SDK — ошибки, unhandled rejections, breadcrumbs (последние экраны меню, загрузка машины), source maps загружаются в CI и **не** публикуются в билде. Скраббинг ПДн (`beforeSend` удаляет пути пользователя, ник).
- **UE5-продакшн:** Backtrace (нативная интеграция с UE Crash Reporter, minidump, символы) или Sentry Native. Символы (PDB/dSYM) загружаются из CI на каждый релизный билд.
- Метрики: crash-free sessions ≥ 99.5% (бета), ≥ 99.8% (релиз). Алерт при падении на 0.3 п.п. за сутки.
- Согласие: отправка крэшей — включена по умолчанию с уведомлением при первом запуске; можно выключить в настройках.

## 6. Телеметрия

- События: `session_start`, `run_end` (режим, машина, погода, счёт, длительность), `tuning_change` (деталь, до/после PI), `scout_end` (тип локации, находки), `restore_stage`, `store_view`/`store_purchase_attempt`, `settings_change` (UI scale, color-blind, устройство ввода), `fps_sample` (p50/p1 каждые 60 с), `input_device` (тип, VID/PID без серийника).
- Схема событий версионируется (JSON Schema), валидатор в CI.
- Батчинг на клиенте, отправка раз в 60 с/при выходе, подпись HMAC (см. `SECURITY.md`).
- Хранилище: ClickHouse / BigQuery; дашборды: воронка первой сессии, время до первой реставрации, кривая заработка $ против цен деталей, частота смены шин по погоде.
- Опт-аут в настройках; без согласия — только технически необходимое.

## 7. Feature flags и удалённые конфиги

- Сервис: Unleash (self-hosted) / ConfigCat / LaunchDarkly. В прототипе — локальный JSON `flags.json` + переопределение через `?flags=` в dev.
- Что под флагами: новые режимы, новые машины, магазин (**kill switch** «заморозить магазин»), выдача наград, экспериментальная шинная модель, сезонные ивенты.
- Удалённые конфиги баланса: цены деталей, награды, тайминги реставрации — подписанный JSON с CDN, версионированный; клиент — только отображение, сервер — правда.
- Флаги чистим: у каждого флага владелец и дата удаления.

## 8. Live-ops бэкенд (эскиз)

```
             ┌──────────── CDN (конфиги, патчноуты) ────────────┐
Клиент ──► API Gateway (TLS, WAF, rate limit, JWT) ──┬─► Auth Service ──► Steam Web API (AuthenticateUserTicket)
                                                     ├─► Economy Service ──► Postgres (ledger, инвентарь)
                                                     ├─► Store Service ──► Steam ISteamMicroTxn
                                                     ├─► Leaderboard Service ──► Redis (sorted sets) + Postgres
                                                     ├─► Gameplay/Run Service ──► очередь ──► Replay Verifier (headless физика)
                                                     ├─► Scout/Restore Service (серверный RNG, таймеры ready_at)
                                                     └─► Telemetry Ingest ──► Kafka/PubSub ──► ClickHouse/BigQuery
```

| Сервис | Ответственность | Хранилище | Ключевые моменты |
|---|---|---|---|
| Auth | Steam ticket → JWT (15 мин) + refresh (30 дн), баны | Postgres | Никаких своих паролей |
| Economy | Балансы $, REP, ◆; инвентарь машин/деталей; мастерство | Postgres, append-only ledger | Транзакции SERIALIZABLE, идемпотентные ключи |
| Store | SKU, цены, InitTxn/FinalizeTxn, сверка `GetReport`, возвраты | Postgres | Цены только на сервере, kill switch |
| Leaderboard | Рейтинги по трассе/погоде/классу PI | Redis + Postgres | Запись только после верификации реплея |
| Replay Verifier | Пересимуляция реплеев | S3-хранилище реплеев | Горизонтальное масштабирование воркеров |
| Scout/Restore | Генерация находок, таймеры этапов | Postgres | RNG на сервере |
| Telemetry | Приём и валидация событий | Kafka → DWH | Не влияет на экономику |

Стек по умолчанию: Go или TypeScript (Node) + Postgres + Redis, контейнеры в Kubernetes (или managed: Cloud Run / ECS для старта), IaC — Terraform, наблюдаемость — OpenTelemetry + Grafana/Prometheus + Loki.

## 9. Окружения

| Окружение | Для чего | Данные | Платежи | Деплой |
|---|---|---|---|---|
| `local` | Разработка | Моки, docker-compose | Нет | Вручную |
| `dev` | Интеграция фич | Синтетика | Нет | Каждый merge в `main` |
| `staging` | QA, плейтесты, нагрузка | Синтетика / анонимизированный срез | Steam **sandbox** | Ежедневно / по тегу RC |
| `production` | Игроки | Реальные | Steam live | По тегу, ручной аппрув, canary |

- Конфигурация через переменные окружения, секреты — Secret Manager; никаких прод-ключей в staging.
- Steam-ветки клиента соответствуют окружениям: `internal` → `dev`, `beta` → `staging`/canary, `default` → `production`.

## 10. Релизы и откат

- **Бэкенд:** blue/green или canary (5% → 25% → 100% за 1–2 часа) с автооткатом при росте 5xx/латентности. Миграции БД — только обратно-совместимые (expand → migrate → contract), чтобы откат кода не требовал отката схемы.
- **Клиент (Steam):** откат = в Steamworks выставить предыдущий build ID на ветку `default` (минуты). Всегда держим последние 5 билдов. Сейвы — версионированные с миграциями вперёд; новый билд не должен ломать сейв, который откатный билд сможет прочитать (или делаем бэкап сейва перед миграцией).
- **Конфиги/флаги:** откат через версию конфига или выключение флага — без билда.
- **Экономика:** ошибочные начисления откатываются компенсирующими записями в ledger, не правкой строк.
- **Runbook** на каждый тип инцидента; дежурство (on-call) с EA; постмортем в течение 5 рабочих дней.
