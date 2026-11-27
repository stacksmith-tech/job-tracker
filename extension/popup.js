const DEFAULT_APP_URL = "https://job-tracker-kappa-orpin.vercel.app";

const els = {
  toggleSettings: document.getElementById("toggleSettings"),
  openDashboardLink: document.getElementById("openDashboardLink"),
  settingsPanel: document.getElementById("settingsPanel"),
  appUrl: document.getElementById("appUrl"),
  apiToken: document.getElementById("apiToken"),
  toggleTokenVisibility: document.getElementById("toggleTokenVisibility"),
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
  resumeSelectorWrap: document.getElementById("resumeSelectorWrap"),
  resumeVersionSelect: document.getElementById("resumeVersionSelect"),
  autofillBtn: document.getElementById("autofillBtn"),

  matchCard: document.getElementById("matchCard"),
  matchScoreBadge: document.getElementById("matchScoreBadge"),
  matchedSkillsWrap: document.getElementById("matchedSkillsWrap"),
  missingKeywordsSection: document.getElementById("missingKeywordsSection"),
  missingKeywordsWrap: document.getElementById("missingKeywordsWrap"),

  company: document.getElementById("company"),
  role: document.getElementById("role"),
  jobLocation: document.getElementById("jobLocation"),
  jobWorkMode: document.getElementById("jobWorkMode"),
  jobSalaryRange: document.getElementById("jobSalaryRange"),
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
let selectedResumeId = "";
let isHttpTab = false;

function setStatus(message, kind = "info") {
  const safeKind = kind === "ok" || kind === "err" ? kind : "info";
  els.statusBox.textContent = message;
  els.statusBox.className = `status ${safeKind}`;
}

function clearStatus() {
  els.statusBox.className = "status";
  els.statusBox.textContent = "";
}

function validateAppUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return { ok: true, url: DEFAULT_APP_URL };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: "App URL must start with https:// or http://." };
    }
    return {
      ok: true,
      url: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, ""),
    };
  } catch {
    return { ok: false, error: "Enter a valid App URL (e.g. https://job-tracker-kappa-orpin.vercel.app)." };
  }
}

function setSettingsOpen(open) {
  els.settingsPanel.classList.toggle("hidden", !open);
  els.toggleSettings.setAttribute("aria-expanded", String(open));
}

