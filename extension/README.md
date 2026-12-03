# Job Tracker Chrome Extension

Manifest V3 companion extension for Job Tracker. Adds skill matching, job saving, status updates, and form autofill with resume attachment on major job boards and ATS portals.

## Install locally

1. Open `chrome://extensions` in Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select this `extension/` directory (when updating later, click the reload button on the extension card).
3. In Job Tracker, go to **Settings → Profile** (`/settings/profile`), scroll to **Chrome Extension & API tokens**, generate a token, and copy it.
4. Click the extension icon → **Settings**, verify your App URL (`https://job-tracker-kappa-orpin.vercel.app` or `http://localhost:3000`), paste your token, optionally fill in Work Auth / Sponsorship / Portfolio defaults, and click **Save & Connect**.

## Features

- **On-page badge & match score**: Runs on LinkedIn Jobs, Indeed, ZipRecruiter, Glassdoor, Greenhouse, Lever, Ashby, Workday (`myworkdayjobs.com` / `myworkdaysite.com`), SmartRecruiters, iCIMS, Wellfound, and BuiltIn. Compares the posting against your profile skills and updates as you switch listings in split-pane views.
- **Multi-resume selector**: Switch between your uploaded PDF/DOCX resume versions from the popup or on-page card. Saved applications record which resume version was selected so analytics can track conversion per resume.
- **Form autofill + file attach**: Fills contact details, location, links, headline, summary, `<select>` inputs, and work authorization / sponsorship questions across main pages, open Shadow DOMs, and embedded Greenhouse/Lever/Ashby iframes, and attaches your chosen resume into file inputs.
- **Save & update tracked roles**: Extracts location, work mode, and salary range (editable in the popup), saves as `Wishlist` or `Applied`, adds notes directly to the application's timeline, and lets you update statuses without leaving the tab.
- **Quick Copy**: 1-click copy buttons for profile fields on portals that block programmatic autofill.
