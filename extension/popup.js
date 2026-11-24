const DEFAULT_APP_URL = "https://job-tracker-kappa-orpin.vercel.app";

const els = {
  toggleSettings: document.getElementById("toggleSettings"),
  openDashboardLink: document.getElementById("openDashboardLink"),
  settingsPanel: document.getElementById("settingsPanel"),
  appUrl: document.getElementById("appUrl"),
  apiToken: document.getElementById("apiToken"),
  copilotEnabled: document.getElementById("copilotEnabled"),
  autoAttachResume: document.getElementById("autoAttachResume"),
  workAuth: document.getElementById("workAuth"),
  sponsorship: document.getElementById("sponsorship"),
  yearsExperience: document.getElementById("yearsExperience"),
  desiredSalary: document.getElementById("desiredSalary"),
  portfolioUrl: document.getElementById("portfolioUrl"),
  saveSettings: document.getElementById("saveSettings"),

  tabJobBtn: document.getElementById("tabJobBtn"),
  tabCopyBtn: document.getElementById("tabCopyBtn"),
  jobTab: document.getElementById("jobTab"),
  copyTab: document.getElementById("copyTab"),

  statsStrip: document.getElementById("statsStrip"),
  statsText: document.getElementById("statsText"),
  resumeBadge: document.getElementById("resumeBadge"),
  autofillBtn: document.getElementById("autofillBtn"),

  matchCard: document.getElementById("matchCard"),
  matchScoreBadge: document.getElementById("matchScoreBadge"),
  matchedSkillsWrap: document.getElementById("matchedSkillsWrap"),
  missingKeywordsSection: document.getElementById("missingKeywordsSection"),
  missingKeywordsWrap: document.getElementById("missingKeywordsWrap"),

  company: document.getElementById("company"),
  role: document.getElementById("role"),
  jobUrl: document.getElementById("jobUrl"),
  notes: document.getElementById("notes"),
  trackedBadge: document.getElementById("trackedBadge"),
  unsavedActions: document.getElementById("unsavedActions"),
  saveWishlistBtn: document.getElementById("saveWishlistBtn"),
  saveAppliedBtn: document.getElementById("saveAppliedBtn"),
  trackedActions: document.getElementById("trackedActions"),
  trackedStatusSelect: document.getElementById("trackedStatusSelect"),
  updateTrackedBtn: document.getElementById("updateTrackedBtn"),
  openTrackedLink: document.getElementById("openTrackedLink"),

  copyList: document.getElementById("copyList"),
  statusBox: document.getElementById("statusBox"),
};

let currentAppUrl = DEFAULT_APP_URL;
let trackedApplicationId = null;
let extractedJob = null;
let cachedProfilePayload = null;

function setStatus(message, kind = "info") {
  els.statusBox.textContent = message;
  els.statusBox.className = `status ${kind}`;
}

function clearStatus() {
  els.statusBox.className = "status";
  els.statusBox.textContent = "";
}

function cleanBaseUrl(raw) {
  return (raw || DEFAULT_APP_URL).trim().replace(/\/+$/, "");
}

function sendBg(payload) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(payload, (res) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!res?.ok) {
        reject(new Error(res?.error || "Extension request failed."));
        return;
      }
      resolve(res);
    });
  });
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function setTrackedState(appId, status, existingNotes) {
  trackedApplicationId = appId;
  if (appId) {
    els.trackedBadge.textContent = `In tracker (${status})`;
    els.trackedBadge.classList.remove("hidden");
    els.unsavedActions.classList.add("hidden");
    els.trackedActions.classList.remove("hidden");
    els.trackedStatusSelect.value = status || "WISHLIST";
    els.openTrackedLink.href = `${currentAppUrl}/applications/${appId}`;
    if (typeof existingNotes === "string" && existingNotes && !els.notes.value.trim()) {
      els.notes.value = existingNotes;
    }
  } else {
    els.trackedBadge.classList.add("hidden");
    els.unsavedActions.classList.remove("hidden");
    els.trackedActions.classList.add("hidden");
  }
}