function sendBg(payload) {
  return new Promise((resolve, reject) => {
    try {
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
    } catch (err) {
      reject(new Error(err?.message || "Extension background worker unavailable."));
    }
  });
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function formatStatus(status) {
  return globalThis.JobTrackerShared?.formatStatusLabel?.(status) || status || "";
}

function getActiveResumeId() {
  return (
    globalThis.JobTrackerShared?.resolveActiveResumeId?.(
      selectedResumeId,
      cachedProfilePayload
    ) ||
    selectedResumeId ||
    ""
  );
}

function setTrackedState(
  appId,
  status,
  existingNotes,
  metadata = null,
  overwriteEmpty = false
) {
  trackedApplicationId = appId;
  if (appId) {
    els.trackedBadge.textContent = `In tracker (${formatStatus(status)})`;
    els.trackedBadge.classList.remove("hidden");
    els.unsavedActions.classList.add("hidden");
    els.trackedActions.classList.remove("hidden");
    els.trackedStatusSelect.value = status || "WISHLIST";
    els.openTrackedLink.href = `${currentAppUrl}/applications/${encodeURIComponent(appId)}`;
    if (typeof existingNotes === "string") {
      if (overwriteEmpty || (existingNotes && !els.notes.value.trim())) {
        els.notes.value = existingNotes;
      }
    }
    if (metadata) {
      if (overwriteEmpty || metadata.location) {
        els.jobLocation.value = metadata.location || "";
      }
      if (overwriteEmpty || metadata.workMode) {
        els.jobWorkMode.value = metadata.workMode || "";
      }
      if (overwriteEmpty || metadata.salaryRange) {
        els.jobSalaryRange.value = metadata.salaryRange || "";
      }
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

  els.matchedSkillsWrap.replaceChildren();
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

  els.missingKeywordsWrap.replaceChildren();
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
  els.copyList.replaceChildren();
  const profile = profileData?.profile;
  if (!profile) {
    const msg = document.createElement("div");
    msg.className = "card";
    msg.style.color = "var(--fg-muted)";
    msg.textContent =
      "Connect your API token in Settings to load Quick Copy fields from your Profile.";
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
    btn.setAttribute("aria-label", `Copy ${item.label}`);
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

function updateResumeBadgeForSelection(resumes, fallbackResume) {
  const list = Array.isArray(resumes) ? resumes : [];
  const active =
    list.find((r) => r.id === selectedResumeId) ||
    list.find((r) => r.isDefault) ||
    list[0] ||
    fallbackResume ||
    null;

  if (active?.fileName) {
    const labelText =
      active.label && active.label !== "Default"
        ? active.label
        : active.fileName;
    els.resumeBadge.textContent = labelText;
    els.resumeBadge.title =
      active.label && active.label !== active.fileName
        ? `${active.label} — ${active.fileName}`
        : active.fileName;
    els.resumeBadge.className = "pill resume-badge";
    els.autofillBtn.textContent = els.autoAttachResume.checked
      ? "Autofill Form + Attach Resume"
      : "Autofill Form from Profile";
  } else {
    els.resumeBadge.textContent = "No resume";
    els.resumeBadge.title = "Upload a resume in Job Tracker → Settings → Resumes";
    els.resumeBadge.className = "pill neutral resume-badge";
    els.autofillBtn.textContent = "Autofill Form from Profile";
  }
}

function renderProfileHeader(data) {
  if (!data) return;
  const stats = data.stats;
  if (stats) {
    els.statsStrip.classList.remove("hidden");
    const makeStrong = (n) => {
      const s = document.createElement("strong");
      s.textContent = String(Number(n) || 0);
      return s;
    };
    els.statsText.replaceChildren(
      makeStrong(stats.total),
      document.createTextNode(" tracked · "),
      makeStrong(stats.applied),
      document.createTextNode(" applied · "),
      makeStrong(stats.interview),
      document.createTextNode(" interview")
    );
  }

  const resumes = Array.isArray(data.resumes) ? data.resumes : [];
  if (resumes.length >= 2) {
    const validSelected = resumes.some((r) => r.id === selectedResumeId);
    if (!validSelected) {
      const defaultItem = resumes.find((r) => r.isDefault) || resumes[0];
      selectedResumeId = defaultItem?.id || "";
      chrome.storage.local.set({ selectedResumeId }).catch(() => {});
    }

    els.resumeVersionSelect.replaceChildren();
    for (const r of resumes) {
      const opt = document.createElement("option");
      opt.value = r.id;
      opt.textContent = `${r.label}${r.isDefault ? " (Default)" : ""} — ${r.fileName}`;
      opt.selected = r.id === selectedResumeId;
      els.resumeVersionSelect.appendChild(opt);
    }
    els.resumeSelectorWrap.classList.remove("hidden");
  } else {
    els.resumeSelectorWrap.classList.add("hidden");
    if (resumes.length === 1) {
      selectedResumeId = resumes[0].id;
    } else if (selectedResumeId) {
      selectedResumeId = "";
      chrome.storage.local.remove("selectedResumeId").catch(() => {});
    }
  }

  updateResumeBadgeForSelection(resumes, data.resume);
}

async function checkTrackedJob() {
  const url = els.jobUrl.value.trim();
  const company = els.company.value.trim();
  const role = els.role.value.trim();
  if (!url && !(company && role)) return;
  try {
    const checkRes = await sendBg({
      type: "JT_CHECK_JOB",
      url,
      company,
      role,
    });
    if (checkRes.data?.tracked) {
      setTrackedState(
        checkRes.data.applicationId,
        checkRes.data.status,
        checkRes.data.notes,
        checkRes.data,
        false
      );
    } else {
      setTrackedState(null);
    }
  } catch {
    // Keep current UI state on passive check error
  }
}

async function loadConnectedData(extraAnswers, showAuthErrors = false) {
  try {
    const { data } = await sendBg({ type: "JT_GET_PROFILE" });
    cachedProfilePayload = data;
    renderProfileHeader(data);
    renderQuickCopy(data, extraAnswers);
    if (extractedJob) {
      renderMatchPreview(extractedJob, data.profile);
    }
  } catch (err) {
    renderQuickCopy(null, extraAnswers);
    if (showAuthErrors && err?.message) {
      setStatus(err.message, "err");
      if (/invalid|expired|missing api token/i.test(err.message)) {
        setSettingsOpen(true);
      }
    }
  }
}

function selectTab(which) {
  const isJob = which === "job";
  els.tabJobBtn.classList.toggle("active", isJob);
  els.tabJobBtn.setAttribute("aria-selected", String(isJob));
  els.tabJobBtn.tabIndex = isJob ? 0 : -1;

  els.tabCopyBtn.classList.toggle("active", !isJob);
  els.tabCopyBtn.setAttribute("aria-selected", String(!isJob));
  els.tabCopyBtn.tabIndex = isJob ? -1 : 0;

  els.jobTab.classList.toggle("hidden", !isJob);
  els.copyTab.classList.toggle("hidden", isJob);
}

async function init() {
  try {
    const { config } = await sendBg({ type: "JT_GET_CONFIG" });
    currentAppUrl = config.appUrl;
    selectedResumeId = config.selectedResumeId || "";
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
      setSettingsOpen(true);
    }

    const tab = await getActiveTab();
    isHttpTab = Boolean(tab?.id && tab.url && /^https?:\/\//i.test(tab.url));
    if (isHttpTab) {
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
          els.jobLocation.value = result.location || "";
          els.jobWorkMode.value = result.workMode || "";
          els.jobSalaryRange.value = result.salary || "";
          els.jobUrl.value = result.url || tab.url;
        }
      } catch {
        // Restricted browser page (chrome://, Web Store, etc.)
      }

      if (config.apiToken) {
        await Promise.all([
          loadConnectedData(extra, true),
          checkTrackedJob(),
        ]);
      } else {
        renderQuickCopy(null, extra);
      }
    } else {
      els.autofillBtn.disabled = true;
      els.autofillBtn.title = "Open a job application web page to autofill";
      if (config.apiToken) {
        await loadConnectedData(extra, true);
      } else {
        renderQuickCopy(null, extra);
      }
    }
  } catch (err) {
    setStatus(err?.message || "Failed to initialize extension popup.", "err");
  }
}

els.tabJobBtn.addEventListener("click", () => selectTab("job"));
els.tabCopyBtn.addEventListener("click", () => selectTab("copy"));

for (const tabBtn of [els.tabJobBtn, els.tabCopyBtn]) {
  tabBtn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = tabBtn === els.tabJobBtn ? "copy" : "job";
      selectTab(next);
      (next === "job" ? els.tabJobBtn : els.tabCopyBtn).focus();
    }
  });
}

