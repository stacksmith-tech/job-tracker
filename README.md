# Job Tracker

A full-stack job search workspace built with Next.js 16, Prisma, and PostgreSQL: interactive Kanban board, multi-resume version tracking, structured comp/location/work-mode metadata, interview scheduling with `.ics` export, pipeline analytics, live US job discovery, follow-up radar with weekly email digests, paste-URL auto-import, and a companion Chrome extension.

**Live app:** [job-tracker-kappa-orpin.vercel.app](https://job-tracker-kappa-orpin.vercel.app)

## Features

### Pipeline, Interviews & Workspace
- **List & Drag-and-Drop Kanban Board** (`/applications`, `/applications/board`) — Track roles across `Wishlist → Applied → Interview → Offer` (plus `Rejected`), drag cards directly between stages, inspect details and attached resumes in a slide-over drawer, and celebrate new offers with confetti.
- **Structured Salary, Location & Work Mode** — Track `Remote`, `Hybrid`, and `On-site` work modes, location, and salary range across forms, filters, Kanban cards, URL auto-import, CSV round-trip, and Chrome extension saves.
- **Interview Schedule & `.ics` Calendar Export** — Log interview date/time and round name (rendered in your local timezone), see upcoming interviews highlighted on Radar, and export any interview to Apple Calendar, Google Calendar, or Outlook via `/api/applications/[id]/calendar`.
- **Weekly Momentum & Goal Bar** — Live progress bar tracking weekly applications against your target goal, active streak, and reply/interview conversion stats.
- **Notes Timeline & Archiving** (`/applications/[id]`) — Timestamped interview notes per application, plus Archive/Restore views to keep your active board focused.
- **CSV Round-Trip** — Export active applications (including location, work mode, salary range, and interview schedule) and re-import with safe per-user upsert semantics and template download.
- **Paste-URL Auto-Import** (`/applications/new`) — Paste any Greenhouse, Lever, Ashby, or career page link to auto-fill company, role, location, work mode, and salary range via JSON-LD / OpenGraph parsing.

### Analytics, Discovery & Follow-Up Radar
- **Pipeline Analytics** (`/applications/analytics`) — Interactive conversion funnel with drill-down links to filtered application lists, 8-week activity velocity chart, ghost rate & average days-to-interview KPIs, work-mode breakdown, and per-resume interview conversion comparison.
- **Follow-Up Radar & Weekly Email Digest** (`/applications/radar`) — Highlights upcoming interviews over the next 14 days, surfaces overdue follow-ups and ghosted/stale roles with 1-click snooze, mark followed-up, archive, and personalized email drafts. Opt in from `/settings/profile` for an automated Monday morning Weekly Radar Email Digest via Vercel Cron (`/api/cron/weekly-radar`).
- **Discover Jobs** (`/applications/discover`) — Live English & US postings from **US Tech Hubs** (Stripe, Cloudflare, Discord, Figma, Coinbase, Anthropic, Datadog, Linear), **Jobicy (US Remote)**, **Himalayas**, **Remotive**, plus optional **Indeed / ZipRecruiter / LinkedIn** search via `JSEARCH_API_KEY`.
  - Filter by **Source** dropdown, **City / US Metro** selector (with custom city search and metro aliases), **Remote only**, and **Best match / Newest** sorting.
  - Save favorite companies to **My Watchlist** to track their public Greenhouse, Lever, and Ashby boards.
  - 1-click **Save to Wishlist** or **Apply & Log**.

### Multi-Resume Library, Profile & Auth
- **Multi-Resume Versions & Local Parsing** (`/settings/resume`, `/settings/profile`) — Upload and label multiple PDF or `.docx` resumes (up to 5 MB each on Vercel Blob), choose a default, attach specific versions to each application, and extract contact details, skills, headline, and summary from any version using deterministic parsing (no LLM or paid AI keys required).
- **Custom Email & Password Auth** — `scrypt` password hashing, SHA-256 Postgres session cookies, live password-strength checklist, self-service password reset emails via Resend (`/forgot-password`, `/reset-password`), and in-app password updates.
- **Per-User Theme & Responsive Nav** — Light mode default with per-account Dark Mode preference persisted in Postgres, plus mobile/tablet responsive navigation.

### Chrome Extension Companion (v2.1)
Located in [`extension/`](extension/README.md) (Manifest V3):
- **Floating On-Page Copilot + Live Resume Match %** on LinkedIn Jobs, Indeed, ZipRecruiter, Glassdoor, Greenhouse, Lever, Ashby, Workday, SmartRecruiters, iCIMS, Wellfound, and BuiltIn.
- **Multi-Resume Selector + 1-Click Iframe-Aware Autofill** — Switch between your stored resume versions right from the extension, fill form inputs, `<select>` dropdowns, and work auth/sponsorship fields across main pages and embedded ATS iframes, and auto-attach the chosen PDF/DOCX into file upload inputs.
- **Structured Save, Notes & Status Updates** — Save postings with extracted location, work mode, salary range, and attached resume version, bump statuses (`WISHLIST` → `APPLIED` → `INTERVIEW` → `OFFER`), and open roles directly in Job Tracker.
- **Quick Copy Tab & Dark Mode** — 1-click copy chips for every profile field on stubborn portals like Workday.

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 App Router, React 19, TypeScript |
| Styling | Tailwind CSS v4, shadcn/ui (`@base-ui/react`), Lucide icons |
| Auth & Email | Custom Postgres sessions (`scrypt` + SHA-256), `proxy.ts` guard, Resend |
| Database | Prisma 6 + PostgreSQL (Neon) |
| File Storage | Vercel Blob (`resumes/<userId>/<uuid>.pdf\|docx`) |
| Automation | Vercel Cron (`vercel.json` → `GET /api/cron/weekly-radar`) |
| Extension | Chrome Manifest V3 (Service Worker, Shadow DOM Copilot, `allFrames` scripting) |
| Testing | Vitest 3 |

## Deployment & Environment Variables

Deployed on **Vercel** with **Neon PostgreSQL**, **Vercel Blob**, and **Vercel Cron**. See `.env.example` for the full template.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | **Required.** Pooled PostgreSQL connection string for runtime queries |
| `DATABASE_URL_UNPOOLED` | Direct PostgreSQL connection string for `prisma db push` |
| `BLOB_READ_WRITE_TOKEN` | **Required.** Vercel Blob token for resume uploads & downloads |
| `RESEND_API_KEY` | Optional. Enables password reset emails and Weekly Radar Digests via Resend |
| `EMAIL_FROM` | Optional. Sender address for password reset and weekly digest emails |
| `APP_URL` | Optional. Explicit base URL for email links (auto-detected on Vercel) |
| `CRON_SECRET` | Optional. Bearer secret protecting Vercel Cron at `GET /api/cron/weekly-radar` (Monday 14:00 UTC) |
| `JSEARCH_API_KEY` | Optional. RapidAPI JSearch key to unlock live Indeed/ZipRecruiter/LinkedIn search in Discover |

## Project Layout

```
app/                         App Router pages, layouts, loading/error boundaries, and route handlers
app/actions/                 Auth-scoped Server Actions
app/api/applications/[id]/   Authenticated .ics calendar export endpoint
app/api/cron/weekly-radar/   Vercel Cron endpoint for Weekly Radar Email Digests
app/api/extension/           Bearer-token REST API for Chrome Extension v2.1 (profile, applications, resumes)
app/api/resumes/             Authenticated resume download route
components/                  UI shell, Kanban board, Analytics dashboard, Discover feed, Radar, auth forms, shadcn/ui
extension/                   Chrome Manifest V3 Companion Extension v2.1
lib/                         Auth/sessions, analytics, job feeds & matcher, resume parser, CSV, pipeline radar, weekly digest, .ics
prisma/schema.prisma         User, Session, PasswordResetToken, Application, ApplicationNote, Resume, Profile, WatchedCompany, ApiToken
proxy.ts                     Next.js 16 session route guard
vercel.json                  Vercel Cron schedule (Monday 14:00 UTC weekly digest)
```