function renderMatchPreview(job, profile) {
  const shared = globalThis.JobTrackerShared;
  if (!shared || !job || !profile) {
    els.matchCard.classList.add("hidden");
    return;
  }

  const result = shared.scoreJobWithProfile(job, profile);
  if (!result.hasCriteria) {
    els.matchCard.classList.add("hidden");
    return;
  }

  els.matchCard.classList.remove("hidden");
  els.matchScoreBadge.textContent = `${result.matchScore}% match`;
  els.matchScoreBadge.className =
    result.matchScore >= 65
      ? "pill"
      : result.matchScore >= 35
        ? "pill warn"
        : "pill neutral";

  els.matchedSkillsWrap.innerHTML = "";
  if (result.matchedSkills.length > 0) {
    for (const skill of result.matchedSkills.slice(0, 8)) {
      const span = document.createElement("span");
      span.className = "pill";
      span.textContent = skill;
      els.matchedSkillsWrap.appendChild(span);
    }
  } else {
    const empty = document.createElement("span");
    empty.style.fontSize = "11.5px";
    empty.style.color = "var(--fg-muted)";
    empty.textContent = "No direct skill overlaps detected in this page text.";
    els.matchedSkillsWrap.appendChild(empty);
  }

  els.missingKeywordsWrap.innerHTML = "";
  if (result.missingKeywords.length > 0) {
    els.missingKeywordsSection.classList.remove("hidden");
    for (const kw of result.missingKeywords.slice(0, 6)) {
      const span = document.createElement("span");
      span.className = "pill warn";
      span.textContent = `+ ${kw}`;
      els.missingKeywordsWrap.appendChild(span);
    }
  } else {
    els.missingKeywordsSection.classList.add("hidden");
  }
}

function renderQuickCopy(profileData, extraAnswers) {
  els.copyList.innerHTML = "";
  const profile = profileData?.profile;
  if (!profile) {
    const msg = document.createElement("div");
    msg.className = "card";
    msg.style.color = "var(--fg-muted)";
    msg.textContent = "Connect your API token in Settings to load Quick Copy fields from your Profile.";
    els.copyList.appendChild(msg);
    return;
  }

  const items = [
    { label: "Full Name", value: profile.fullName },
    { label: "Email", value: profile.email },
    { label: "Phone", value: profile.phone },
    { label: "Location", value: profile.location },
    { label: "LinkedIn", value: profile.linkedinUrl },
    { label: "GitHub", value: profile.githubUrl },
    { label: "Portfolio", value: extraAnswers?.portfolioUrl || "" },
    { label: "Headline", value: profile.headline },
    { label: "Summary", value: profile.summary },
    {
      label: "Skills",
      value: Array.isArray(profile.skills) ? profile.skills.join(", ") : "",
    },
  ].filter((item) => Boolean(item.value && String(item.value).trim()));

  if (items.length === 0) {
    const msg = document.createElement("div");
    msg.className = "card";
    msg.style.color = "var(--fg-muted)";
    msg.textContent = "Your profile fields are empty. Fill them out in Settings → Profile.";
    els.copyList.appendChild(msg);
    return;
  }

  for (const item of items) {
    const row = document.createElement("div");
    row.className = "copy-item";

    const meta = document.createElement("div");
    meta.className = "copy-meta";

    const lbl = document.createElement("div");
    lbl.className = "copy-label";
    lbl.textContent = item.label;

    const val = document.createElement("div");
    val.className = "copy-value";
    val.textContent = item.value;
    val.title = item.value;

    meta.appendChild(lbl);
    meta.appendChild(val);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.textContent = "Copy";
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(item.value);
        btn.textContent = "Copied!";
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1200);
      } catch {
        setStatus("Clipboard copy was blocked by Chrome.", "err");
      }
    });

    row.appendChild(meta);
    row.appendChild(btn);
    els.copyList.appendChild(row);
  }
}

function renderProfileHeader(data) {
  if (!data) return;
  const stats = data.stats;
  if (stats) {
    els.statsStrip.classList.remove("hidden");
    els.statsText.innerHTML = `<strong>${stats.total}</strong> tracked · <strong>${stats.applied}</strong> applied · <strong>${stats.interview}</strong> interview`;
  }
  if (data.resume?.fileName) {
    els.resumeBadge.textContent = data.resume.fileName;
    els.resumeBadge.className = "pill";
    els.resumeBadge.classList.remove("hidden");
    els.autofillBtn.textContent = "Autofill Form + Attach Resume";
  } else {
    els.resumeBadge.textContent = "No resume";
    els.resumeBadge.className = "pill neutral";
    els.resumeBadge.classList.remove("hidden");
    els.autofillBtn.textContent = "Autofill Form from Profile";
  }
}