els.toggleSettings.addEventListener("click", () => {
  const willOpen = els.settingsPanel.classList.contains("hidden");
  setSettingsOpen(willOpen);
});

els.toggleTokenVisibility.addEventListener("click", () => {
  const isPassword = els.apiToken.type === "password";
  els.apiToken.type = isPassword ? "text" : "password";
  els.toggleTokenVisibility.textContent = isPassword ? "Hide" : "Show";
  els.toggleTokenVisibility.setAttribute(
    "aria-label",
    isPassword ? "Hide API token" : "Show API token"
  );
  els.toggleTokenVisibility.setAttribute("aria-pressed", String(isPassword));
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.settingsPanel.classList.contains("hidden")) {
    setSettingsOpen(false);
    els.toggleSettings.focus();
  }
});

els.saveSettings.addEventListener("click", async () => {
  clearStatus();
  const validated = validateAppUrl(els.appUrl.value);
  if (!validated.ok) {
    setStatus(validated.error, "err");
    els.appUrl.focus();
    return;
  }

  const appUrl = validated.url;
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

  els.saveSettings.disabled = true;
  els.saveSettings.textContent = "Connecting…";
  try {
    await chrome.storage.local.set({
      appUrl,
      apiToken,
      copilotEnabled,
      autoAttachResume,
      extraAnswers,
    });
    currentAppUrl = appUrl;
    els.appUrl.value = appUrl;
    els.openDashboardLink.href = `${currentAppUrl}/applications`;

    await sendBg({ type: "JT_CLEAR_CACHE" });
    const { data } = await sendBg({ type: "JT_GET_PROFILE", force: true });
    cachedProfilePayload = data;
    renderProfileHeader(data);
    renderQuickCopy(data, extraAnswers);
    if (extractedJob) renderMatchPreview(extractedJob, data.profile);
    if (isHttpTab) await checkTrackedJob();
    setSettingsOpen(false);
    setStatus(
      `Connected as ${data.profile.fullName || data.profile.email || "your account"}.`,
      "ok"
    );
  } catch (err) {
    setStatus(err.message, "err");
  } finally {
    els.saveSettings.disabled = false;
    els.saveSettings.textContent = "Save & Connect";
  }
});

