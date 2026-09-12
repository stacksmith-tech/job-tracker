# Job Application Tracker

A local-first tracker for the job hunt: list + Kanban board, CSV round-trip, resume files, and a profile parsed from that resume **without an LLM**.

**Live demo:** [job-tracker-kappa-orpin.vercel.app](https://job-tracker-kappa-orpin.vercel.app) (sign-in required)

The GitHub repo is **private**. The demo is public; you still need a Clerk account to get in.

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

- Sign in / sign up / sign out with **Clerk**
- Applications scoped to the signed-in Clerk `userId` (nobody else sees your rows)
- Create, list, board, edit, delete (delete is permanent)
- **Visit** opens the job URL in a new tab
- Status pipeline: Wishlist → Applied → Interview → Offer, plus Rejected
- Board move buttons; arrows match column order (Wishlist all `→`, Rejected all `←`)
- **Archive** / **Restore** — default list and board hide archived rows; `?archived=1` is archived-only
- **Notes timeline** on `/applications/[id]` (add / delete). The old single `notes` field is copied into the timeline once on first open
- **CSV** export + import (same columns). Export is **active rows only**. Import upserts by `id` for the signed-in user
- **Resume** (`/settings/resume`) — one PDF or `.docx` per user, 5 MB, stored on Vercel Blob in production
- **Profile** (`/settings/profile`) — **Parse from resume** uses local heuristics (no OpenAI / no paid AI). Confirm, then save
- Vitest isolation tests (mocked Clerk, real Postgres `job_tracker_test`)
- Local seed script (`SeedCo-*` apps for your Clerk user id)

Not in this repo: LLM matching, OCR for scanned PDFs, cover letters, email reminders, @mentions on notes.

## Stack

| Piece | Choice |
|---|---|
| App | Next.js 16 App Router, TypeScript, React 19 |
| UI | Tailwind CSS, shadcn/ui |
| Auth | Clerk (`clerkMiddleware` in `proxy.ts`, FAPI proxy at `/__clerk`) |
| Data | Prisma 6 + Postgres (Docker locally, Neon in production) |
| Files | Vercel Blob (`resumes/<userId>/<uuid>.pdf\|docx`); `UPLOAD_DRIVER=local` uses `./uploads` |
| Tests | Vitest 3 |

## Architecture (short)

- **Server Actions** for mutations (applications, notes, archive, resume, profile, CSV import). Route handlers for CSV export and resume download.
- **Auth isolation:** `requireUserId()` from `auth.protect()`. Every query/mutation includes `userId`. Tests mock Clerk and assert user B cannot touch user A’s rows, files, profile, or notes.
- **Neon:** the app reads `DATABASE_URL` only (pooled). Schema is applied with `prisma db push` (no `prisma/migrations` folder). For Neon, run push against the **unpooled** URL.
- **Blob:** serverless has no durable disk. Uploads go to Blob; downloads go through `/api/resumes/[id]` after an ownership check. The store may be public at the bucket level; the app still auth-gates downloads.
- **CSV upsert:** matching `id` you own → update. `id` missing or not found for you → **create** (new id). Another user’s `id` → skip. Status accepts `APPLIED` or board labels (`Applied`, `Reject`).
- **Resume parse:** PDF via `unpdf`, DOCX by unzipping `word/document.xml`. Regex/heuristics for email, phone, LinkedIn/GitHub, name, `City, ST`, skills heading, summary. **No LLM.** Empty extract → “try a text-based PDF.” Sample file: `fixtures/sample-resume.pdf`.

## Local setup

Needs **Node 20+** and **Docker** (Compose) for local Postgres.

```bash
cp .env.example .env.local
docker compose up -d
```

Put real Clerk keys in `.env.local` (do not invent them):

- `npx clerk@latest init` (accountless `pk_test_` / `sk_test_`), or
- Clerk Dashboard → API keys

Allow `http://localhost:3000` (and `/sign-in`, `/sign-up`) on the Clerk instance.

```bash
npm install
npx prisma db push && npx prisma generate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), sign in, then `/applications` or `/applications/board`.

**Seed** (your Clerk user id only; refuses cloud `DATABASE_URL` unless you override):

```bash
# SEED_USER_ID=user_... in .env.local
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
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_test_...` | **Required.** `pk_live_...` |
| `CLERK_SECRET_KEY` | `sk_test_...` | **Required.** `sk_live_...` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | `/sign-in` | `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `/sign-up` | `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | `/applications` | `/applications` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | `/applications` | `/applications` |
| `BLOB_READ_WRITE_TOKEN` | optional if `UPLOAD_DRIVER=local` | **Required** for resume upload |
| `UPLOAD_DRIVER` | `local` or `blob` | Do not set (Vercel always blob) |
| `SEED_USER_ID` | your Clerk user id | **Do not set** |
| `SEED_ALLOW_PRODUCTION` | unset | **Do not set** |
| `TEST_DATABASE_URL` | optional override for `npm test` | **Do not set** |

No AI keys. Profile parse is local.

## Project layout

```
.env.example          Env names (no secrets)
app/                  App Router
app/actions/          Server Actions (auth-scoped)
app/api/resumes/      Authenticated resume download
app/%5F%5Fclerk/      Clerk Frontend API proxy (`/__clerk`)
components/           Header, forms, shadcn/ui
docs/                 README screenshots
fixtures/             Sample resume PDF for parse tests
lib/                  Stores, CSV, resume parse, notes
prisma/schema.prisma  Application, ApplicationNote, Resume, Profile
proxy.ts              clerkMiddleware (Next.js 16)
docker-compose.yml    Local Postgres 16
```
