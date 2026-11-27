# Job Tracker Companion Chrome Extension (v2.1)

Live **Resume Match %**, **Floating On-Page Copilot**, **Multi-Resume 1-Click Iframe-Aware Autofill + Resume Auto-Attach**, **Quick Copy**, and **Structured Job Saving / Status Updates** directly inside Chrome.

## Install or Update locally (Manifest V3)

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. First-time install: click **Load unpacked** and select this `extension/` folder.
   - Updating from an older version: click the **Reload (↻)** button on the Job Tracker extension card.
4. In Job Tracker, open **Profile** (`/settings/profile`) → **Chrome Extension & API tokens** → click **Generate extension token** and copy it.
5. Click the **Job Tracker** icon in Chrome → **Settings**, confirm your App URL (`https://job-tracker-kappa-orpin.vercel.app`), paste your token, optionally set Work Auth / Sponsorship / Portfolio answers, and click **Save & Connect**.

## What's Included in v2.1

- **Multi-Resume Version Selector & Analytics Attribution**: Upload up to 5 labeled PDF/DOCX resume versions in Job Tracker (**Settings → Resumes**), switch which version Autofill attaches directly from the extension popup or floating Copilot card, and automatically link your active resume version to every application you save so `/applications/analytics` accurately tracks resume performance.
- **Editable Structured Job Metadata**: Automatically extracts job `location`, inferred work mode (`Remote`, `Hybrid`, `On-site`), and `salaryRange`, with compact editable fields right in the popup so you can tweak or add compensation, location, and work mode before saving or updating.
- **Synced Timeline Notes**: Quick notes saved or updated from the extension create real timeline entries (`ApplicationNote`) so they appear immediately on the Board, Drawer, Application Detail page, and `.ics` calendar exports.
- **Floating Copilot Pill + Live Resume Match %**: Appears cleanly in the bottom-right corner on **LinkedIn Jobs, Indeed, ZipRecruiter, Glassdoor, Greenhouse, Lever, Ashby, Workday (`myworkdayjobs.com` & `myworkdaysite.com`), SmartRecruiters, iCIMS, Wellfound, and BuiltIn**. Scores the active posting against your resume skills, highlights matched skills and JD keywords, and updates live via visibility-aware DOM observation as you click between jobs in LinkedIn/Indeed split panes (CSP & Trusted Types safe).
- **1-Click Autofill + Resume Auto-Attach**: Fills name, email, phone, city/state/location, LinkedIn, GitHub, portfolio, headline, summary, `<select>` dropdowns, and native/ARIA work auth & sponsorship radios across **main pages, open Shadow DOMs, and embedded Greenhouse/Lever/Ashby iframes** — and automatically attaches your chosen PDF/DOCX resume into `<input type="file">` when enabled.
- **Save, Add Notes & Update Status**: Save as Wishlist or Applied, attach a quick note, update already-tracked roles (Wishlist → Applied → Interview → Offer), and jump straight into `/applications/[id]`.
- **Quick Copy Tab + Dark Mode**: 1-click copy chips for every profile field on stubborn portals like Workday, with automatic Light/Dark mode matching Chrome.
