(() => {
  if (window.top !== window.self) return;
  if (document.getElementById("job-tracker-copilot-host")) return;

  const shared = globalThis.JobTrackerShared;
  if (!shared) return;

  const state = {
    dismissed: false,
    expanded: false,
    config: null,
    profileData: null,
    job: null,
    match: null,
    tracked: null,
    statusMsg: "",
    statusKind: "info",
    busy: false,
    lastSignature: "",
  };

  function sendMsg(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (res) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(res || { ok: false, error: "No response" });
        });
      } catch (err) {
        resolve({ ok: false, error: err?.message || "Extension disconnected" });
      }
    });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  const host = document.createElement("div");
  host.id = "job-tracker-copilot-host";
  host.style.cssText =
    "position:fixed;right:18px;bottom:18px;z-index:2147483640;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;";
  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    :host {
      --bg: #ffffff;
      --bg-muted: #f4f4f5;
      --fg: #18181b;
      --fg-muted: #71717a;
      --border: #e4e4e7;
      --accent: #18181b;
      --accent-fg: #ffffff;
      --emerald-bg: rgba(16, 185, 129, 0.14);
      --emerald-fg: #047857;
      --emerald-border: rgba(16, 185, 129, 0.35);
      --amber-bg: rgba(245, 158, 11, 0.14);
      --amber-fg: #b45309;
      --amber-border: rgba(245, 158, 11, 0.35);
      --shadow: 0 12px 32px rgba(0, 0, 0, 0.16);
    }
    @media (prefers-color-scheme: dark) {
      :host {
        --bg: #141417;
        --bg-muted: #1f1f24;
        --fg: #fafafa;
        --fg-muted: #a1a1aa;
        --border: #2e2e36;
        --accent: #fafafa;
        --accent-fg: #18181b;
        --emerald-bg: rgba(16, 185, 129, 0.18);
        --emerald-fg: #6ee7b7;
        --emerald-border: rgba(16, 185, 129, 0.35);
        --amber-bg: rgba(245, 158, 11, 0.18);
        --amber-fg: #fcd34d;
        --amber-border: rgba(245, 158, 11, 0.35);
        --shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
      }
    }
    * { box-sizing: border-box; }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 13px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      font-size: 12.5px;
      font-weight: 600;
      box-shadow: var(--shadow);
      cursor: pointer;
      transition: transform 0.15s ease, border-color 0.15s ease;
    }
    .pill:hover { transform: translateY(-1px); border-color: var(--fg-muted); }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #10b981;
      flex-shrink: 0;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--bg-muted);
      color: var(--fg);
    }
    .badge.good {
      background: var(--emerald-bg);
      color: var(--emerald-fg);
      border-color: var(--emerald-border);
    }
    .badge.warn {
      background: var(--amber-bg);
      color: var(--amber-fg);
      border-color: var(--amber-border);
    }
    .card {
      width: 320px;
      border-radius: 14px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      box-shadow: var(--shadow);
      overflow: hidden;
      font-size: 12.5px;
    }
    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
      background: var(--bg-muted);
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-weight: 700;
      font-size: 12.5px;
    }
    .icon-btn {
      background: transparent;
      border: none;
      color: var(--fg-muted);
      cursor: pointer;
      padding: 3px 6px;
      border-radius: 6px;
      font-size: 13px;
      line-height: 1;
    }
    .icon-btn:hover { background: var(--border); color: var(--fg); }
    .body {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .role { font-weight: 700; font-size: 13.5px; line-height: 1.3; }
    .meta { color: var(--fg-muted); font-size: 11.5px; margin-top: 2px; }
    .chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
    .label {
      font-size: 10.5px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--fg-muted);
    }
    .row { display: flex; gap: 6px; }
    button.btn {
      flex: 1;
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      background: var(--bg);
      color: var(--fg);
    }
    button.btn:hover:not(:disabled) { background: var(--bg-muted); }
    button.btn.primary {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: transparent;
    }
    button.btn.primary:hover:not(:disabled) { opacity: 0.9; }
    button.btn:disabled { opacity: 0.55; cursor: not-allowed; }
    select {
      flex: 1;
      padding: 6px 8px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      font-size: 12px;
    }
    .status-msg {
      padding: 7px 9px;
      border-radius: 8px;
      font-size: 11.5px;
      border: 1px solid var(--border);
      background: var(--bg-muted);
    }
    .status-msg.ok {
      background: var(--emerald-bg);
      color: var(--emerald-fg);
      border-color: var(--emerald-border);
    }
    .status-msg.err {
      background: rgba(239, 68, 68, 0.14);
      color: #dc2626;
      border-color: rgba(239, 68, 68, 0.35);
    }
    a.tracker-link {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 11.5px;
      color: var(--fg-muted);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    a.tracker-link:hover { color: var(--fg); }
  `;

  const container = document.createElement("div");
  shadow.appendChild(style);
  shadow.appendChild(container);

  function render() {
    if (state.dismissed || !state.config?.copilotEnabled) {
      host.style.display = "none";
      return;
    }
    const job = state.job;
    if (!job || (!job.role && !job.company)) {
      host.style.display = "none";
      return;
    }
    host.style.display = "block";

    const connected = Boolean(state.config?.apiToken);
    const match = state.match;
    const tracked = state.tracked;

    if (!state.expanded) {
      const scoreText =
        connected && match?.hasCriteria
          ? `${match.matchScore}% match`
          : connected
            ? "Job Tracker"
            : "Connect JT";
      const trackedText = tracked?.tracked ? `· ${tracked.status}` : "";
      container.innerHTML = `
        <button class="pill" id="jt-expand" title="Open Job Tracker Copilot">
          <span class="dot"></span>
          <span>${escapeHtml(scoreText)}</span>
          ${trackedText ? `<span class="badge good">${escapeHtml(trackedText.slice(2))}</span>` : ""}
        </button>
      `;
      container.querySelector("#jt-expand")?.addEventListener("click", () => {
        state.expanded = true;
        render();
      });
      return;
    }

    const appUrl = state.config?.appUrl || "https://job-tracker-kappa-orpin.vercel.app";
    const matchClass =
      match && match.matchScore >= 65
        ? "good"
        : match && match.matchScore >= 35
          ? "warn"
          : "";

    container.innerHTML = `
      <div class="card">
        <div class="card-head">
          <span class="brand"><span class="dot"></span>Job Tracker</span>
          <div>
            <button class="icon-btn" id="jt-collapse" title="Collapse">−</button>
            <button class="icon-btn" id="jt-dismiss" title="Hide on this tab">×</button>
          </div>
        </div>
        <div class="body">
          <div>
            <div class="role">${escapeHtml(job.role || "Job Posting")}</div>
            <div class="meta">
              ${escapeHtml([job.company, job.location, job.salary].filter(Boolean).join(" · "))}
            </div>
          </div>

          ${
            !connected
              ? `<div class="status-msg">Open the Job Tracker toolbar icon → Settings to paste your API token.</div>`
              : `
                ${
                  match?.hasCriteria
                    ? `
                      <div>
                        <div class="row" style="align-items:center;justify-content:space-between;">
                          <span class="label">Resume Match</span>
                          <span class="badge ${matchClass}">${match.matchScore}% match</span>
                        </div>
                        ${
                          match.matchedSkills.length > 0
                            ? `<div class="chips">${match.matchedSkills
                                .slice(0, 6)
                                .map((s) => `<span class="badge good">${escapeHtml(s)}</span>`)
                                .join("")}</div>`
                            : ""
                        }
                        ${
                          match.missingKeywords.length > 0
                            ? `<div class="label" style="margin-top:7px;">Mentioned in JD</div>
                               <div class="chips">${match.missingKeywords
                                 .slice(0, 5)
                                 .map((k) => `<span class="badge warn">+ ${escapeHtml(k)}</span>`)
                                 .join("")}</div>`
                            : ""
                        }
                      </div>
                    `
                    : ""
                }

                <button class="btn primary" id="jt-autofill" ${state.busy ? "disabled" : ""}>
                  ${state.busy ? "Working…" : "Autofill Form + Attach Resume"}
                </button>

                ${
                  tracked?.tracked
                    ? `
                      <div class="row">
                        <select id="jt-status-select">
                          ${["WISHLIST", "APPLIED", "INTERVIEW", "OFFER", "REJECTED"]
                            .map(
                              (st) =>
                                `<option value="${st}" ${tracked.status === st ? "selected" : ""}>${st}</option>`
                            )
                            .join("")}
                        </select>
                        <button class="btn" id="jt-update-status" style="flex:0 0 auto;" ${state.busy ? "disabled" : ""}>Update</button>
                      </div>
                      <a class="tracker-link" href="${escapeHtml(`${appUrl}/applications/${tracked.applicationId}`)}" target="_blank" rel="noopener noreferrer">
                        Open in Job Tracker ↗
                      </a>
                    `
                    : `
                      <div class="row">
                        <button class="btn" id="jt-save-wishlist" ${state.busy ? "disabled" : ""}>Save Wishlist</button>
                        <button class="btn primary" id="jt-save-applied" ${state.busy ? "disabled" : ""}>Log Applied</button>
                      </div>
                    `
                }
              `
          }

          ${
            state.statusMsg
              ? `<div class="status-msg ${state.statusKind}">${escapeHtml(state.statusMsg)}</div>`
              : ""
          }
        </div>
      </div>
    `;

    container.querySelector("#jt-collapse")?.addEventListener("click", () => {
      state.expanded = false;
      render();
    });
    container.querySelector("#jt-dismiss")?.addEventListener("click", () => {
      state.dismissed = true;
      render();
    });
    container.querySelector("#jt-autofill")?.addEventListener("click", handleAutofill);
    container.querySelector("#jt-save-wishlist")?.addEventListener("click", () => handleSave("WISHLIST"));
    container.querySelector("#jt-save-applied")?.addEventListener("click", () => handleSave("APPLIED"));
    container.querySelector("#jt-update-status")?.addEventListener("click", handleUpdateStatus);
  }

  async function handleAutofill() {
    state.busy = true;
    state.statusMsg = "Filling fields across page & iframes…";
    state.statusKind = "info";
    render();

    const res = await sendMsg({ type: "JT_AUTOFILL_TAB" });
    state.busy = false;
    if (!res.ok) {
      state.statusMsg = res.error || "Autofill failed.";
      state.statusKind = "err";
    } else {
      const { filledFields, attachedResume, resumeFileName } = res.data || {};
      const parts = [];
      if (filledFields > 0) parts.push(`Filled ${filledFields} field${filledFields === 1 ? "" : "s"}`);
      if (attachedResume) parts.push(`attached ${resumeFileName || "resume"}`);
      state.statusMsg =
        parts.length > 0 ? `${parts.join(" & ")}.` : "No empty matching inputs found on this step.";
      state.statusKind = parts.length > 0 ? "ok" : "info";
    }
    render();
  }

  async function handleSave(status) {
    if (!state.job?.company || !state.job?.role) return;
    state.busy = true;
    state.statusMsg = "";
    render();

    const res = await sendMsg({
      type: "JT_SAVE_JOB",
      company: state.job.company,
      role: state.job.role,
      url: state.job.url,
      status,
      notes: state.job.salary ? `Salary: ${state.job.salary}` : undefined,
    });
    state.busy = false;
    if (!res.ok) {
      state.statusMsg = res.error || "Could not save job.";
      state.statusKind = "err";
    } else {
      state.tracked = {
        tracked: true,
        applicationId: res.data.id,
        status: res.data.status,
      };
      state.statusMsg =
        status === "APPLIED"
          ? "Logged Applied (7-day follow-up added in Radar)."
          : "Saved to Wishlist.";
      state.statusKind = "ok";
    }
    render();
  }

  async function handleUpdateStatus() {
    const select = container.querySelector("#jt-status-select");
    const nextStatus = select?.value;
    if (!nextStatus || !state.tracked?.applicationId) return;

    state.busy = true;
    render();
    const res = await sendMsg({
      type: "JT_UPDATE_JOB",
      id: state.tracked.applicationId,
      status: nextStatus,
    });
    state.busy = false;
    if (!res.ok) {
      state.statusMsg = res.error || "Update failed.";
      state.statusKind = "err";
    } else {
      state.tracked.status = res.data.status;
      state.statusMsg = `Updated status to ${res.data.status}.`;
      state.statusKind = "ok";
    }
    render();
  }

  async function refreshPageContext() {
    if (state.dismissed) return;
    const job = shared.extractJobFromPage();
    const sig = `${job.url}::${job.company}::${job.role}`;
    if (sig === state.lastSignature) return;
    state.lastSignature = sig;
    state.job = job;
    state.statusMsg = "";

    if (!state.config) {
      const cfgRes = await sendMsg({ type: "JT_GET_CONFIG" });
      if (cfgRes.ok) state.config = cfgRes.config;
    }

    if (!state.config?.copilotEnabled) {
      render();
      return;
    }

    if (state.config?.apiToken) {
      if (!state.profileData) {
        const profRes = await sendMsg({ type: "JT_GET_PROFILE" });
        if (profRes.ok) state.profileData = profRes.data;
      }
      if (state.profileData?.profile) {
        state.match = shared.scoreJobWithProfile(job, state.profileData.profile);
      }
      const checkRes = await sendMsg({
        type: "JT_CHECK_JOB",
        url: job.url,
        company: job.company,
        role: job.role,
      });
      state.tracked = checkRes.ok ? checkRes.data : null;
    }

    render();
  }

  document.documentElement.appendChild(host);
  refreshPageContext();

  // Watch LinkedIn/Indeed split-pane clicks & SPA route changes.
  setInterval(() => {
    refreshPageContext();
  }, 1400);
})();
