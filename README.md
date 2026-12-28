# foliohaus
FolioHaus — Curated editorial online bookstore built with React, TypeScript, Express, and SQLite.

**Tagline:** *Curated shelves. Zero algorithmic noise.*

## Tech stack

- **Client:** React 18 + Vite 6 + TypeScript, React Router 6, Tailwind CSS v4 (via `@tailwindcss/vite`, alongside the custom editorial design-token CSS), Lucide icons, Zod (client form validation)
- **Server:** Node.js 22 + Express 4 + TypeScript (run with `tsx`), SQLite via better-sqlite3 (WAL mode), bcryptjs (cost 12), jsonwebtoken, Zod, helmet, cors, express-rate-limit
- **Tests:** Vitest + Supertest (backend, against a throwaway temp database), Vitest (frontend unit tests for cart math, stock capping, URL state, cover generation)

FolioHaus is a V1 independent bookstore with an editorial storefront (curated shelves,
URL-synced catalogue, reading samples, verified-buyer reviews), persistent cart + checkout
with server-side atomic stock reservation, customer accounts with order tracking and
printable receipts, and a role-based admin operations portal (inventory CRUD, order
fulfillment, promo management, CSV exports).

## Quick start

Requirements: Node.js 22+ and npm.

```bash
npm install
cp .env.example server/.env   # optional locally; defaults work for dev
npm run dev                   # API on :3001 (0.0.0.0), Vite on :5173 (0.0.0.0)
```

