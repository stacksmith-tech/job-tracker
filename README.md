# Job Application Tracker

A local-first tracker for the job hunt: list + Kanban board, CSV round-trip, resume files, and a profile parsed from that resume **without an LLM**.

**Live demo:** [job-tracker-kappa-orpin.vercel.app](https://job-tracker-kappa-orpin.vercel.app) (sign-in required)

The GitHub repo is **private**. The demo is public; create an account or sign in to get in.

## Screenshots

Seed data (`SeedCo-*`), not a real pipeline.

**List** — search, status filter, Visit / Edit / Archive:

![Applications list](docs/list.png)

**Board** — columns by status, move arrows follow the board left-to-right:

![Kanban board](docs/board.png)

**Application detail** — notes timeline (newest first), then edit / archive:

![Application notes timeline](docs/detail.png)

**Profile** — parse PDF/DOCX locally, confirm before save:

![Profile from resume](docs/profile.png)

## Features

- Custom email + password sign in / sign up / sign out backed by Postgres (`scrypt` password hashing + HTTP-only DB session cookies)
- Applications scoped to the signed-in `userId` (nobody else sees your rows)
- Create, list, board, edit, delete (delete is permanent)
- **Visit** opens the job URL in a new tab
- Status pipeline: Wishlist → Applied → Interview → Offer, plus Rejected
- Board move buttons; arrows match column order (Wishlist all `→`, Rejected all `←`)
- **Archive** / **Restore** — default list and board hide archived rows; `?archived=1` is archived-only
- **Notes timeline** on `/applications/[id]` (add / delete). The old single `notes` field is copied into the timeline once on first open
- **CSV** export + import (same columns). Export is **active rows only**. Import upserts by `id` for the signed-in user
- **Resume** (`/settings/resume`) — one PDF or `.docx` per user, 5 MB, stored on Vercel Blob in production
- **Profile** (`/settings/profile`) — **Parse from resume** uses local heuristics (no OpenAI / no paid AI). Confirm, then save
- Vitest isolation tests (mocked auth + real auth unit tests, real Postgres `job_tracker_test`)
- Local seed script (`SeedCo-*` apps for your local account)

Not in this repo: LLM matching, OCR for scanned PDFs, cover letters, email reminders, @mentions on notes.

## Stack

| Piece | Choice |
|---|---|
| App | Next.js 16 App Router, TypeScript, React 19 |
| UI | Tailwind CSS, shadcn/ui |
| Auth | Custom email/password (`scrypt` + SHA-256 Postgres sessions, `proxy.ts` route guard) |
| Data | Prisma 6 + Postgres (Docker locally, Neon in production) |
| Files | Vercel Blob (`resumes/<userId>/<uuid>.pdf\|docx`); `UPLOAD_DRIVER=local` uses `./uploads` |
| Tests | Vitest 3 |

## Architecture (short)

- **Server Actions** for mutations (applications, notes, archive, resume, profile, CSV import). Route handlers for CSV export and resume download.
- **Auth isolation:** `requireUserId()` verifies the HTTP-only session cookie against Postgres. Every query/mutation includes `userId`. Tests assert user B cannot touch user A’s rows, files, profile, or notes.
- **Neon:** the app reads `DATABASE_URL` only (pooled). Schema is applied with `prisma db push` (no `prisma/migrations` folder). For Neon, run push against the **unpooled** URL.
- **Blob:** serverless has no durable disk. Uploads go to Blob; downloads go through `/api/resumes/[id]` after an ownership check. The store may be public at the bucket level; the app still auth-gates downloads.
- **CSV upsert:** matching `id` you own → update. `id` missing or not found for you → **create** (new id). Another user’s `id` → skip. Status accepts `APPLIED` or board labels (`Applied`, `Reject`).
- **Resume parse:** PDF via `unpdf`, DOCX by unzipping `word/document.xml`. Regex/heuristics for email, phone, LinkedIn/GitHub, name, `City, ST`, skills heading, summary. **No LLM.** Empty extract → “try a text-based PDF.” Sample file: `fixtures/sample-resume.pdf`.

## Local setup

Needs **Node 20+** and **Docker** (Compose) for local Postgres.

```bash
cp .env.example .env.local
docker compose up -d
npm install
npx prisma db push && npx prisma generate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), create an account at `/sign-up`, then head to `/applications` or `/applications/board`.

**Seed** (refuses cloud `DATABASE_URL` unless you override):

```bash
# SEED_USER_EMAIL=you@example.com in .env.local (or SEED_USER_ID=...)
npm run seed
```

**Tests** (uses Docker DB `job_tracker_test`, never the app database):

```bash
npm test
```

## Environment variables

Names only — copy from `.env.example`. Never commit real values.

| Variable | Local | Production |
|---|---|---|
| `DATABASE_URL` | Docker Postgres | **Required.** Pooled Neon URL |
| `DATABASE_URL_UNPOOLED` | unused by the app | For `db push` only (not read at runtime) |
| `BLOB_READ_WRITE_TOKEN` | optional if `UPLOAD_DRIVER=local` | **Required** for resume upload |
| `UPLOAD_DRIVER` | `local` or `blob` | Do not set (Vercel always blob) |
| `SEED_USER_EMAIL` / `SEED_USER_ID` | your local account | **Do not set** |
| `SEED_ALLOW_PRODUCTION` | unset | **Do not set** |
| `TEST_DATABASE_URL` | optional override for `npm test` | **Do not set** |

No AI keys. Profile parse is local.

## Project layout

```
.env.example          Env names (no secrets)
app/                  App Router
app/actions/          Server Actions (auth-scoped)
app/api/resumes/      Authenticated resume download
app/sign-in/          Custom email/password sign-in page
app/sign-up/          Custom account creation page
components/           Header, auth shell/forms, app forms, shadcn/ui
docs/                 README screenshots
fixtures/             Sample resume PDF for parse tests
lib/                  Auth/sessions, stores, CSV, resume parse, notes
prisma/schema.prisma  User, Session, Application, ApplicationNote, Resume, Profile
proxy.ts              Session cookie guard (Next.js 16)
docker-compose.yml    Local Postgres 16
```
