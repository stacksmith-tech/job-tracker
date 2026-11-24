const DEFAULT_APP_URL = "https://job-tracker-kappa-orpin.vercel.app";

const profileCache = { data: null, fetchedAt: 0, token: "", appUrl: "" };
const resumeCache = { data: null, fetchedAt: 0, token: "", appUrl: "" };

function cleanBaseUrl(raw) {
  return (raw || DEFAULT_APP_URL).trim().replace(/\/+$/, "");
}

async function getConfig() {
  const data = await chrome.storage.local.get([
    "appUrl",
    "apiToken",
    "copilotEnabled",
    "autoAttachResume",
    "extraAnswers",
  ]);
  return {
    appUrl: cleanBaseUrl(data.appUrl || DEFAULT_APP_URL),
    apiToken: (data.apiToken || "").trim(),
    copilotEnabled: data.copilotEnabled !== false,
    autoAttachResume: data.autoAttachResume !== false,
    extraAnswers: data.extraAnswers || {},
  };
}

async function apiFetchJson(path, options = {}) {
  const { appUrl, apiToken } = await getConfig();
  if (!apiToken) {
    throw new Error("Add your API token in Settings first (Profile → Chrome Extension).");
  }

  const res = await fetch(`${appUrl}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.error || `Request failed (${res.status})`);
  }
  return payload;
}

async function getProfileCached(forceRefresh = false) {
  const { appUrl, apiToken } = await getConfig();
  if (!apiToken) {
    throw new Error("Add your API token in Settings first (Profile → Chrome Extension).");
  }
  const fresh =
    !forceRefresh &&
    profileCache.data &&
    profileCache.token === apiToken &&
    profileCache.appUrl === appUrl &&
    Date.now() - profileCache.fetchedAt < 45_000;
  if (fresh) return profileCache.data;

  const data = await apiFetchJson("/api/extension/profile");
  profileCache.data = data;
  profileCache.fetchedAt = Date.now();
  profileCache.token = apiToken;
  profileCache.appUrl = appUrl;
  return data;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function getResumeCached() {
  const { appUrl, apiToken, autoAttachResume } = await getConfig();
  if (!apiToken || !autoAttachResume) return null;

  const fresh =
    resumeCache.data &&
    resumeCache.token === apiToken &&
    resumeCache.appUrl === appUrl &&
    Date.now() - resumeCache.fetchedAt < 300_000;
  if (fresh) return resumeCache.data;

  const res = await fetch(`${appUrl}/api/extension/resume`, {
    headers: { Authorization: `Bearer ${apiToken}` },
  });
  if (!res.ok) {
    return null;
  }

  const buffer = await res.arrayBuffer();
  const mimeType = res.headers.get("content-type") || "application/pdf";
  const headerName = res.headers.get("x-resume-filename");
  const disp = res.headers.get("content-disposition") || "";
  const dispMatch = disp.match(/filename="([^"]+)"/i);
  const fileName = headerName || (dispMatch ? dispMatch[1] : "resume.pdf");

  const payload = {
    base64: arrayBufferToBase64(buffer),
    fileName,
    mimeType,
  };
  resumeCache.data = payload;
  resumeCache.fetchedAt = Date.now();
  resumeCache.token = apiToken;
  resumeCache.appUrl = appUrl;
  return payload;
}

// Completely self-contained function injected into all frames of the active tab.
function injectedAutofillFrame(profile, extraAnswers, resumePayload) {
  const US_STATES = {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
    CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia",
    HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
    KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
    MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri",
    MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
    NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio",
    OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
    SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
    VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
    DC: "District of Columbia",
  };

  function highlightEl(el) {
    try {
      const prev = el.style.boxShadow;
      el.style.boxShadow = "0 0 0 2px #10b981";
      setTimeout(() => {
        el.style.boxShadow = prev;
      }, 1600);
    } catch {
      // Ignore styling errors
    }
  }

  function setNativeValue(el, value) {
    const proto =
      el.tagName === "TEXTAREA"
        ? window.HTMLTextAreaElement.prototype
        : el.tagName === "SELECT"
          ? window.HTMLSelectElement.prototype
          : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) {
      setter.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    highlightEl(el);
  }

  function fieldSignal(el) {
    const id = el.id || "";
    const labelText = id
      ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent || ""
      : "";
    const wrappingLabel = el.closest("label")?.textContent || "";
    const ariaLab = el.getAttribute("aria-labelledby");
    const labelledByText = ariaLab
      ? ariaLab
          .split(/\s+/)
          .map((refId) => document.getElementById(refId)?.textContent || "")
          .join(" ")
      : "";
    const fieldsetLegend = el.closest("fieldset")?.querySelector("legend")?.textContent || "";
    return [
      el.name,
      el.id,
      el.placeholder,
      el.getAttribute("aria-label"),
      el.getAttribute("autocomplete"),
      el.getAttribute("data-automation-id"),
      labelText,
      wrappingLabel,
      labelledByText,
      fieldsetLegend,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  }

  const extra = extraAnswers || {};
  const portfolioOrGithub = extra.portfolioUrl || profile.githubUrl || "";

  const textRules = [
    { match: /first.?name|given.?name|\bfname\b/, value: profile.firstName },
    { match: /last.?name|family.?name|surname|\blname\b/, value: profile.lastName },
    { match: /full.?name|your.?name|^name$|\bname\b/, value: profile.fullName },
    { match: /e-?mail/, value: profile.email },
    { match: /phone|mobile|tel/, value: profile.phone },
    { match: /linkedin/, value: profile.linkedinUrl },
    { match: /github/, value: profile.githubUrl },
    { match: /portfolio|website|personal.?url|blog/, value: portfolioOrGithub },
    { match: /\bcity\b/, value: profile.city || profile.location },
    { match: /\bstate\b|province|region/, value: profile.state },
    { match: /location|address/, value: profile.location },
    { match: /headline|current.?title|job.?title/, value: profile.headline },
    { match: /years?.?(of)?.?exp|experience.?years/, value: extra.yearsExperience },
    { match: /salary|compensation|desired.?pay/, value: extra.desiredSalary },
    { match: /summary|about.?you|cover.?note|additional.?info/, value: profile.summary },
  ];

  let filledFields = 0;
  let attachedResume = false;

  // 1. Text inputs & textareas
  const inputs = Array.from(document.querySelectorAll("input, textarea")).filter((el) => {
    if (el.disabled || el.readOnly) return false;
    const type = (el.type || "text").toLowerCase();
    if (["hidden", "submit", "button", "checkbox", "radio", "file", "password"].includes(type)) {
      return false;
    }
    return el.offsetParent !== null;
  });

  for (const input of inputs) {
    if (input.value && input.value.trim().length > 0) continue;
    const signal = fieldSignal(input);
    if (!signal) continue;

    // Avoid accidentally filling company name or search bars
    if (/\bsearch\b|company.?name|employer|referral/.test(signal)) continue;

    for (const rule of textRules) {
      if (!rule.value) continue;
      if (rule.match.test(signal)) {
        setNativeValue(input, rule.value);
        filledFields += 1;
        break;
      }
    }
  }

  // 2. <select> dropdowns (State, Country, Work Authorization, Sponsorship)
  const selects = Array.from(document.querySelectorAll("select")).filter(
    (el) => !el.disabled && el.offsetParent !== null
  );

  function pickSelectOption(selectEl, candidates) {
    const cleanCandidates = candidates.filter(Boolean).map((c) => c.toLowerCase());
    if (cleanCandidates.length === 0) return false;
    for (const opt of Array.from(selectEl.options)) {
      if (!opt.value && !opt.text) continue;
      const optVal = opt.value.trim().toLowerCase();
      const optText = opt.text.trim().toLowerCase();
      if (
        cleanCandidates.some(
          (cand) =>
            optVal === cand ||
            optText === cand ||
            (cand.length >= 3 && optText.includes(cand))
        )
      ) {
        setNativeValue(selectEl, opt.value);
        return true;
      }
    }
    return false;
  }

  for (const sel of selects) {
    const signal = fieldSignal(sel);
    if (!signal) continue;
    if (/\bstate\b|province/.test(signal) && profile.state) {
      const code = profile.state.trim().toUpperCase();
      const full = US_STATES[code] || profile.state;
      if (pickSelectOption(sel, [code, full])) filledFields += 1;
    } else if (/country/.test(signal)) {
      if (pickSelectOption(sel, ["United States", "United States of America", "USA", "US"])) {
        filledFields += 1;
      }
    } else if (/authoriz|legally.?work|eligible.?to.?work/.test(signal) && extra.workAuth) {
      if (pickSelectOption(sel, [extra.workAuth])) filledFields += 1;
    } else if (/sponsor|visa/.test(signal) && extra.sponsorship) {
      if (pickSelectOption(sel, [extra.sponsorship])) filledFields += 1;
    }
  }

  // 3. Radio buttons for Work Authorization & Visa Sponsorship
  if (extra.workAuth || extra.sponsorship) {
    const radios = Array.from(document.querySelectorAll('input[type="radio"]')).filter(
      (el) => !el.disabled && el.offsetParent !== null
    );
    const groups = new Map();
    for (const r of radios) {
      const key = r.name || fieldSignal(r);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }

    for (const groupRadios of groups.values()) {
      if (groupRadios.some((r) => r.checked)) continue;
      const groupContext = fieldSignal(groupRadios[0]);
      let desired = "";
      if (/authoriz|legally.?work|eligible.?to.?work/.test(groupContext) && extra.workAuth) {
        desired = extra.workAuth.toLowerCase();
      } else if (/sponsor|visa/.test(groupContext) && extra.sponsorship) {
        desired = extra.sponsorship.toLowerCase();
      }
      if (!desired) continue;

      const matchRadio = groupRadios.find((r) => {
        const rText = (
          (r.id && document.querySelector(`label[for="${CSS.escape(r.id)}"]`)?.textContent) ||
          r.closest("label")?.textContent ||
          r.value ||
          ""
        )
          .trim()
          .toLowerCase();
        return rText === desired || rText.startsWith(desired);
      });
      if (matchRadio) {
        matchRadio.click();
        matchRadio.dispatchEvent(new Event("change", { bubbles: true }));
        filledFields += 1;
      }
    }
  }

  // 4. Resume file input auto-attach via DataTransfer
  if (resumePayload && resumePayload.base64) {
    const fileInputs = Array.from(document.querySelectorAll('input[type="file"]')).filter(
      (el) => !el.disabled
    );
    const resumeInput = fileInputs.find((el) => {
      if (el.files && el.files.length > 0) return false;
      const sig = `${fieldSignal(el)} ${(el.accept || "").toLowerCase()}`;
      if (/cover.?letter|transcript|photo|avatar|image/.test(sig)) return false;
      return /resume|cv|pdf|doc|application/.test(sig) || fileInputs.length === 1;
    });

    if (resumeInput) {
      try {
        const binary = atob(resumePayload.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        const file = new File([bytes], resumePayload.fileName || "resume.pdf", {
          type: resumePayload.mimeType || "application/pdf",
        });
        const dt = new DataTransfer();
        dt.items.add(file);
        resumeInput.files = dt.files;
        resumeInput.dispatchEvent(new Event("input", { bubbles: true }));
        resumeInput.dispatchEvent(new Event("change", { bubbles: true }));
        highlightEl(resumeInput.parentElement || resumeInput);
        attachedResume = true;
      } catch {
        // Ignore sites blocking synthetic DataTransfer
      }
    }
  }

  return { filledFields, attachedResume };
}

async function autofillTab(tabId) {
  const cfg = await getConfig();
  const [profileData, resumePayload] = await Promise.all([
    getProfileCached(),
    getResumeCached(),
  ]);

  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: injectedAutofillFrame,
    args: [profileData.profile, cfg.extraAnswers, resumePayload],
  });

  let filledFields = 0;
  let attachedResume = false;
  for (const frame of results || []) {
    if (frame?.result) {
      filledFields += frame.result.filledFields || 0;
      if (frame.result.attachedResume) attachedResume = true;
    }
  }
  return {
    filledFields,
    attachedResume,
    resumeFileName: resumePayload?.fileName || null,
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      switch (msg?.type) {
        case "JT_CLEAR_CACHE": {
          profileCache.data = null;
          resumeCache.data = null;
          sendResponse({ ok: true });
          return;
        }
        case "JT_GET_CONFIG": {
          const cfg = await getConfig();
          sendResponse({ ok: true, config: cfg });
          return;
        }
        case "JT_GET_PROFILE": {
          const data = await getProfileCached(Boolean(msg.force));
          sendResponse({ ok: true, data });
          return;
        }
        case "JT_CHECK_JOB": {
          const qs = new URLSearchParams();
          if (msg.url) qs.set("url", msg.url);
          if (msg.company) qs.set("company", msg.company);
          if (msg.role) qs.set("role", msg.role);
          const data = await apiFetchJson(`/api/extension/applications?${qs.toString()}`);
          sendResponse({ ok: true, data });
          return;
        }
        case "JT_SAVE_JOB": {
          const data = await apiFetchJson("/api/extension/applications", {
            method: "POST",
            body: JSON.stringify({
              company: msg.company,
              role: msg.role,
              url: msg.url,
              status: msg.status,
              notes: msg.notes,
              updateIfExists: Boolean(msg.updateIfExists),
            }),
          });
          profileCache.data = null;
          sendResponse({ ok: true, data });
          return;
        }
        case "JT_UPDATE_JOB": {
          const data = await apiFetchJson("/api/extension/applications", {
            method: "PATCH",
            body: JSON.stringify({
              id: msg.id,
              status: msg.status,
              notes: msg.notes,
            }),
          });
          profileCache.data = null;
          sendResponse({ ok: true, data });
          return;
        }
        case "JT_AUTOFILL_TAB": {
          const targetTabId = msg.tabId || sender.tab?.id;
          if (!targetTabId) throw new Error("No active tab found.");
          const summary = await autofillTab(targetTabId);
          sendResponse({ ok: true, data: summary });
          return;
        }
        default:
          sendResponse({ ok: false, error: "Unknown message type." });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || "Unexpected extension error." });
    }
  })();
  return true;
});