Open the Vite URL (printed by the dev server, typically http://localhost:5173).
The Vite dev server proxies `/api/*` to the Express API on port 3001 — browser code
only ever calls relative `/api/...` paths.

> **Sandbox note:** in some sandboxed environments the `better-sqlite3` prebuilt binary
> cannot be fetched during install. If `node -e "require('better-sqlite3')"` fails after
> install, rebuild it locally with:
> `cd node_modules/better-sqlite3 && npx node-gyp rebuild --release --nodedir=/usr/local`
> (adjust `--nodedir` to your Node install if needed). On a normal machine `npm install`
> fetches a prebuilt binary automatically.

### Demo accounts (seeded, local dev defaults)

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@foliohaus.demo` | `Admin123!` |
| Reader | `reader@foliohaus.demo` | `Reader123!` |

These fallbacks are used **only** outside production and only when the env vars are unset.
In production, `JWT_SECRET` and `ADMIN_PASSWORD` are required and the server fails fast without them.

### Demo promo codes

- `WELCOME10` — 10% off, no minimum
- `READER15` — 15% off orders of $40.00+
- `FREESHIP` — free shipping

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | API (tsx watch, :3001) + Vite (:5173) together |
| `npm run build` | Type-check and build server (`server/dist`) and client (`client/dist`) |
| `npm start` | Run the built API (`server/dist/index.js`) |
| `npm run seed` | Run the idempotent seed script |
| `npm test` | Server Vitest/Supertest suite + client Vitest suite |
| `npm run test -w server` | API tests only (auth/RBAC, filters, promos, atomic checkout, CSV…) |
| `npm run test -w client` | Cart math, stock capping, URL-state, cover generator tests |

## Environment variables

See [`.env.example`](.env.example). Copy to `server/.env` and fill in real values for anything beyond local dev.

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `3001` | API port |
| `HOST` | `0.0.0.0` | API bind address (preview-friendly) |
| `DB_PATH` | `./data/foliohaus.db` | SQLite file (WAL mode); `:memory:` supported for tests |
| `JWT_SECRET` | — | Required in production |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | demo values (dev only) | Seeded admin account |
| `DEMO_READER_PASSWORD` | `Reader123!` (dev only) | Seeded demo reader |
| `NODE_ENV` | `development` | Set `production` for fail-fast secret checks |

## Architecture

```
client/                     # React + TypeScript + Vite SPA
  src/lib/                  # api client, cart math, URL catalogue state, cover generator
  src/context/              # Auth + Cart (localStorage + cross-tab `storage` sync)
  src/components/           # Header/footer, BookCard, CartDrawer, SampleReader, states
  src/pages/                # Home, Catalogue, Book detail, Cart, Checkout, Account, Admin
server/
  src/db/                   # SQLite schema (better-sqlite3, WAL, FK ON) + idempotent seed
  src/routes/               # auth, catalogue, orders/promos, admin (RBAC)
  src/services/             # atomic checkout/cancel, promo engine, payment simulation
  src/middleware/           # JWT auth (requireAuth/requireAdmin), error handler
  tests/                    # Supertest + Vitest API tests against a temp DB
```

Key guarantees:

- **Money is integer cents everywhere** — prices, discounts, shipping, totals; never floats in the DB.
- **Atomic checkout** — stock is decremented with `UPDATE … WHERE id = ? AND stock >= ?`
  inside a single better-sqlite3 transaction; any failed line rolls back the whole order
  (HTTP 409). The server recomputes every price and total from SQLite and never trusts the client.
- **RBAC on the server** — every `/api/admin/*` route verifies the JWT signature *and* `role === 'admin'`;
  roles cannot be set via register/profile payloads (strict Zod schemas reject them).
- **Security basics** — parameterized SQL only, bcrypt (cost 12), `helmet()`, rate limiting on
  `/api/auth/*`, Zod validation on every body/query/param, consistent `{ data }` / `{ error: { code, message } }` responses.
- **Deterministic covers** — every seeded book gets a unique inline SVG/data-URI cover from
  `coverGenerator.ts`; there are no external image URLs to break.
- **Payments are simulated** — the `mock_card` adapter (`server/src/services/payments.ts`) records
  only a masked demo reference. No real card processing exists in V1.

## Seed data

24 books across 6 genres, 4 curated shelves (*Quiet Rainy-Day Fiction*, *Systems & Craft*,
*Modern History Worth Keeping*, *Short Reads Under 220 Pages*), 3 promo codes, demo admin +
reader accounts, sample reviews, and 4 sample orders (pending / processing / shipped / delivered).
The catalogue intentionally includes 2 low-stock titles and 1 out-of-stock title for edge-case testing.
Seeding is idempotent and also runs automatically on server boot.

## API overview

Base path `/api`, JSON envelope `{ data: … }` / `{ error: { code, message, details? } }`.

- `GET /api/health`
- Auth: `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PATCH /auth/me`
- Catalogue: `GET /books` (q, genre multi, format, mood, price range, in-stock, sort, shelf, pagination),
  `GET /books/:slug`, `GET /shelves`, `GET /shelves/:slug`
- Reviews/wishlist: `GET|POST /books/:slug/reviews`, `DELETE /reviews/:id`,
  `GET /wishlist`, `POST|DELETE /wishlist/:bookId`
- Promos: `POST /promos/validate`
- Orders: `POST /orders` (atomic), `GET /orders/mine`, `GET /orders/:orderNumber`,
  `POST /orders/:orderNumber/cancel` (restores stock)
- Admin (JWT + admin role): `GET /admin/stats`, `POST|PATCH|DELETE /admin/books[/:id]`,
  `GET /admin/orders`, `PATCH /admin/orders/:id/status`,
  `GET|POST|PATCH /admin/promos[/:id]`,
  `GET /admin/export/orders.csv`, `GET /admin/export/low-stock.csv`

## Screenshots

Placeholders — drop captures into `docs/screenshots/` and link them here:

- [ ] Home — hero, curated shelves, featured grid
- [ ] Catalogue — filters, URL-synced state, pagination
- [ ] Book detail — metadata, stock badge, reading sample drawer
- [ ] Cart drawer + `/cart` page
- [ ] Checkout — simulated payment section, order summary
- [ ] Account — My Orders timeline, printable receipt
- [ ] Admin — dashboard KPIs/chart, books & inventory, orders, promos

## Milestones

M1 scaffolding → M2 schema & seed → M3 auth/RBAC/catalogue API → M4 atomic checkout & order
lifecycle → M5 editorial storefront → M6 cart/checkout/account → M7 admin portal & CSV →
M8 tests, security audit, production build. Each milestone was compiled and tested before moving on.

## Notes on payments & taxes

V1 demo pricing is tax-inclusive (`tax_cents = 0` on orders, totals remain exact integer cents).
`mock_card` is a clearly-labelled simulation adapter; swap `getPaymentAdapter` for a real
provider behind the same interface when production payments are required.
