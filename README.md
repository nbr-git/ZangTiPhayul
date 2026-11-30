# ZangTi Fayul

Mobile-first web app for adventure and off-beat travel in Kinnaur, Himachal Pradesh: homestays, taxis and ride share, trek guides and climbs, local festivals, and Kinnauri goods.

Vite + React 19 + TypeScript + React Router, with a small Node API (`server/`) that stores shared data in SQLite and pushes live changes to every open browser. The database is seeded with Kinnaur sample data on first start.

## Run

Needs Node 22.13 or newer (the server uses the built-in `node:sqlite`).

```bash
npm install
npm run dev          # API on :8787 + Vite on http://localhost:5173 (proxies /api)
npm run build && npm start   # production: the API serves dist/ on http://localhost:8787
```

## Database

There is no external database server to set up. The API opens one SQLite file, creates any missing tables at startup, and seeds the demo data when the `records` table is empty.

| Setting | Default | Notes |
| --- | --- | --- |
| `ZANGTI_DB` | `data/zangti.db` | SQLite file path; the folder is created if missing. `:memory:` gives a throwaway in-memory database. |
| `ZANGTI_STANDIN_DIR` | `data/drive-standin` | Where uploaded music is kept when Google Drive OAuth is not configured (local stand-in). |
| `ZANGTI_DEV_RESET` | off | `1` lets `POST /api/reset` re-seed without an admin login (used by the e2e tests). |
| `PORT` | `8787` | API port. |

`data/` is gitignored. Delete `data/zangti.db` (and its `-wal`/`-shm` files) to start fresh, or use Admin → Settings → "Reset demo data". The database runs in WAL mode. Mail, Stripe, Google Drive and push are optional: without their env vars the app uses labelled local stand-ins (see `server/mail.ts`, `server/pay.ts`, `server/music.ts`, `server/services.ts`).

### Schema

All times are Unix milliseconds. An order's direct UPI payment (`upi`: stage, QR upload URL, optional UPI ID and UTR) lives inside its `records` JSON and is changed only through `POST /api/orders/:id/upi/{request,qr,transferred,approve,reject}`. App entities are stored as JSON documents in `records`; their shapes are the TypeScript types in `src/data/types.ts`.

| Table | Columns (key in bold) | Holds |
| --- | --- | --- |
| `records` | **`coll`**, **`id`** (composite key), `seq` INTEGER, `data` TEXT (JSON) | One row per entity. `coll` is one of `users`, `posts`, `stays`, `taxis`, `rides`, `guides`, `activities`, `events`, `goods`, `orders`, `messages`, `places`. `seq` keeps insertion order. Users hold a salted password hash, never the password. |
| `meta` | **`key`**, `value` | Counters and settings: `rev` (sync revision), `seq`, `version` (data version), `vapid.public`/`vapid.private` (generated push keys), `drive.link`/`drive.state` (Drive link). |
| `sessions` | **`token`**, `user_id`, `at` | Login sessions (cookie token). Removed on logout and after a password reset. |
| `reset_tokens` | **`hash`**, `user_id`, `expires`, `used` | Password-reset links: SHA-256 of the token, 30-minute expiry, single use. |
| `outbox` | **`id`** (autoincrement), `to_addr`, `from_addr`, `subject`, `body`, `at` | Local stand-in for outgoing mail when SMTP is not configured. |
| `uploads` | **`id`**, `mime`, `bytes` BLOB, `owner`, `at` | Uploaded photos (listings, places, avatars, posts). |
| `tracks` | **`id`**, `title`, `artist`, `mime`, `size`, `storage`, `file_id`, `uploaded_by`, `at` | Valley Radio uploads; `storage` is `google-drive` or `local-standin`, `file_id` points at the Drive file or the stand-in file. |
| `payments` | **`id`**, `user_id`, `data` (JSON), `at` | Payment records for orders: test card, Stripe, or a UPI transfer the business approved. |
| `push_subs` | **`endpoint`**, `user_id`, `sub` (JSON), `at` | Web-push subscriptions. |
| `cache` | **`key`**, `value` (JSON), `at` | Cached road distances and snow forecasts. |

`user_id`, `owner` and `uploaded_by` hold user ids from `records` (`coll = 'users'`); they are not enforced as SQL foreign keys. Re-seeding clears `records`, `sessions`, `payments`, `uploads`, `push_subs` and the music tracks.

## Accounts

| Role | Username | Password |
| --- | --- | --- |
| Admin | `Admin` | `Admin` |
| Business (homestays) | `negi_homestays` | `demo123` |
| Business (taxi) | `tashi_taxi` | `demo123` |
| Business (guide) | `dorje_treks` | `demo123` |
| User | `ankita` | `demo123` |

Admin → Settings → "Reset demo data" restores the original seed.

## Verify

With the dev server running: `npm run verify` drives headless Chrome at 390×844 through the public pages, admin, business and user flows, and writes screenshots to `e2e/shots/`. It expects Chrome at `/usr/local/bin/google-chrome`.

## Layout

- `src/data/` — types, seed data, persisted store, actions (all mutations)
- `src/components/` — app shell and bottom nav, generated SVG landscape art, shared UI, social (posts, share sheet)
- `src/pages/` — one file per area (public home, categories, inbox, history, settings, business, admin)
