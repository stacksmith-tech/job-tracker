(() => {
  if (window.top !== window.self) return;
  if (document.getElementById("job-tracker-copilot-host")) return;

  const shared = globalThis.JobTrackerShared;
  if (!shared) return;

  const DEFAULT_APP_URL = "https://job-tracker-kappa-orpin.vercel.app";
  const STATUS_OPTIONS = ["WISHLIST", "APPLIED", "INTERVIEW", "OFFER", "REJECTED"];

  const state = {
    dismissed: false,
    expanded: false,
    invalidated: false,
    config: null,
    profileData: null,
    job: null,
    match: null,
    tracked: null,
    statusMsg: "",
    statusKind: "info",
    busy: false,
    lastIdentitySig: "",
    lastContentSig: "",
    lastUrl: window.location.href,
  };

  let refreshSeq = 0;
  let debounceTimer = null;
  let observer = null;

  function isContextInvalidatedError(msg) {
    return /context invalidated|receiving end does not exist/i.test(String(msg || ""));
  }

  function sendMsg(payload) {
    if (state.invalidated) {
      return Promise.resolve({ ok: false, error: "Extension reloaded. Refresh this tab." });
    }
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (res) => {
          if (chrome.runtime.lastError) {
            const errMsg = chrome.runtime.lastError.message || "Extension error";
            if (isContextInvalidatedError(errMsg)) {
              teardown(true);
            }
            resolve({ ok: false, error: errMsg });
            return;
          }
          resolve(res || { ok: false, error: "No response" });
        });
      } catch (err) {
        const errMsg = err?.message || "Extension disconnected";
        if (isContextInvalidatedError(errMsg)) {
          teardown(true);
        }
        resolve({ ok: false, error: errMsg });
      }
    });
  }

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "className") {
        node.className = v;
      } else if (k === "textContent") {
        node.textContent = String(v);
      } else if (k === "style" && typeof v === "object") {
        Object.assign(node.style, v);
      } else if (k.startsWith("on") && typeof v === "function") {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (k === "disabled" || k === "selected") {
        node[k] = Boolean(v);
      } else {
        node.setAttribute(k, String(v));
      }
    }
    for (const child of Array.isArray(children) ? children : [children]) {
      if (child === undefined || child === null || child === false) continue;
      node.appendChild(
        typeof child === "string" ? document.createTextNode(child) : child
      );
    }
    return node;
  }

  const host = document.createElement("div");
  host.id = "job-tracker-copilot-host";
  host.style.cssText =
    "position:fixed;right:18px;bottom:18px;z-index:2147483640;display:none;";
  const shadow = host.attachShadow({ mode: "open" });

  const CSS_TEXT = `
    :host {
      all: initial;
      display: block;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 12.5px;
      line-height: 1.4;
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
      --err-bg: rgba(239, 68, 68, 0.14);
      --err-fg: #dc2626;
      --err-border: rgba(239, 68, 68, 0.35);
      --shadow: 0 12px 32px rgba(0, 0, 0, 0.16);
      color: var(--fg);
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
        --err-bg: rgba(239, 68, 68, 0.18);
        --err-fg: #fca5a5;
        --err-border: rgba(239, 68, 68, 0.35);
        --shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
      }
    }
    *, *::before, *::after { box-sizing: border-box; font-family: inherit; }
    button:focus-visible, select:focus-visible, a:focus-visible {
      outline: 2px solid #10b981;
      outline-offset: 2px;
    }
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
      line-height: 1.2;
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
    .head-actions {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }
    .icon-btn {
      background: transparent;
      border: none;
      color: var(--fg-muted);
      cursor: pointer;
      padding: 3px 6px;
      border-radius: 6px;
      font-size: 14px;
      line-height: 1;
    }
    .icon-btn:hover { background: var(--border); color: var(--fg); }
    .body {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .role { font-weight: 700; font-size: 13.5px; line-height: 1.3; word-break: break-word; }
    .meta { color: var(--fg-muted); font-size: 11.5px; margin-top: 2px; word-break: break-word; }
    .chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
    .label {
      font-size: 10.5px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--fg-muted);
    }
    .row { display: flex; gap: 6px; align-items: center; }
    .row-between { display: flex; gap: 6px; align-items: center; justify-content: space-between; }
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
      color: var(--fg);
    }
    .status-msg.ok {
      background: var(--emerald-bg);
      color: var(--emerald-fg);
      border-color: var(--emerald-border);
    }
    .status-msg.err {
      background: var(--err-bg);
      color: var(--err-fg);
      border-color: var(--err-border);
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

  try {
    if (typeof CSSStyleSheet === "function" && "adoptedStyleSheets" in shadow) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS_TEXT);
      shadow.adoptedStyleSheets = [sheet];
    } else {
      const style = document.createElement("style");
      style.textContent = CSS_TEXT;
      shadow.appendChild(style);
    }
  } catch {
    const style = document.createElement("style");
    style.textContent = CSS_TEXT;
    shadow.appendChild(style);
  }

  const container = document.createElement("div");
  shadow.appendChild(container);

  function render() {
    if (state.dismissed || state.invalidated || !state.config?.copilotEnabled) {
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

    container.replaceChildren();

    if (!state.expanded) {
      const scoreNum = Number(match?.matchScore) || 0;
      const scoreText =
        connected && match?.hasCriteria
          ? `${scoreNum}% match`
          : connected
            ? "Job Tracker"
            : "Connect JT";

      const pillBtn = el(
        "button",
        {
          type: "button",
          className: "pill",
          id: "jt-expand",
          title: "Open Job Tracker Copilot",
          "aria-expanded": "false",
          onClick: () => {
            state.expanded = true;
            render();
          },
        },
        [
          el("span", { className: "dot", "aria-hidden": "true" }),
          el("span", { textContent: scoreText }),
          tracked?.tracked
            ? el("span", {
                className: "badge good",
                textContent: shared.formatStatusLabel(tracked.status),
              })
            : null,
        ]
      );
      container.appendChild(pillBtn);
      return;
    }

    const safeAppUrl = shared.safeHttpUrl(state.config?.appUrl) || DEFAULT_APP_URL;
    const scoreNum = Number(match?.matchScore) || 0;
    const matchClass =
      match && scoreNum >= 65 ? "good" : match && scoreNum >= 35 ? "warn" : "";

    const bodyChildren = [];

    // Job header
    const metaText = [
      job.company,
      job.location,
      shared.formatWorkModeLabel(job.workMode),
      job.salary,
    ]
      .filter(Boolean)
      .join(" · ");
    bodyChildren.push(
      el("div", {}, [
        el("div", { className: "role", textContent: job.role || "Job Posting" }),
        metaText ? el("div", { className: "meta", textContent: metaText }) : null,
      ])
    );

    if (!connected) {
      bodyChildren.push(
        el("div", {
          className: "status-msg",
          textContent: "Open the Job Tracker toolbar icon → Settings to paste your API token.",
        })
      );
    } else {
      if (match?.hasCriteria) {
        const matchSectionChildren = [
          el("div", { className: "row-between" }, [
            el("span", { className: "label", textContent: "Resume Match" }),
            el("span", {
              className: `badge ${matchClass}`.trim(),
              textContent: `${scoreNum}% match`,
            }),
          ]),
        ];

        if (Array.isArray(match.matchedSkills) && match.matchedSkills.length > 0) {
          matchSectionChildren.push(
            el(
              "div",
              { className: "chips" },
              match.matchedSkills
                .slice(0, 6)
                .map((s) => el("span", { className: "badge good", textContent: s }))
            )
          );
        }

        if (Array.isArray(match.missingKeywords) && match.missingKeywords.length > 0) {
          matchSectionChildren.push(
            el("div", {
              className: "label",
              style: { marginTop: "7px" },
              textContent: "Mentioned in JD",
            }),
            el(
              "div",
              { className: "chips" },
              match.missingKeywords
                .slice(0, 5)
                .map((k) => el("span", { className: "badge warn", textContent: `+ ${k}` }))
            )
          );
        }

        bodyChildren.push(el("div", {}, matchSectionChildren));
      }

      const resumes = Array.isArray(state.profileData?.resumes)
        ? state.profileData.resumes
        : [];
      if (resumes.length >= 2) {
        const storedId = state.config?.selectedResumeId || "";
        const activeResume =
          resumes.find((r) => r.id === storedId) ||
          resumes.find((r) => r.isDefault) ||
          resumes[0];
        const activeId = activeResume?.id || "";

        const resumeSelect = el(
          "select",
          {
            id: "jt-resume-select",
            "aria-label": "Resume version for autofill",
            disabled: state.busy,
            onChange: (e) => {
              const nextId = e.target.value;
              if (state.config) {
                state.config.selectedResumeId = nextId;
              }
              chrome.storage?.local?.set?.({ selectedResumeId: nextId });
            },
          },
          resumes.map((r) =>
            el("option", {
              value: r.id,
              selected: r.id === activeId,
              textContent: `${r.label}${r.isDefault ? " (Default)" : ""} — ${r.fileName}`,
            })
          )
        );
        bodyChildren.push(
          el("div", { style: { display: "flex", flexDirection: "column", gap: "4px" } }, [
            el("span", { className: "label", textContent: "Resume Version" }),
            resumeSelect,
          ])
        );
      }

      const hasResume = Boolean(
        resumes.length > 0 ||
          state.profileData?.resume?.id ||
          state.profileData?.resume?.fileName
      );
      const canAttachResume =
        hasResume && state.config?.autoAttachResume !== false;

      bodyChildren.push(
        el("button", {
          type: "button",
          className: "btn primary",
          id: "jt-autofill",
          disabled: state.busy,
          textContent: state.busy
            ? "Working…"
            : canAttachResume
              ? "Autofill Form + Attach Resume"
              : "Autofill Form from Profile",
          onClick: handleAutofill,
        })
      );

      if (tracked?.tracked) {
        const statusSelect = el(
          "select",
          { id: "jt-status-select", "aria-label": "Application status" },
          STATUS_OPTIONS.map((st) =>
            el("option", {
              value: st,
              selected: tracked.status === st,
              textContent: shared.formatStatusLabel(st),
            })
          )
        );

        bodyChildren.push(
          el("div", { className: "row" }, [
            statusSelect,
            el("button", {
              type: "button",
              className: "btn",
              id: "jt-update-status",
              style: { flex: "0 0 auto" },
              disabled: state.busy,
              textContent: "Update",
              onClick: () => handleUpdateStatus(statusSelect.value),
            }),
          ])
        );

        if (tracked.applicationId) {
          const appHref = `${safeAppUrl}/applications/${encodeURIComponent(tracked.applicationId)}`;
          bodyChildren.push(
            el("a", {
              className: "tracker-link",
              href: appHref,
              target: "_blank",
              rel: "noopener noreferrer",
              textContent: "Open in Job Tracker ↗",
            })
          );
        }
      } else {
        bodyChildren.push(
          el("div", { className: "row" }, [
            el("button", {
              type: "button",
              className: "btn",
              id: "jt-save-wishlist",
              disabled: state.busy,
              textContent: "Save Wishlist",
              onClick: () => handleSave("WISHLIST"),
            }),
            el("button", {
              type: "button",
              className: "btn primary",
              id: "jt-save-applied",
              disabled: state.busy,
              textContent: "Log Applied",
              onClick: () => handleSave("APPLIED"),
            }),
          ])
        );
      }
    }

    if (state.statusMsg) {
      const safeKind =
        state.statusKind === "ok" || state.statusKind === "err" ? state.statusKind : "info";
      bodyChildren.push(
        el("div", {
          className: `status-msg ${safeKind}`,
          role: "status",
          "aria-live": "polite",
          textContent: state.statusMsg,
        })
      );
    }

    const card = el(
      "div",
      {
        className: "card",
        role: "region",
        "aria-label": "Job Tracker Copilot",
        onKeydown: (e) => {
          if (e.key === "Escape") {
            state.expanded = false;
            render();
          }
        },
      },
      [
        el("div", { className: "card-head" }, [
          el("span", { className: "brand" }, [
            el("span", { className: "dot", "aria-hidden": "true" }),
            "Job Tracker",
          ]),
          el("div", { className: "head-actions" }, [
            el("button", {
              type: "button",
              className: "icon-btn",
              id: "jt-collapse",
              title: "Collapse",
              "aria-label": "Collapse Job Tracker Copilot",
              textContent: "−",
              onClick: () => {
                state.expanded = false;
                render();
              },
            }),
            el("button", {
              type: "button",
              className: "icon-btn",
              id: "jt-dismiss",
              title: "Hide on this tab",
              "aria-label": "Hide Job Tracker Copilot on this tab",
              textContent: "×",
              onClick: () => {
                state.dismissed = true;
                teardown(false);
                render();
              },
            }),
          ]),
        ]),
        el("div", { className: "body" }, bodyChildren),
      ]
    );

    container.appendChild(card);
  }

  async function handleAutofill() {
    state.busy = true;
    state.statusMsg = "Filling fields across page & iframes…";
    state.statusKind = "info";
    render();

    const activeResumeId = shared.resolveActiveResumeId(
      state.config?.selectedResumeId,
      state.profileData
    );
    const res = await sendMsg({
      type: "JT_AUTOFILL_TAB",
      resumeId: activeResumeId || undefined,
    });
    state.busy = false;
    if (!res.ok) {
      state.statusMsg = res.error || "Autofill failed.";
      state.statusKind = "err";
    } else {
      const { filledFields, attachedResume, resumeFileName } = res.data || {};
      const parts = [];
      if (filledFields > 0) {
        parts.push(`Filled ${filledFields} field${filledFields === 1 ? "" : "s"}`);
      }
      if (attachedResume) {
        parts.push(`attached ${resumeFileName || "resume"}`);
      }
      state.statusMsg =
        parts.length > 0
          ? `${parts.join(" & ")}.`
          : "No empty matching inputs found on this step.";
      state.statusKind = parts.length > 0 ? "ok" : "info";
    }
    render();
  }

  async function handleSave(status) {
    if (!state.job?.company || !state.job?.role) return;
    state.busy = true;
    state.statusMsg = "";
    render();

    const activeResumeId = shared.resolveActiveResumeId(
      state.config?.selectedResumeId,
      state.profileData
    );
    const res = await sendMsg({
      type: "JT_SAVE_JOB",
      company: state.job.company,
      role: state.job.role,
      url: state.job.url,
      status,
      location: state.job.location || undefined,
      workMode: state.job.workMode || undefined,
      salaryRange: state.job.salary || undefined,
      resumeId: activeResumeId || undefined,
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
      state.statusMsg = res.data.alreadyExists
        ? `Already tracked (${shared.formatStatusLabel(res.data.status)}).`
        : status === "APPLIED"
          ? "Logged Applied (7-day follow-up added in Radar)."
          : "Saved to Wishlist.";
      state.statusKind = "ok";
    }
    render();
  }

  async function handleUpdateStatus(nextStatus) {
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
      state.statusMsg = `Updated status to ${shared.formatStatusLabel(res.data.status)}.`;
      state.statusKind = "ok";
    }
    render();
  }

  async function refreshPageContext(forceCheck = false) {
    if (state.dismissed || state.invalidated) return;
    if (document.hidden && !forceCheck) return;

    const job = shared.extractJobFromPage();
    const identitySig = `${job.url}::${job.company}::${job.role}`;
    const descBucket =
      job.descriptionText && job.descriptionText.length > 0
        ? Math.min(20, Math.ceil(job.descriptionText.length / 250))
        : 0;
    const contentSig = `${identitySig}::${job.location || ""}::${job.workMode || ""}::${job.salary || ""}::${descBucket}`;

    if (!forceCheck && contentSig === state.lastContentSig) return;

    const identityChanged = forceCheck || identitySig !== state.lastIdentitySig;
    state.lastContentSig = contentSig;
    state.lastIdentitySig = identitySig;
    state.job = job;
    if (identityChanged) {
      state.statusMsg = "";
      state.tracked = null;
    }

    const mySeq = ++refreshSeq;

    if (!state.config || forceCheck) {
      const cfgRes = await sendMsg({ type: "JT_GET_CONFIG" });
      if (mySeq !== refreshSeq) return;
      if (cfgRes.ok) state.config = cfgRes.config;
    }

    if (!state.config?.copilotEnabled) {
      render();
      return;
    }

    if (state.config?.apiToken) {
      if (!state.profileData || forceCheck) {
        const profRes = await sendMsg({ type: "JT_GET_PROFILE" });
        if (mySeq !== refreshSeq) return;
        if (profRes.ok) state.profileData = profRes.data;
      }
      if (state.profileData?.profile) {
        state.match = shared.scoreJobWithProfile(job, state.profileData.profile);
      }
      if (identityChanged && (job.url || (job.company && job.role))) {
        const checkRes = await sendMsg({
          type: "JT_CHECK_JOB",
          url: job.url,
          company: job.company,
          role: job.role,
        });
        if (mySeq !== refreshSeq) return;
        state.tracked = checkRes.ok ? checkRes.data : null;
      }
    } else {
      state.profileData = null;
      state.match = null;
      state.tracked = null;
    }

    render();
  }

  function scheduleRefresh(delayMs = 400) {
    if (state.dismissed || state.invalidated || document.hidden) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      refreshPageContext(false);
    }, delayMs);
  }

  function startObserver() {
    if (observer || state.dismissed || state.invalidated) return;
    const target = document.body || document.documentElement;
    if (!target) return;
    observer = new MutationObserver((mutations) => {
      if (document.hidden) return;
      // Ignore mutations inside our own host element
      for (const m of mutations) {
        if (m.target === host || host.contains(m.target)) continue;
        scheduleRefresh(window.location.href !== state.lastUrl ? 180 : 450);
        state.lastUrl = window.location.href;
        return;
      }
    });
    observer.observe(target, { childList: true, subtree: true });
  }

  function stopObserver() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function onNavEvent() {
    state.lastUrl = window.location.href;
    scheduleRefresh(200);
  }

  function onVisibilityChange() {
    if (document.hidden) {
      stopObserver();
    } else if (!state.dismissed && !state.invalidated) {
      startObserver();
      scheduleRefresh(150);
    }
  }

  function onStorageChanged(changes, area) {
    if (area !== "local" || state.dismissed || state.invalidated) return;
    if (changes.copilotEnabled || changes.apiToken || changes.appUrl) {
      state.config = null;
      if (changes.apiToken || changes.appUrl) {
        state.profileData = null;
      }
      refreshPageContext(true);
    } else if (changes.selectedResumeId && state.config) {
      state.config.selectedResumeId =
        typeof changes.selectedResumeId.newValue === "string"
          ? changes.selectedResumeId.newValue.trim()
          : "";
      render();
    } else if (changes.autoAttachResume && state.config) {
      state.config.autoAttachResume = changes.autoAttachResume.newValue !== false;
      render();
    }
  }

  function onPageHide(e) {
    if (e?.persisted) {
      stopObserver();
    } else {
      teardown(false);
    }
  }

  function onPageShow(e) {
    if (e?.persisted && !state.dismissed && !state.invalidated) {
      if (!document.hidden) startObserver();
      refreshPageContext(true);
    }
  }

  function teardown(invalidated) {
    if (invalidated) state.invalidated = true;
    stopObserver();
    window.removeEventListener("popstate", onNavEvent);
    window.removeEventListener("hashchange", onNavEvent);
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("pageshow", onPageShow);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    if (chrome.storage?.onChanged) {
      chrome.storage.onChanged.removeListener(onStorageChanged);
    }
  }

  document.documentElement.appendChild(host);
  window.addEventListener("popstate", onNavEvent);
  window.addEventListener("hashchange", onNavEvent);
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("pageshow", onPageShow);
  document.addEventListener("visibilitychange", onVisibilityChange);
  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener(onStorageChanged);
  }

  if (!document.hidden) {
    startObserver();
  }
  refreshPageContext(true);
})();
