# Job Tracker

Local app for tracking job applications (wishlist → applied → interview → offer / rejected) on your machine. Sign in with Clerk; each user only sees their own rows.

This repo is **local-first**. Production notes below are a checklist for a later deploy — nothing here is hosted.

## Stack

- TypeScript
- Next.js App Router
- Prisma
- Postgres 16 via Docker Compose (**local**)
- Tailwind CSS
- shadcn/ui
- Clerk (auth)

## Prerequisites

- Node 20+
- Docker Engine + Compose (Docker Desktop is fine)

## Local setup

From the project root (`job-tracker`):

```bash
cp .env.example .env.local
docker compose up -d
```

Edit `.env.local`. Local Docker Postgres is already filled in. **Do not invent Clerk keys.**

How to get Clerk keys:

- `npx clerk@latest init` (accountless local `pk_test_` / `sk_test_` keys), or
- Clerk Dashboard → API keys, paste into `.env.local`

Required in `.env.local` for `npm run dev`:

```bash
DATABASE_URL="postgresql://job:job@localhost:5432/job_tracker?schema=public"
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_..."
CLERK_SECRET_KEY="sk_test_..."
NEXT_PUBLIC_CLERK_SIGN_IN_URL="/sign-in"
NEXT_PUBLIC_CLERK_SIGN_UP_URL="/sign-up"
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL="/applications"
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL="/applications"
```

In the Clerk Dashboard (after you claim the app with `npx clerk@latest auth login`), allow:

- `http://localhost:3000`
- `http://localhost:3000/sign-in`
- `http://localhost:3000/sign-up`

Then:

