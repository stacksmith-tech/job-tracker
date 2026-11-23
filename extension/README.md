# Job Tracker Companion Chrome Extension

1-click **Save to Wishlist / Log Applied** and **Autofill Form from Profile** directly inside Chrome.

## Install locally (Manifest V3)

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this `extension/` folder.
4. In Job Tracker, open **Profile** (`/settings/profile`) → **Chrome Extension & API tokens** → click **Generate extension token** and copy it.
5. Click the **Job Tracker** extension icon in Chrome, paste your App URL (e.g. `https://job-tracker-kappa-orpin.vercel.app` or `http://localhost:3000`) and your API token, then click **Save & Connect**.

## Usage

- Open any Greenhouse, Lever, Ashby, Workday, or company job posting.
- Click the extension icon:
  - **Autofill Form from Profile** fills name, email, phone, location, LinkedIn, GitHub, and headline fields.
  - **Save Wishlist** or **Log Applied** saves the posting straight into your Job Tracker (with automatic 7-day follow-up scheduling in Radar when logged as Applied).
