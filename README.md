# Job Tracker

A full-stack job search workspace built with Next.js 16, Prisma, and PostgreSQL: interactive Kanban board, live US job discovery ranked against your resume, follow-up radar, paste-URL auto-import, and a companion Chrome extension.

**Live app:** [job-tracker-kappa-orpin.vercel.app](https://job-tracker-kappa-orpin.vercel.app)

## Features

### Pipeline & Workspace
- **List & Drag-and-Drop Kanban Board** (`/applications`, `/applications/board`) — Track roles across `Wishlist → Applied → Interview → Offer` (plus `Rejected`), drag cards directly between stages, inspect details in a slide-over drawer, and celebrate new offers with confetti.
- **Weekly Momentum & Goal Bar** — Live progress bar tracking weekly applications against your target goal, active streak, and reply/interview conversion stats.
- **Notes Timeline & Archiving** (`/applications/[id]`) — Timestamped interview notes per application, plus Archive/Restore views to keep your active board focused.
- **CSV Round-Trip** — Export active applications and re-import with safe per-user upsert semantics and template download.
- **Paste-URL Auto-Import** (`/applications/new`) — Paste any Greenhouse, Lever, Ashby, or career page link to auto-fill company, role, location, and notes via JSON-LD / OpenGraph parsing.

### Discovery & Follow-Up Radar
- **Discover Jobs** (`/applications/discover`) — Live English & US postings from **US Tech Hubs** (Stripe, Cloudflare, Discord, Figma, Coinbase, Anthropic, Datadog, Linear), **Jobicy (US Remote)**, **Himalayas**, **Remotive**, plus optional **Indeed / ZipRecruiter / LinkedIn** search via `JSEARCH_API_KEY`.
  - Filter by **Source** dropdown, **City / US Metro** selector (with custom city search and metro aliases), **Remote only**, and **Best match / Newest** sorting.
  - Save favorite companies to **My Watchlist** to track their public Greenhouse, Lever, and Ashby boards.
  - 1-click **Save to Wishlist** or **Apply & Log**.
- **Follow-Up & Stale Radar** (`/applications/radar`) — Surfaces overdue follow-ups and ghosted/stale applications with 1-click snooze, mark followed-up, or archive actions.

### Resume, Profile & Auth
- **Resume Storage & Parsing** (`/settings/resume`, `/settings/profile`) — Upload a PDF or `.docx` (up to 5 MB on Vercel Blob) and extract contact details, skills, headline, and summary using deterministic parsing (no LLM or paid AI keys required).
- **Custom Email & Password Auth** — `scrypt` password hashing, SHA-256 Postgres session cookies, live password-strength checklist, self-service password reset emails via Resend (`/forgot-password`, `/reset-password`), and in-app password updates.
- **Per-User Theme & Responsive Nav** — Light mode default with per-account Dark Mode preference persisted in Postgres, plus mobile/tablet responsive navigation.

### Chrome Extension Companion (v2.0)
Located in [`extension/`](extension/README.md) (Manifest V3):
- **Floating On-Page Copilot + Live Resume Match %** on LinkedIn Jobs, Indeed, ZipRecruiter, Glassdoor, Greenhouse, Lever, Ashby, Workday, SmartRecruiters, iCIMS, Wellfound, and BuiltIn.
- **1-Click Iframe-Aware Autofill + Resume Auto-Attach** — Fills form inputs, `<select>` dropdowns, and work auth/sponsorship fields across main pages and embedded ATS iframes, and attaches your stored resume PDF/DOCX into file upload inputs.
- **Save, Add Notes & Update Status** — Save postings, bump statuses (`WISHLIST` → `APPLIED` → `INTERVIEW` → `OFFER`), and open roles directly in Job Tracker.
- **Quick Copy Tab & Dark Mode** — 1-click copy chips for every profile field on stubborn portals like Workday.

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 App Router, React 19, TypeScript |
| Styling | Tailwind CSS v4, shadcn/ui (`@base-ui/react`), Lucide icons |
| Auth & Email | Custom Postgres sessions (`scrypt` + SHA-256), `proxy.ts` guard, Resend |
| Database | Prisma 6 + PostgreSQL (Neon) |
| File Storage | Vercel Blob (`resumes/<userId>/<uuid>.pdf\|docx`) |
| Extension | Chrome Manifest V3 (Service Worker, Shadow DOM Copilot, `allFrames` scripting) |
| Testing | Vitest 3 |

## Deployment & Environment Variables

Deployed on **Vercel** with **Neon PostgreSQL** and **Vercel Blob**. See `.env.example` for the full template.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | **Required.** Pooled PostgreSQL connection string for runtime queries |
| `DATABASE_URL_UNPOOLED` | Direct PostgreSQL connection string for `prisma db push` |
| `BLOB_READ_WRITE_TOKEN` | **Required.** Vercel Blob token for resume uploads & downloads |
| `RESEND_API_KEY` | Optional. Enables password reset emails via Resend |
| `EMAIL_FROM` | Optional. Sender address for password reset emails |
| `APP_URL` | Optional. Explicit base URL for reset links (auto-detected on Vercel) |
| `JSEARCH_API_KEY` | Optional. RapidAPI JSearch key to unlock live Indeed/ZipRecruiter/LinkedIn search in Discover |

## Project Layout

```
app/                  App Router pages, layouts, and route handlers
app/actions/          Auth-scoped Server Actions
app/api/extension/    Bearer-token REST API for Chrome Extension (profile, applications, resume)
app/api/resumes/      Authenticated resume download route
components/           UI shell, Kanban board, Discover feed, Radar, auth forms, shadcn/ui
extension/            Chrome Manifest V3 Companion Extension v2.0
lib/                  Auth/sessions, job feeds & matcher, resume parser, CSV, pipeline radar
prisma/schema.prisma  User, Session, PasswordResetToken, Application, ApplicationNote, Resume, Profile, WatchedCompany, ApiToken
proxy.ts              Next.js 16 session route guard
```