els.resumeVersionSelect.addEventListener("change", async () => {
  selectedResumeId = els.resumeVersionSelect.value;
  await chrome.storage.local.set({ selectedResumeId });
  if (cachedProfilePayload) {
    updateResumeBadgeForSelection(
      cachedProfilePayload.resumes,
      cachedProfilePayload.resume
    );
  }
});

els.autofillBtn.addEventListener("click", async () => {
  els.autofillBtn.disabled = true;
  setStatus("Filling fields across page & embedded iframes…", "info");
  try {
    const tab = await getActiveTab();
    if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) {
      throw new Error("Open a job application web page first.");
    }
    const { data } = await sendBg({
      type: "JT_AUTOFILL_TAB",
      tabId: tab.id,
      resumeId: getActiveResumeId() || undefined,
    });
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
    els.autofillBtn.disabled = !isHttpTab;
  }
});

async function saveCurrentJob(status) {
  const company = els.company.value.trim();
  const role = els.role.value.trim();
  const location = els.jobLocation.value.trim();
  const workMode = els.jobWorkMode.value;
  const salaryRange = els.jobSalaryRange.value.trim();
  const url = els.jobUrl.value.trim();
  const notes = els.notes.value.trim();
  const resumeId = getActiveResumeId();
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
      location: location || undefined,
      workMode: workMode || undefined,
      salaryRange: salaryRange || undefined,
      resumeId: resumeId || undefined,
    });
    setTrackedState(
      data.id,
      data.status,
      notes,
      { location, workMode, salaryRange },
      false
    );
    setStatus(
      data.alreadyExists
        ? `Already saved in your Job Tracker (${formatStatus(data.status)}).`
        : status === "APPLIED"
          ? "Logged Applied (7-day follow-up scheduled in Radar)."
          : "Saved to Wishlist.",
      "ok"
    );
    const { config } = await sendBg({ type: "JT_GET_CONFIG" });
    await loadConnectedData(config.extraAnswers);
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
    const nextLocation = els.jobLocation.value.trim();
    const nextWorkMode = els.jobWorkMode.value;
    const nextSalaryRange = els.jobSalaryRange.value.trim();
    const { data } = await sendBg({
      type: "JT_UPDATE_JOB",
      id: trackedApplicationId,
      status: nextStatus,
      notes: nextNotes,
      location: nextLocation || null,
      workMode: nextWorkMode || null,
      salaryRange: nextSalaryRange || null,
    });
    setTrackedState(data.id, data.status, data.notes, data, true);
    setStatus(`Updated to ${formatStatus(data.status)}.`, "ok");
    if (cachedProfilePayload) {
      const { config } = await sendBg({ type: "JT_GET_CONFIG" });
      await loadConnectedData(config.extraAnswers);
    }
  } catch (err) {
    setStatus(err.message, "err");
  } finally {
    els.updateTrackedBtn.disabled = false;
  }
});

init();