```bash
npm install
npx prisma db push && npx prisma generate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), **sign in** (or sign up), then use [http://localhost:3000/applications](http://localhost:3000/applications) (list) or [http://localhost:3000/applications/board](http://localhost:3000/applications/board) (Kanban).

### Using the app

**Visit** opens the job posting in a new tab (hidden when there is no URL). **Edit** opens the application. **List** is a table; **Board** is columns by status — use the move buttons on a card. Arrows follow the columns (Wishlist left, Rejected right): Wishlist is `→ Applied` / `→ Reject`; Rejected is `← Wishlist`, `← Applied`, and so on. List and board stay in sync after a status change.

**Archive** hides an application from the default list and board without deleting it (`archivedAt`). **Show archived** (`?archived=1`) lists only archived rows with an **Archived** badge and **Restore**. Restore clears `archivedAt` so the row returns to the default views. Another user cannot archive or restore your rows. Hard delete still permanently removes the row.

**Notes timeline** on `/applications/[id]` (newest first). Add dated entries; delete your own. The old single `notes` field is copied into the timeline once on first open of that application, then cleared. Create/edit no longer use a notes textarea. CSV `notes` concatenates timeline entries (and any leftover blob). Search includes timeline text. Another user cannot read, add, or delete your notes.

**Export / Import CSV**

- Export (list and board) downloads a fresh CSV of the signed-in user’s **active** rows (not archived), newest board activity first (`updatedAt`). List search/status filters only change the table. Every board move (`→ Applied`, `← Interview`, `→ Reject`, and so on) and delete is in the next download: `status` and `appliedAt` match the board. Archived rows are omitted (no `?archived=1` export yet).
- Columns: `id,company,role,url,status,notes,appliedAt,createdAt,updatedAt` (never `userId`).
- Template: `/applications/import/template` (header row only).
- Import is on the list and the board. Round-trip: Export → edit in Sheets → Import. Export → delete → import of the same CSV recreates your rows (`created`, not skipped for “id was not found”). Status accepts `APPLIED` or board labels (`Applied`, `Interview`, `Reject`). Empty `appliedAt` keeps the existing date, or stamps one when status means they applied.
- Upsert (signed-in user only): matching `id` you own is updated. `id` present but not found for you creates a **new** row (new id; CSV `id` ignored) and counts as created. No `id` creates. Another user’s `id` is skipped (their row is not changed). Invalid status/dates are reported per row.

Unauthenticated visits to `/applications` redirect to Clerk sign-in.

### Demo seed

Fills **your** Clerk user with 13 fake `SeedCo-*` applications across every status (for list, board, filter, search, and Visit).

1. Docker is up and `npx prisma db push` has been run.
2. Sign up / sign in once so the Clerk user exists.
3. Put your Clerk user id in `.env.local`:

```bash
SEED_USER_ID="user_xxxxxxxx"
```

How to find `SEED_USER_ID`:

- Clerk Dashboard → **Users** → open the user → copy the id (`user_...`)
- Or: `npx clerk@latest users list` and copy the `id`
- In the browser: after sign-in, Clerk session / user object also has `user.id`

4. Seed, then run the app and sign in as **that same user**:

```bash
npm run seed
npm run dev
```

Re-running `npm run seed` deletes only that user’s `SeedCo-*` applications and recreates them. Other users’ rows are not touched. It refuses to run if `NODE_ENV=production` or `DATABASE_URL` looks like a cloud host, unless you set `SEED_ALLOW_PRODUCTION=true`. **Leave that unset locally.**

### Tests

Isolation tests use Vitest and a **separate** Postgres database `job_tracker_test` on the same Docker instance. They call the same Server Actions the app uses (create / update / delete / status / CSV import). Clerk is **mocked** (`requireUserId` returns `user_A` or `user_B`) — no real Clerk API, no browser sign-in. Dev data in `job_tracker` is never used.

```bash
docker compose up -d
docker compose exec -T db psql -U job -d postgres -c "CREATE DATABASE job_tracker_test;"
npm test
```

`CREATE DATABASE` is skipped if the DB already exists (also attempted automatically in test setup). `npm test` points Prisma at `job_tracker_test` (see `.env.example` `TEST_DATABASE_URL` and `vitest.config.ts`). Use `npm run test:watch` while iterating.

If `docker compose` says permission denied, prefix with `sg docker -c '...'`.

These tests fail if `where: { userId }` is dropped from list/update/delete. No Playwright/Cypress; GitHub Actions is not set up.

## Features

- Clerk sign-in / sign-up / sign-out
- Per-user applications (rows are scoped to the Clerk `userId`)
- Create (`/applications/new`)
- List (`/applications`)
- Board (`/applications/board`) — columns by status; move with the buttons on each card
- Edit any field, including status (`/applications/[id]`)
- Notes timeline on the detail page (newest first; add/delete; legacy notes blob copied once)
- Delete (with confirm)
- Archive / restore — default list and board hide archived rows; **Show archived** (`?archived=1`) lists only archived with Restore
- Filter by status
- Search company, role, or notes
- Export CSV (`/applications/export`) — signed-in user’s **active** (non-archived) rows only
- Import CSV — same columns as export; updates your rows when `id` matches, creates (new id) when `id` is missing or not found for you, skips another user’s `id`; per-row error summary
- Resume (`/settings/resume`) — one file per user, PDF or Word (.docx), 5 MB max. Production stores private blobs at `resumes/<userId>/<id>.pdf` or `.docx`. Locally, `UPLOAD_DRIVER=local` uses `uploads/`. Download/replace/delete; attach on create/edit. `.doc` is not supported.
- Profile (`/settings/profile`) — one row per user. **Parse from resume** extracts text locally (no LLM): PDF via `unpdf`, DOCX by unzipping `word/document.xml`. Heuristics fill name, email, phone, location, LinkedIn/GitHub, headline, summary, and skills. Suggestions are **not** saved until you confirm. Applications (company/role/url) stay manual. Scanned image-only PDFs are not OCR’d.

### Parse from resume (no AI)

Upload a PDF or `.docx` on `/settings/resume`, then open `/settings/profile` and click **Parse from resume**. A text-based example is `fixtures/sample-resume.pdf` (rebuild with `node fixtures/generate-sample-resume.mjs`).

| Field | How it is guessed |
|---|---|
| Email | First `user@host.tld` |
| Phone | First 10–15 digit phone-like token |
| LinkedIn / GitHub | First matching URL (protocol optional) |
| Name | Line above the email, else first line that looks like a person name |
| Headline | Short line immediately after the name |
| Location | First `City, ST` |
| Skills | Block after a Skills / Technical Skills heading; split on commas, pipes, bullets |
| Summary | Block after Summary / Profile / About, capped at 500 characters |

Please check the form — the banner says “Parsed automatically — please check before saving.” Errors: no resume uploaded, unreadable/corrupt file, empty text (“try a text-based PDF”). Another user cannot parse or read your resume or profile. No OpenAI (or other paid) API is called.

## Project layout

```
.env.example          Placeholder env vars (no secrets)
app/                  App Router pages (`/applications`, `/board`, `/new`, `/[id]`, `/settings/resume`, `/settings/profile`, `/sign-in`)
app/actions/          Server Actions (create / update / delete / status / resume / profile, auth-scoped)
app/api/resumes/      Authenticated resume download
components/           Shared header, forms, shadcn/ui
lib/applications-store.ts  userId-scoped Prisma helpers used by actions
lib/resume-profile.ts Local resume heuristics (no LLM)
lib/resume-text.ts    PDF (`unpdf`) + DOCX unzip text extract
lib/db.ts             Prisma client singleton (hot-reload safe)
lib/current-user.ts   requireUserId() via Clerk auth.protect()
prisma/schema.prisma  Application (archivedAt) + ApplicationNote + Resume + Profile; url = env("DATABASE_URL")
uploads/              Local resume files when UPLOAD_DRIVER=local
proxy.ts              Clerk clerkMiddleware (Next.js 16) — auth.protect() except /sign-in, /sign-up
app/%5F%5Fclerk/      Node route handlers — Frontend API proxy at /__clerk
docker-compose.yml    Local Postgres 16 only (not used in production)
```

## Production / deploy notes

**Not deployed.** This is a checklist so a later Vercel (or similar) + hosted Postgres + Clerk production instance does not rely on memory. Do not treat local Docker instructions as production.

### What will break on Vercel if left as-is

- `DATABASE_URL` pointing at `localhost:5432` cannot reach Docker Postgres from Vercel.
- Resume upload on Vercel uses **Vercel Blob** (`UPLOAD_DRIVER` is ignored; production is blob-only). Local disk `uploads/` is not used on serverless.
- Clerk `pk_test_` / `sk_test_` keys and `localhost` allow-lists will fail on a production domain.
- There is no `prisma/migrations` folder yet. Schema must be applied to the hosted DB **before** traffic.
- `npm run seed` must not run against production.

### Hosted Postgres (Neon / Supabase / etc.)

- App runtime: set `DATABASE_URL` to the **pooled** connection string (often port `6543` / `-pooler` host), with `sslmode=require`.
- Migrations / `db push`: use the **unpooled / direct** URL. Prisma in this repo only reads `DATABASE_URL` (no `directUrl` in `schema.prisma`). Either:
  - temporarily set `DATABASE_URL` to the unpooled URL while migrating, then switch the Vercel env back to pooled, or
  - later add `directUrl = env("DATABASE_URL_UNPOOLED")` and set that var (commented in `.env.example`; unused today).
- Do not use `docker compose` in production.

### Clerk (production)

- Create or switch to a **production** Clerk instance. Put `pk_live_...` / `sk_live_...` in the host env (never in git).
- Dashboard: add the production domain to allowed origins / redirect URLs (the production site, `/sign-in`, `/sign-up`, and the fallback `/applications`).
- Keep the same path vars as local: `NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up`, fallbacks `/applications`.

### Vercel (or host) environment variables

Set every production-applicable key from `.env.example`:

| Variable | Production |
|---|---|
| `DATABASE_URL` | **Required.** Pooled hosted Postgres URL |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | **Required.** `pk_live_...` |
| `CLERK_SECRET_KEY` | **Required.** `sk_live_...` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | `/applications` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | `/applications` |
| `DATABASE_URL_UNPOOLED` | Optional / unused by code; migrations only if you add `directUrl` later |
| `SEED_USER_ID` | **Do not set** in production |
| `SEED_ALLOW_PRODUCTION` | **Do not set** (must not be `true`) |
| `TEST_DATABASE_URL` | **Do not set** in production |
| `BLOB_READ_WRITE_TOKEN` | **Required** for resume upload (Blob store; never commit) |
| `UPLOAD_DRIVER` | Do not set on Vercel (always blob). Local: `local` or `blob` |

### Resume files (Vercel Blob)

Production stores private blobs at `resumes/<userId>/<uuid>.pdf` or `.docx`. Download goes through `/api/resumes/<id>` after `auth()` and a `userId` ownership check — another user cannot fetch by id.

Profile parse reads that same owned file in a Server Action (Node). No extra env vars. Apply the `Profile` table with `prisma db push` (use the unpooled Neon URL) before using `/settings/profile`.

1. Vercel Dashboard → Storage → Create Blob store (private).
2. Connect it to the project so `BLOB_READ_WRITE_TOKEN` is in Production (and Preview if you want).
3. After adding `Resume.pathname` / `Resume.blobUrl`, apply schema to Neon:

```bash
DATABASE_URL="<unpooled-neon-url>" npx prisma db push
```

Locally, `UPLOAD_DRIVER=local` (default without a blob token) writes `uploads/<userId>/`. Set `UPLOAD_DRIVER=blob` and pull `BLOB_READ_WRITE_TOKEN` to use Blob from your machine.

### Migrations

This repo currently uses **`npx prisma db push` locally** (no `prisma/migrations` directory).

Before production traffic:

1. **Preferred:** introduce a migration history locally (`npx prisma migrate dev`), commit `prisma/migrations`, then against the **unpooled** prod URL run `npx prisma migrate deploy`.
2. **If you have not created migrations yet:** one-time `DATABASE_URL=<unpooled-prod> npx prisma db push` against the hosted database, then point the app at the pooled URL. That is a documented push policy, not an ongoing workflow.

Run generate/build so the Prisma client matches the schema (`npx prisma generate` is usually part of `npm run build`).

### Seed

Do **not** seed production with demo `SeedCo-*` data. Keep `SEED_ALLOW_PRODUCTION` unset/false. The seed script already refuses `NODE_ENV=production` and cloud `DATABASE_URL` hosts unless that override is exactly `true`.

### Smoke test after deploy

1. Sign in / sign up on the production domain.
2. Create an application; confirm it appears on list and board.
3. **Visit** opens a valid posting URL in a new tab.
4. Export CSV; confirm only your rows and no `userId` column.
5. Second user: sign in as another account; confirm they cannot see/edit/delete the first user’s rows (and import of the first user’s `id` is skipped).
6. Resume: upload a PDF and a `.docx`, download both, replace, delete. A second user must not download by id.

### Secrets

- Never commit `.env`, `.env.local`, or `.env.test`. `.gitignore` ignores `.env*` and allows `.env.example` only.
- `.env.example` has placeholders (`pk_test_...`, `sk_test_...`, `user_...`) — never paste live keys there.
- If a secret leaks, rotate Clerk keys (Dashboard or `clerk` CLI rotate) and the database password; update host env vars.

## Database reset (local)

Adding `Application.userId` is incompatible with older local rows that have no owner. Reset the **local Docker volume** (this **destroys all application rows** on that volume; it does not touch a hosted prod DB):

```bash
docker compose down -v
docker compose up -d
npx prisma db push
```

Then sign in and create applications again. Do not try to backfill old rows unless you know the Clerk user id.

## Troubleshooting (local)

**Connection refused / Prisma P1001**

- Postgres is not running, or something else is on port 5432.
- Start it: `docker compose up -d`
- Wait until healthy: `docker compose ps` (the `db` service should be `healthy`)
- Confirm `DATABASE_URL` in `.env.local` is `postgresql://job:job@localhost:5432/job_tracker?schema=public`

**Resume files**

- PDF (`.pdf`) or Word (`.docx`) only, 5 MB max. `.doc` is not supported
- Production: Vercel Blob at `resumes/<userId>/<uuid>.pdf` or `.docx` (needs `BLOB_READ_WRITE_TOKEN`)
- Local: `uploads/<userId>/` when `UPLOAD_DRIVER=local`
- Download is `/api/resumes/<id>` and requires the owner to be signed in

**Signed-out users see no data / get sent to sign-in**

- That is expected. Sign in first.
- Confirm Clerk keys are in `.env.local` and restart `npm run dev` after changing them.

**Reset the database (destroys all application rows)**

Same as the `userId` reset above: `docker compose down -v`, then `up -d` and `npx prisma db push`. Local Docker only.

## Out of scope

- Actually creating Neon / Vercel / Clerk production projects or deploying
- Object storage besides Vercel Blob (S3 / Cloudinary)
- Organizations / teams / roles
- Git remotes / GitHub / CI
- Dockerizing the Next.js app (Compose is local Postgres only)