async function loadConnectedData(extraAnswers) {
  try {
    const { data } = await sendBg({ type: "JT_GET_PROFILE" });
    cachedProfilePayload = data;
    renderProfileHeader(data);
    renderQuickCopy(data, extraAnswers);
    if (extractedJob) {
      renderMatchPreview(extractedJob, data.profile);
    }
  } catch {
    renderQuickCopy(null, extraAnswers);
  }
}

async function init() {
  const { config } = await sendBg({ type: "JT_GET_CONFIG" });
  currentAppUrl = config.appUrl;
  els.openDashboardLink.href = `${currentAppUrl}/applications`;

  els.appUrl.value = config.appUrl;
  els.apiToken.value = config.apiToken;
  els.copilotEnabled.checked = config.copilotEnabled !== false;
  els.autoAttachResume.checked = config.autoAttachResume !== false;

  const extra = config.extraAnswers || {};
  els.workAuth.value = extra.workAuth || "";
  els.sponsorship.value = extra.sponsorship || "";
  els.yearsExperience.value = extra.yearsExperience || "";
  els.desiredSalary.value = extra.desiredSalary || "";
  els.portfolioUrl.value = extra.portfolioUrl || "";

  if (!config.apiToken) {
    els.settingsPanel.classList.remove("hidden");
  }

  const tab = await getActiveTab();
  if (tab?.id && tab.url && /^https?:\/\//i.test(tab.url)) {
    els.jobUrl.value = tab.url;
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: globalThis.JobTrackerShared.extractJobFromPage,
      });
      if (result) {
        extractedJob = result;
        els.company.value = result.company || "";
        els.role.value = result.role || "";
        els.jobUrl.value = result.url || tab.url;
        if (result.salary && !els.notes.value.trim()) {
          els.notes.value = `Salary: ${result.salary}`;
        }
      }
    } catch {
      // Restricted browser page (chrome://, Web Store, etc.)
    }

    if (config.apiToken) {
      await Promise.all([
        loadConnectedData(extra),
        (async () => {
          try {
            const checkRes = await sendBg({
              type: "JT_CHECK_JOB",
              url: els.jobUrl.value,
              company: els.company.value,
              role: els.role.value,
            });
            if (checkRes.data?.tracked) {
              setTrackedState(
                checkRes.data.applicationId,
                checkRes.data.status,
                checkRes.data.notes
              );
            }
          } catch {
            // Silent check on open
          }
        })(),
      ]);
    }
  } else if (config.apiToken) {
    await loadConnectedData(extra);
  }
}

els.tabJobBtn.addEventListener("click", () => {
  els.tabJobBtn.classList.add("active");
  els.tabJobBtn.setAttribute("aria-selected", "true");
  els.tabCopyBtn.classList.remove("active");
  els.tabCopyBtn.setAttribute("aria-selected", "false");
  els.jobTab.classList.remove("hidden");
  els.copyTab.classList.add("hidden");
});

els.tabCopyBtn.addEventListener("click", () => {
  els.tabCopyBtn.classList.add("active");
  els.tabCopyBtn.setAttribute("aria-selected", "true");
  els.tabJobBtn.classList.remove("active");
  els.tabJobBtn.setAttribute("aria-selected", "false");
  els.copyTab.classList.remove("hidden");
  els.jobTab.classList.add("hidden");
});

els.toggleSettings.addEventListener("click", () => {
  els.settingsPanel.classList.toggle("hidden");
});

