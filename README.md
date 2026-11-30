# ZangTi Fayul

Mobile-first web app for adventure and off-beat travel in Kinnaur, Himachal Pradesh: homestays, taxis and ride share, trek guides and climbs, local festivals, and Kinnauri goods.

Vite + React 19 + TypeScript + React Router. All data lives in the browser (`localStorage`), seeded with Kinnaur sample data on first open — no backend or accounts needed.

## Run

```bash
npm install
npm run dev          # http://localhost:5173 (also exposed on your LAN for phone testing)
npm run build && npm run preview   # production build on http://localhost:4173
```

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
