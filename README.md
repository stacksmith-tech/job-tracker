# Job Tracker

Full-stack job application tracker built with Next.js 16, Prisma, and PostgreSQL. Keeps applications, interview dates, resume versions, follow-ups, and job leads in one place, with a companion Chrome extension for saving postings and autofilling forms.

Live demo: [job-tracker-kappa-orpin.vercel.app](https://job-tracker-kappa-orpin.vercel.app)

## What it does

- **List & Kanban board (`/applications`, `/applications/board`)**: Track roles from `Wishlist` through `Applied`, `Interview`, `Offer`, and `Rejected`. Drag cards between columns, open details in a slide-over drawer, archive old roles, and filter by status, work mode (`Remote` / `Hybrid` / `On-site`), or search query.
- **Structured role details & calendar export (`/applications/[id]`)**: Store location, work mode, salary range, attached resume version, timestamped interview notes, and upcoming interview times. Export scheduled interviews as `.ics` files via `/api/applications/[id]/calendar`.
- **CSV export & re-import**: Export active applications to CSV and re-import edits or backups. Imports upsert safely per user without overwriting records owned by another account.
- **URL auto-import (`/applications/new`)**: Paste a Greenhouse, Lever, Ashby, or general career page URL to pre-fill company, role, location, work mode, and salary via API / JSON-LD / OpenGraph metadata.
- **Pipeline analytics (`/applications/analytics`)**: Conversion funnel with links into filtered application lists, 8-week activity chart, ghost rate and average days-to-interview stats, work-mode split, and interview rate by resume version.
- **Follow-up radar & weekly digest (`/applications/radar`)**: Surfaces upcoming interviews (next 14 days), overdue follow-ups, and stale applications with snooze, mark-followed-up, and pre-filled check-in email drafts. Opt in from `/settings/profile` for a Monday email digest via Vercel Cron (`/api/cron/weekly-radar`).
- **Discover jobs & watchlists (`/applications/discover`)**: Aggregates public US/remote listings from Greenhouse/Lever/Ashby company boards, Jobicy, Himalayas, and Remotive (plus optional Indeed/ZipRecruiter/LinkedIn search if `JSEARCH_API_KEY` is set). Save companies to a personal watchlist and log roles in one click.
- **Multi-resume library & local parsing (`/settings/resume`, `/settings/profile`)**: Upload multiple labeled PDF or `.docx` resumes (up to 5 MB), set a default, attach specific versions to applications, and extract contact info and skills locally using `unpdf` + ZIP XML parsing (no paid AI APIs).
- **Auth & theme**: Email/password auth with `scrypt` hashing, SHA-256 Postgres session cookies, password reset emails via Resend, in-app password changes, and per-user light/dark mode.
- **Chrome extension ([`extension/`](extension/README.md))**: Manifest V3 extension for LinkedIn, Indeed, ZipRecruiter, Glassdoor, Greenhouse, Lever, Ashby, Workday, SmartRecruiters, iCIMS, Wellfound, and BuiltIn. Shows resume skill match on job pages, saves or updates tracked roles, autofills forms (including embedded ATS iframes), attaches your selected resume file, and provides 1-click Quick Copy fields.

## Design notes

- **No LLM required for resume parsing**: Parsing runs locally with heuristics (`unpdf` for PDFs, `jszip` for `.docx`). It stays free and private, and the UI always asks you to review and confirm extracted fields before saving.
- **Per-user data isolation**: Every Server Action and API route scopes queries by the authenticated user ID, and the Vitest suite exercises isolation directly against a real Postgres test database.
- **Local vs. serverless storage**: Resumes write to `./uploads` during local dev and to Vercel Blob (`resumes/<userId>/<uuid>.pdf|docx`) on Vercel. Downloads always go through an authenticated route handler (`/api/resumes/[id]`).
- **Round-trip CSV**: Exports include IDs and structured fields so you can edit in a spreadsheet or restore a backup without duplicating rows.

## Tech stack

- **Frontend / Framework**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui (`@base-ui/react`), Lucide
- **Database**: PostgreSQL + Prisma 6
- **Auth & Email**: Custom Postgres sessions (`scrypt` + SHA-256), `proxy.ts` route guard, Resend
- **Storage & Cron**: Local disk (dev) / Vercel Blob (prod), Vercel Cron (`vercel.json`)
- **Extension**: Chrome Manifest V3
- **Tests**: Vitest 3

## Local development

Requires **Node.js 20+** and **Docker** (for local Postgres).

```bash
git clone https://github.com/stacksmith-tech/job-tracker.git
cd job-tracker
npm install

# Start local Postgres on localhost:5432
docker compose up -d

# Create local env file
cp .env.example .env.local

# Push schema and run dev server
npx prisma db push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign up. Without `RESEND_API_KEY`, password reset links and digest previews print to the terminal, and uploaded resumes save to `./uploads`.

### Scripts

```bash
npm run lint    # ESLint
npm test        # Vitest suite (uses local job_tracker_test DB)
npm run seed    # Seed sample roles for SEED_USER_EMAIL in .env.local (local DB only)
npm run build   # prisma generate + next build
```

## Environment variables

See [`.env.example`](.env.example) for the full template.

| Variable | Notes |
|---|---|
| `DATABASE_URL` | **Required.** Pooled Postgres URL for runtime queries |
| `DATABASE_URL_UNPOOLED` | Optional (CLI only). Direct Postgres URL used manually for `prisma db push` on serverless Postgres |
| `BLOB_READ_WRITE_TOKEN` | **Required on Vercel.** Vercel Blob token for resume storage (configure the Blob store as **Private**) |
| `RESEND_API_KEY` | Optional. Enables password reset and weekly digest emails via Resend |
| `EMAIL_FROM` | Optional. Verified sender address for Resend emails |
| `APP_URL` | Optional. Base URL for links in emails (auto-detected on Vercel) |
| `CRON_SECRET` | Optional. Bearer token protecting `GET /api/cron/weekly-radar` (Monday 14:00 UTC) |
| `JSEARCH_API_KEY` | Optional. RapidAPI JSearch key to add Indeed/ZipRecruiter/LinkedIn results in Discover |

## Project layout

```
app/                         App Router pages, layouts, and route handlers
app/actions/                 Auth-scoped Server Actions
app/api/applications/[id]/   Authenticated .ics calendar export
app/api/cron/weekly-radar/   Weekly radar digest cron endpoint
app/api/extension/           Bearer-token REST endpoints for the Chrome extension
app/api/resumes/             Authenticated resume download route
components/                  Board, analytics, discover, radar, forms, and UI primitives
extension/                   Chrome Manifest V3 extension
lib/                         Auth, analytics, job feeds/matcher, resume parser, CSV, radar, .ics
prisma/schema.prisma         Database schema
proxy.ts                     Next.js 16 route guard & security headers
vercel.json                  Vercel Cron schedule
```

## License

[MIT](LICENSE)