els.saveSettings.addEventListener("click", async () => {
  clearStatus();
  const appUrl = cleanBaseUrl(els.appUrl.value);
  const apiToken = els.apiToken.value.trim();
  const copilotEnabled = els.copilotEnabled.checked;
  const autoAttachResume = els.autoAttachResume.checked;
  const extraAnswers = {
    workAuth: els.workAuth.value,
    sponsorship: els.sponsorship.value,
    yearsExperience: els.yearsExperience.value.trim(),
    desiredSalary: els.desiredSalary.value.trim(),
    portfolioUrl: els.portfolioUrl.value.trim(),
  };

  await chrome.storage.local.set({
    appUrl,
    apiToken,
    copilotEnabled,
    autoAttachResume,
    extraAnswers,
  });
  currentAppUrl = appUrl;
  els.openDashboardLink.href = `${currentAppUrl}/applications`;

  try {
    await sendBg({ type: "JT_CLEAR_CACHE" });
    const { data } = await sendBg({ type: "JT_GET_PROFILE", force: true });
    cachedProfilePayload = data;
    renderProfileHeader(data);
    renderQuickCopy(data, extraAnswers);
    if (extractedJob) renderMatchPreview(extractedJob, data.profile);
    els.settingsPanel.classList.add("hidden");
    setStatus(
      `Connected as ${data.profile.fullName || data.profile.email || "your account"}.`,
      "ok"
    );
  } catch (err) {
    setStatus(err.message, "err");
  }
});

els.autofillBtn.addEventListener("click", async () => {
  els.autofillBtn.disabled = true;
  setStatus("Filling fields across page & embedded iframes…", "info");
  try {
    const tab = await getActiveTab();
    if (!tab?.id) throw new Error("No active tab found.");
    const { data } = await sendBg({ type: "JT_AUTOFILL_TAB", tabId: tab.id });
    const parts = [];
    if (data.filledFields > 0) {
      parts.push(
        `Autofilled ${data.filledFields} ${data.filledFields === 1 ? "field" : "fields"}`
      );
    }
    if (data.attachedResume) {
      parts.push(`attached ${data.resumeFileName || "resume"}`);
    }
    if (parts.length > 0) {
      setStatus(`${parts.join(" and ")}.`, "ok");
    } else {
      setStatus("No empty matching inputs found on this page.", "info");
    }
  } catch (err) {
    setStatus(err.message, "err");
  } finally {
    els.autofillBtn.disabled = false;
  }
});

async function saveCurrentJob(status) {
  const company = els.company.value.trim();
  const role = els.role.value.trim();
  const url = els.jobUrl.value.trim();
  const notes = els.notes.value.trim();
  if (!company || !role) {
    setStatus("Enter both Company and Role before saving.", "err");
    return;
  }

  els.saveWishlistBtn.disabled = true;
  els.saveAppliedBtn.disabled = true;
  try {
    const { data } = await sendBg({
      type: "JT_SAVE_JOB",
      company,
      role,
      url,
      status,
      notes: notes || undefined,
    });
    setTrackedState(data.id, data.status, notes);
    setStatus(
      data.alreadyExists
        ? "Already saved in your Job Tracker."
        : status === "APPLIED"
          ? "Logged Applied (7-day follow-up scheduled in Radar)."
          : "Saved to Wishlist.",
      "ok"
    );
    await loadConnectedData((await sendBg({ type: "JT_GET_CONFIG" })).config.extraAnswers);
  } catch (err) {
    setStatus(err.message, "err");
  } finally {
    els.saveWishlistBtn.disabled = false;
    els.saveAppliedBtn.disabled = false;
  }
}

els.saveWishlistBtn.addEventListener("click", () => saveCurrentJob("WISHLIST"));
els.saveAppliedBtn.addEventListener("click", () => saveCurrentJob("APPLIED"));

els.updateTrackedBtn.addEventListener("click", async () => {
  if (!trackedApplicationId) return;
  els.updateTrackedBtn.disabled = true;
  try {
    const nextStatus = els.trackedStatusSelect.value;
    const nextNotes = els.notes.value.trim();
    const { data } = await sendBg({
      type: "JT_UPDATE_JOB",
      id: trackedApplicationId,
      status: nextStatus,
      notes: nextNotes,
    });
    setTrackedState(data.id, data.status, data.notes);
    setStatus(`Updated to ${data.status}.`, "ok");
    if (cachedProfilePayload) {
      await loadConnectedData((await sendBg({ type: "JT_GET_CONFIG" })).config.extraAnswers);
    }
  } catch (err) {
    setStatus(err.message, "err");
  } finally {
    els.updateTrackedBtn.disabled = false;
  }
});

init();
