# Rodavo

Доска объявлений о продаже авто, мото, фургонов и автодомов в Испании: сайт и устанавливаемое веб-приложение (PWA) на испанском, английском и русском.

Свой бренд, тексты, дизайн и код. Функционально закрывает задачи AUTO.RIA, но ничего оттуда не копирует (почему это важно: `docs/LEGAL.md`).

## Запуск на компьютере

```sh
npm ci
DEMO_MODE=true npm run db:migrate
DEMO_MODE=true npm run db:seed
DEMO_MODE=true npm run dev      # http://localhost:3000
```

Нужен Node 22+. База не нужна: без `DATABASE_URL` используется встроенный Postgres в `.data/`.

Демо-аккаунты (пароль `RodavoDemo2026`): `admin@rodavo.test`, `moderador@rodavo.test`, `comprador@rodavo.test`, `vendedor@rodavo.test`, `dealer0@rodavo.test`. Машины, дилеры и реклама в демо вымышленные, оплата имитируется.

## Запуск на сервере

```sh
cp .env.example .env    # заполнить
docker compose up -d --build
```

Перед приложением нужен HTTPS-прокси (Caddy, nginx, Cloudflare) и `TRUST_PROXY=true`. Webhook Stripe: `https://домен/api/stripe/webhook`. Первого администратора назначает команда:

```sh
docker compose run --rm migrate npx tsx scripts/make-admin.ts correo@ejemplo.com
```

`DEMO_MODE=true` на настоящем сайте включать нельзя: он отключает подтверждение почты и подставляет бесплатную оплату.

## Проверки

```sh
npm run typecheck && npm test && npm run test:e2e
```

## Документы

- `docs/LAUNCH.md`: что сделать до открытия
- `docs/LEGAL.md`: требования закона и источники
- `docs/MARKET.md`: рынок, конкуренты, цены
- `docs/CONVENTIONS.md`: правила кода
