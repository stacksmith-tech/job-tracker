const DEFAULT_APP_URL = "https://job-tracker-kappa-orpin.vercel.app";
const FETCH_TIMEOUT_MS = 15_000;

const profileCache = { data: null, fetchedAt: 0, token: "", appUrl: "" };
const resumeCache = new Map();
const MAX_RESUME_CACHE_ENTRIES = 10;

function clearCaches() {
  profileCache.data = null;
  profileCache.fetchedAt = 0;
  resumeCache.clear();
}

if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.appUrl || changes.apiToken || changes.autoAttachResume) {
      clearCaches();
    }
  });
}

function cleanBaseUrl(raw) {
  const candidate = String(raw || DEFAULT_APP_URL).trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
    }
  } catch {
    // Fall back to default
  }
  return DEFAULT_APP_URL;
}

async function getConfig() {
  const data = await chrome.storage.local.get([
    "appUrl",
    "apiToken",
    "copilotEnabled",
    "autoAttachResume",
    "selectedResumeId",
    "extraAnswers",
  ]);
  return {
    appUrl: cleanBaseUrl(data.appUrl || DEFAULT_APP_URL),
    apiToken: (data.apiToken || "").trim(),
    copilotEnabled: data.copilotEnabled !== false,
    autoAttachResume: data.autoAttachResume !== false,
    selectedResumeId:
      typeof data.selectedResumeId === "string"
        ? data.selectedResumeId.trim()
        : "",
    extraAnswers: data.extraAnswers || {},
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("Request timed out. Check your connection or App URL in Settings.");
    }
    throw new Error("Could not reach Job Tracker. Check your connection or App URL in Settings.");
  } finally {
    clearTimeout(timer);
  }
}

async function apiFetchJson(path, options = {}) {
  const { appUrl, apiToken } = await getConfig();
  if (!apiToken) {
    throw new Error("Add your API token in Settings first (Profile → Chrome Extension).");
  }

  const res = await fetchWithTimeout(`${appUrl}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error(payload.error || "Invalid or expired API token. Update it in Settings.");
    }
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
  const chunkSize = 0x4000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function parseResumeFilename(res) {
  const headerName = (res.headers.get("x-resume-filename") || "").trim();
  if (headerName) return headerName;

  const disp = res.headers.get("content-disposition") || "";
  const utf8Match = disp.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // Fall through to standard filename match
    }
  }
  const quotedMatch = disp.match(/filename\s*=\s*"([^"]+)"/i);
  if (quotedMatch) return quotedMatch[1].trim();
  const bareMatch = disp.match(/filename\s*=\s*([^;\s]+)/i);
  if (bareMatch) return bareMatch[1].trim();
  return "resume.pdf";
}

async function fetchResumeFromServer(appUrl, apiToken, resumeId) {
  const endpoint = resumeId
    ? `${appUrl}/api/extension/resume?id=${encodeURIComponent(resumeId)}`
    : `${appUrl}/api/extension/resume`;
  try {
    return await fetchWithTimeout(
      endpoint,
      { headers: { Authorization: `Bearer ${apiToken}` } },
      20_000
    );
  } catch {
    return null;
  }
}

async function getResumeCached(requestedResumeId) {
  const { appUrl, apiToken, autoAttachResume, selectedResumeId } =
    await getConfig();
  if (!apiToken || !autoAttachResume) return null;

  let resumeId =
    requestedResumeId !== undefined
      ? String(requestedResumeId || "").trim()
      : selectedResumeId;

  const makeCacheKey = (id) => `${appUrl}::${apiToken}::${id || "__default__"}`;
  const initialKey = makeCacheKey(resumeId);
  const cached = resumeCache.get(initialKey);
  if (cached && Date.now() - cached.fetchedAt < 300_000) {
    return cached.data;
  }

  let res = await fetchResumeFromServer(appUrl, apiToken, resumeId);
  if (!res) return null;

  // If the stored selectedResumeId was deleted on the server, fall back to default once.
  if (!res.ok && res.status === 404 && resumeId) {
    resumeId = "";
    chrome.storage?.local?.remove?.("selectedResumeId").catch?.(() => {});
    const fallbackCached = resumeCache.get(makeCacheKey(""));
    if (fallbackCached && Date.now() - fallbackCached.fetchedAt < 300_000) {
      return fallbackCached.data;
    }
    res = await fetchResumeFromServer(appUrl, apiToken, "");
    if (!res) return null;
  }

  if (!res.ok) {
    return null;
  }

  const mimeType = (res.headers.get("content-type") || "application/pdf").split(";")[0].trim();
  if (mimeType.toLowerCase().includes("text/html")) {
    return null;
  }

  const buffer = await res.arrayBuffer();
  if (!buffer || buffer.byteLength === 0) {
    return null;
  }

  const fileName = parseResumeFilename(res);
  const payload = {
    resumeId: resumeId || null,
    base64: arrayBufferToBase64(buffer),
    fileName,
    mimeType,
  };
  if (resumeCache.size >= MAX_RESUME_CACHE_ENTRIES) {
    resumeCache.clear();
  }
  resumeCache.set(makeCacheKey(resumeId), {
    data: payload,
    fetchedAt: Date.now(),
  });
  return payload;
}

// Completely self-contained function injected into all frames of the active tab.
// IMPORTANT: Do not reference outer-scope variables or helpers inside this function.
function injectedAutofillFrame(profile, extraAnswers, resumePayload) {
  const prof = profile || {};
  const extra = extraAnswers || {};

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

  function queryAllDeep(selector, root = document) {
    const results = [];
    const seenRoots = new Set();
    const stack = [root];
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current || seenRoots.has(current)) continue;
      seenRoots.add(current);
      try {
        results.push(...current.querySelectorAll(selector));
      } catch {
        // Ignore unsupported selectors in detached roots
      }
      let allNodes = [];
      try {
        allNodes = current.querySelectorAll("*");
      } catch {
        allNodes = [];
      }
      for (const node of allNodes) {
        if (node.shadowRoot && !seenRoots.has(node.shadowRoot)) {
          stack.push(node.shadowRoot);
        }
      }
    }
    return results;
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    try {
      const style = window.getComputedStyle(el);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        parseFloat(style.opacity || "1") === 0
      ) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    } catch {
      return el.offsetParent !== null;
    }
  }

  function findHighlightTarget(el) {
    let curr = el;
    for (let depth = 0; depth < 4 && curr; depth += 1) {
      if (isVisible(curr)) return curr;
      curr = curr.parentElement;
    }
    return el;
  }

  function highlightEl(el) {
    const target = findHighlightTarget(el);
    if (!target || !target.style) return;
    try {
      const prev = target.style.boxShadow;
      target.style.boxShadow = "0 0 0 2px #10b981";
      setTimeout(() => {
        try {
          target.style.boxShadow = prev;
        } catch {
          // Ignore detached element
        }
      }, 1600);
    } catch {
      // Ignore styling errors
    }
  }

  function setNativeValue(el, value) {
    const strVal = String(value);
    const isSelect = el.tagName === "SELECT";
    const proto =
      el.tagName === "TEXTAREA"
        ? window.HTMLTextAreaElement.prototype
        : isSelect
          ? window.HTMLSelectElement.prototype
          : window.HTMLInputElement.prototype;

    try {
      if (typeof el.focus === "function") {
        el.focus({ preventScroll: true });
      }
    } catch {
      // Ignore focus errors in cross-origin/hidden states
    }

    const prevVal = el.value;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) {
      setter.call(el, strVal);
    } else {
      el.value = strVal;
    }

    // Help React 16-19 controlled inputs notice programmatic changes
    try {
      const tracker = el._valueTracker;
      if (tracker && typeof tracker.setValue === "function") {
        tracker.setValue(prevVal === strVal ? "" : prevVal);
      }
    } catch {
      // Ignore non-React inputs
    }

    if (!isSelect && typeof window.InputEvent === "function") {
      try {
        el.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            composed: true,
            inputType: "insertText",
            data: strVal,
          })
        );
      } catch {
        el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      }
    } else {
      el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    }
    el.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true, composed: true }));
    highlightEl(el);
  }

  function getTextByIds(root, idList) {
    if (!idList) return "";
    return idList
      .split(/\s+/)
      .filter(Boolean)
      .map((refId) => {
        try {
          const inRoot =
            root && typeof root.getElementById === "function"
              ? root.getElementById(refId)
              : root?.querySelector?.(`#${CSS.escape(refId)}`);
          const found = inRoot || document.getElementById(refId);
          return found?.textContent || "";
        } catch {
          return "";
        }
      })
      .join(" ");
  }

  function getDirectLabelText(el) {
    const root = el.getRootNode ? el.getRootNode() : document;
    const parts = [];
    try {
      if (el.labels && el.labels.length > 0) {
        for (const lbl of el.labels) {
          if (lbl?.textContent) parts.push(lbl.textContent);
        }
      }
    } catch {
      // Ignore
    }
    if (parts.length === 0 && el.id) {
      try {
        const sel = `label[for="${CSS.escape(el.id)}"]`;
        const lbl =
          (root && typeof root.querySelector === "function" ? root.querySelector(sel) : null) ||
          document.querySelector(sel);
        if (lbl?.textContent) parts.push(lbl.textContent);
      } catch {
        // Ignore
      }
    }
    const wrapping = el.closest?.("label");
    if (wrapping?.textContent) parts.push(wrapping.textContent);
    return parts.join(" ");
  }

  function getContainerLabelText(el) {
    const wrapper = el.closest?.(
      '[data-automation-id*="formField"], .application-question, [class*="fieldEntry"], [class*="form-field"], [class*="FormField"]'
    );
    if (!wrapper) return "";
    const controls = wrapper.querySelectorAll("input:not([type='hidden']), textarea, select");
    if (controls.length > 1) return "";
    const lbl = wrapper.querySelector("label, legend, [class*='label']");
    return lbl?.textContent?.slice(0, 160) || "";
  }

  function fieldSignal(el) {
    const root = el.getRootNode ? el.getRootNode() : document;
    const labelText = getDirectLabelText(el);
    const labelledByText = getTextByIds(root, el.getAttribute("aria-labelledby"));
    const fieldsetLegend = el.closest?.("fieldset")?.querySelector("legend")?.textContent || "";
    const containerLabel = labelText || labelledByText ? "" : getContainerLabelText(el);

    return [
      el.name,
      el.id,
      el.placeholder,
      el.getAttribute("aria-label"),
      el.getAttribute("autocomplete"),
      el.getAttribute("data-automation-id"),
      el.getAttribute("data-testid"),
      labelText,
      labelledByText,
      fieldsetLegend,
      containerLabel,
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function inferCountryCandidates() {
    const stateUpper = String(prof.state || "").trim().toUpperCase();
    const loc = `${prof.location || ""} ${prof.state || ""}`.toLowerCase();
    if (
      US_STATES[stateUpper] ||
      Object.values(US_STATES).some((name) => loc.includes(name.toLowerCase())) ||
      /\b(united states|usa|u\.s\.a\.|u\.s\.)\b/.test(loc)
    ) {
      return ["United States", "United States of America", "USA", "US"];
    }
    if (/\b(united kingdom|uk|england|scotland|wales|london)\b/.test(loc)) {
      return ["United Kingdom", "Great Britain", "UK", "GB"];
    }
    if (/\b(canada|ontario|quebec|british columbia|alberta|toronto|vancouver|montreal)\b/.test(loc)) {
      return ["Canada", "CA"];
    }
    if (/\b(australia|sydney|melbourne)\b/.test(loc)) {
      return ["Australia", "AU"];
    }
    if (/\b(germany|berlin|munich)\b/.test(loc)) {
      return ["Germany", "DE"];
    }
    if (/\b(india|bangalore|bengaluru|mumbai|hyderabad|delhi)\b/.test(loc)) {
      return ["India", "IN"];
    }
    return [];
  }

  function sanitizeForInputType(inputEl, rawVal) {
    const str = String(rawVal || "").trim();
    if (!str) return "";
    const type = (inputEl.type || "text").toLowerCase();
    if (type === "number") {
      const numMatch = str.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
      return numMatch ? numMatch[0] : "";
    }
    return str;
  }

  const portfolioOrGithub = extra.portfolioUrl || prof.githubUrl || "";

  function isFullNameField(el, signal) {
    if (/first.?name|given.?name|\bfname\b|last.?name|family.?name|surname|\blname\b/.test(signal)) {
      return false;
    }
    if (/full.?name|your.?name|legal.?name|candidate.?name|applicant.?name/.test(signal)) {
      return true;
    }
    const autoTokens = String(el.getAttribute("autocomplete") || "")
      .trim()
      .toLowerCase()
      .split(/\s+/);
    if (autoTokens.includes("name")) return true;
    const rawName = String(el.name || "").trim().toLowerCase();
    const rawId = String(el.id || "").trim().toLowerCase();
    if (
      rawName === "name" ||
      rawId === "name" ||
      /\[name\]$|\.name$/.test(rawName)
    ) {
      return true;
    }
    const directLabel = getDirectLabelText(el).replace(/\s+/g, " ").trim().toLowerCase();
    if (/^(?:full\s+|your\s+|legal\s+)?name(?:\s*[*✱]|\s*\(required\))?$/i.test(directLabel)) {
      return true;
    }
    return false;
  }

  const textRules = [
    { match: /first.?name|given.?name|\bfname\b/, value: prof.firstName, allowTextarea: false },
    { match: /last.?name|family.?name|surname|\blname\b/, value: prof.lastName, allowTextarea: false },
    {
      matchFn: isFullNameField,
      value: prof.fullName,
      allowTextarea: false,
    },
    { match: /e-?mail/, value: prof.email, allowTextarea: false },
    { match: /phone|mobile|\btel\b|telephone/, value: prof.phone, allowTextarea: false },
    { match: /linkedin/, value: prof.linkedinUrl, allowTextarea: false },
    { match: /github/, value: prof.githubUrl, allowTextarea: false },
    { match: /portfolio|website|personal.?url|\bblog\b/, value: portfolioOrGithub, allowTextarea: false },
    { match: /\bcity\b/, value: prof.city || prof.location, allowTextarea: false },
    { match: /\bstate\b|province|region/, value: prof.state, allowTextarea: false },
    { match: /\blocation\b|\baddress\b/, value: prof.location, allowTextarea: false },
    { match: /headline|current.?title|job.?title/, value: prof.headline, allowTextarea: false },
    { match: /years?.?(of)?.?exp|experience.?years/, value: extra.yearsExperience, allowTextarea: false },
    { match: /salary|compensation|desired.?pay|expected.?pay/, value: extra.desiredSalary, allowTextarea: false },
    { match: /summary|about.?you|cover.?note|additional.?info/, value: prof.summary, allowTextarea: true, textareaOnly: true },
  ];

  const SKIP_INPUT_TYPES = new Set([
    "hidden",
    "submit",
    "button",
    "reset",
    "image",
    "checkbox",
    "radio",
    "file",
    "password",
    "date",
    "datetime-local",
    "time",
    "month",
    "week",
    "color",
    "range",
    "search",
  ]);

  const SKIP_SIGNAL_RE =
    /\bsearch\b|company.?name|employer|referral|middle.?name|school|university|college|institution|degree|\bmajor\b|supervisor|manager|reference|emergency|username|user.?id|\blogin\b|password|phone.?ext|extension\b|\bext\b|country.?code|phone.?type|relocat|address.?line.?2|\bapt\b|\bsuite\b|postal|zip.?code|pronoun|gender|race|ethnicity|veteran|disability/;

  let filledFields = 0;
  let attachedResume = false;

  // 1. Text inputs & textareas (including open Shadow DOM)
  const inputs = queryAllDeep("input, textarea").filter((el) => {
    if (el.disabled || el.readOnly) return false;
    if (el.tagName === "INPUT") {
      const type = (el.type || "text").toLowerCase();
      if (SKIP_INPUT_TYPES.has(type)) return false;
    }
    return isVisible(el);
  });

  for (const input of inputs) {
    if (input.value && input.value.trim().length > 0) continue;
    const signal = fieldSignal(input);
    if (!signal) continue;
    if (SKIP_SIGNAL_RE.test(signal)) continue;

    const isTextarea = input.tagName === "TEXTAREA";
    for (const rule of textRules) {
      if (!rule.value) continue;
      if (isTextarea && !rule.allowTextarea) continue;
      if (!isTextarea && rule.textareaOnly && !/\bsummary\b|\bbio\b/.test(signal)) continue;
      const matched = rule.matchFn
        ? rule.matchFn(input, signal)
        : rule.match.test(signal);
      if (matched) {
        const cleaned = sanitizeForInputType(input, rule.value);
        if (!cleaned) break;
        setNativeValue(input, cleaned);
        if (input.value && input.value.trim().length > 0) {
          filledFields += 1;
        }
        break;
      }
    }
  }

  // 2. <select> dropdowns (State, Country, Work Authorization, Sponsorship)
  const selects = queryAllDeep("select").filter((el) => !el.disabled && isVisible(el));

  function isPlaceholderSelection(selectEl) {
    const selected = selectEl.options?.[selectEl.selectedIndex];
    if (!selected) return true;
    const val = (selected.value || "").trim();
    const text = (selected.text || "").trim().toLowerCase();
    if (!val) return true;
    return /^(select|choose|please\s+select|--+|n\/a$)/i.test(text);
  }

  function escapeRe(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function pickSelectOption(selectEl, candidates) {
    const cleanCandidates = candidates
      .filter(Boolean)
      .map((c) => String(c).trim().toLowerCase())
      .filter(Boolean);
    if (cleanCandidates.length === 0) return false;

    const opts = Array.from(selectEl.options || []).filter(
      (opt) => !opt.disabled && (opt.value || opt.text)
    );

    // Pass 1: exact value or label match
    for (const opt of opts) {
      const optVal = opt.value.trim().toLowerCase();
      const optText = opt.text.trim().toLowerCase();
      if (cleanCandidates.some((cand) => optVal === cand || optText === cand)) {
        setNativeValue(selectEl, opt.value);
        return true;
      }
    }

    // Pass 2: word-start or whole-word match (avoids "Kansas" matching "Arkansas")
    for (const opt of opts) {
      const optText = opt.text.trim().toLowerCase();
      if (
        cleanCandidates.some((cand) => {
          if (cand.length < 2) return false;
          const startRe = new RegExp(`^${escapeRe(cand)}(?:\\b|[,\\s–—-])`, "i");
          if (startRe.test(optText)) return true;
          if (cand.length >= 4) {
            const wordRe = new RegExp(`\\b${escapeRe(cand)}\\b`, "i");
            return wordRe.test(optText);
          }
          return false;
        })
      ) {
        setNativeValue(selectEl, opt.value);
        return true;
      }
    }

    return false;
  }

  const countryCandidates = inferCountryCandidates();

  for (const sel of selects) {
    if (!isPlaceholderSelection(sel)) continue;
    const signal = fieldSignal(sel);
    if (!signal) continue;
    if (/\bstate\b|province/.test(signal) && prof.state) {
      const code = prof.state.trim().toUpperCase();
      const full = US_STATES[code] || prof.state;
      if (pickSelectOption(sel, [code, full])) filledFields += 1;
    } else if (/country/.test(signal) && !/phone|dial|code/.test(signal) && countryCandidates.length > 0) {
      if (pickSelectOption(sel, countryCandidates)) {
        filledFields += 1;
      }
    } else if (/authoriz|legally.?work|eligible.?to.?work/.test(signal) && extra.workAuth) {
      if (pickSelectOption(sel, [extra.workAuth])) filledFields += 1;
    } else if (/sponsor|visa/.test(signal) && extra.sponsorship) {
      if (pickSelectOption(sel, [extra.sponsorship])) filledFields += 1;
    }
  }

  // 3. Radio buttons & ARIA radiogroups for Work Authorization & Visa Sponsorship
  function resolveRadioGroupQuestion(el) {
    const root = el.getRootNode ? el.getRootNode() : document;
    const parts = [fieldSignal(el)];
    const groupEl = el.closest?.(
      '[role="radiogroup"], fieldset, .application-question, [data-automation-id*="formField"], [class*="fieldEntry"]'
    );
    if (groupEl) {
      parts.push(groupEl.getAttribute("aria-label") || "");
      parts.push(getTextByIds(root, groupEl.getAttribute("aria-labelledby")));
      const heading = groupEl.querySelector("legend, label, h3, h4, p, [class*='label']");
      if (heading?.textContent) parts.push(heading.textContent.slice(0, 200));
    }
    return parts.filter(Boolean).join(" ").toLowerCase();
  }

  function matchAnswerText(optionText, desired) {
    const cleanOpt = String(optionText || "").trim().toLowerCase();
    const cleanDesired = String(desired || "").trim().toLowerCase();
    if (!cleanOpt || !cleanDesired) return false;
    return (
      cleanOpt === cleanDesired ||
      new RegExp(`^${escapeRe(cleanDesired)}(?:\\b|[,\\s–—-])`, "i").test(cleanOpt)
    );
  }

  function findAssociatedLabel(el) {
    if (el.labels && el.labels.length > 0) return el.labels[0];
    const wrapping = el.closest?.("label");
    if (wrapping) return wrapping;
    if (el.id) {
      try {
        const sel = `label[for="${CSS.escape(el.id)}"]`;
        const root = el.getRootNode ? el.getRootNode() : document;
        return (
          (root && typeof root.querySelector === "function" ? root.querySelector(sel) : null) ||
          document.querySelector(sel)
        );
      } catch {
        return null;
      }
    }
    return null;
  }

  if (extra.workAuth || extra.sponsorship) {
    // 3a. Native <input type="radio"> (including visually hidden radios paired with visible labels)
    const radios = queryAllDeep('input[type="radio"]').filter((el) => {
      if (el.disabled) return false;
      if (isVisible(el)) return true;
      const lbl = findAssociatedLabel(el);
      return Boolean(lbl && isVisible(lbl));
    });

    const groups = new Map();
    for (const r of radios) {
      const key =
        r.name ||
        r.closest?.('[role="radiogroup"], fieldset, .application-question') ||
        fieldSignal(r);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }

    for (const groupRadios of groups.values()) {
      if (groupRadios.some((r) => r.checked)) continue;
      const groupContext = resolveRadioGroupQuestion(groupRadios[0]);
      let desired = "";
      if (/authoriz|legally.?work|eligible.?to.?work/.test(groupContext) && extra.workAuth) {
        desired = extra.workAuth;
      } else if (/sponsor|visa/.test(groupContext) && extra.sponsorship) {
        desired = extra.sponsorship;
      }
      if (!desired) continue;

      const matchRadio = groupRadios.find((r) => {
        const rText = getDirectLabelText(r) || r.value || "";
        return matchAnswerText(rText, desired);
      });
      if (matchRadio) {
        const clickTarget = isVisible(matchRadio)
          ? matchRadio
          : findAssociatedLabel(matchRadio) || matchRadio;
        clickTarget.click();
        matchRadio.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
        highlightEl(clickTarget);
        filledFields += 1;
      }
    }

    // 3b. Custom ARIA [role="radiogroup"] with [role="radio"] (Ashby, Workday, React-Aria)
    const ariaGroups = queryAllDeep('[role="radiogroup"]').filter((g) => isVisible(g));
    for (const group of ariaGroups) {
      if (group.querySelector('input[type="radio"]')) continue; // Handled above
      const ariaRadios = Array.from(group.querySelectorAll('[role="radio"]')).filter(
        (r) => r.getAttribute("aria-disabled") !== "true" && isVisible(r)
      );
      if (ariaRadios.length === 0) continue;
      if (ariaRadios.some((r) => r.getAttribute("aria-checked") === "true")) continue;

      const groupContext = resolveRadioGroupQuestion(ariaRadios[0]);
      let desired = "";
      if (/authoriz|legally.?work|eligible.?to.?work/.test(groupContext) && extra.workAuth) {
        desired = extra.workAuth;
      } else if (/sponsor|visa/.test(groupContext) && extra.sponsorship) {
        desired = extra.sponsorship;
      }
      if (!desired) continue;

      const matchBtn = ariaRadios.find((r) =>
        matchAnswerText(r.textContent || r.getAttribute("aria-label") || "", desired)
      );
      if (matchBtn) {
        matchBtn.click();
        highlightEl(matchBtn);
        filledFields += 1;
      }
    }
  }

  // 4. Resume file input auto-attach via DataTransfer (supports hidden & Shadow DOM file inputs)
  if (resumePayload && resumePayload.base64) {
    const fileInputs = queryAllDeep('input[type="file"]').filter(
      (el) => !el.disabled && el.isConnected && !(el.files && el.files.length > 0)
    );

    const fileName = resumePayload.fileName || "resume.pdf";
    const mimeType = resumePayload.mimeType || "application/pdf";
    const ext = fileName.includes(".") ? `.${fileName.split(".").pop().toLowerCase()}` : ".pdf";

    function acceptsResume(el) {
      const accept = (el.accept || "").trim().toLowerCase();
      if (!accept) return true;
      const tokens = accept.split(",").map((t) => t.trim()).filter(Boolean);
      return tokens.some(
        (t) =>
          t === "*/*" ||
          t === ext ||
          t === mimeType.toLowerCase() ||
          (t.endsWith("/*") && mimeType.toLowerCase().startsWith(t.slice(0, -1)))
      );
    }

    const candidates = fileInputs.filter((el) => {
      const accept = (el.accept || "").toLowerCase();
      if (/^(?:image|video|audio)\//.test(accept)) return false;
      const sig = `${fieldSignal(el)} ${accept}`;
      if (/cover.?letter|transcript|photo|avatar|image|portfolio|writing.?sample|video|certificate|license|id.?card/.test(sig)) {
        return false;
      }
      return /resume|\bcv\b|pdf|doc|application/.test(sig) || fileInputs.length === 1;
    });

    const resumeInput = candidates.find(acceptsResume) || candidates[0];

    if (resumeInput) {
      try {
        const binary = atob(resumePayload.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        const file = new File([bytes], fileName, {
          type: mimeType,
          lastModified: Date.now(),
        });
        const dt = new DataTransfer();
        dt.items.add(file);
        resumeInput.files = dt.files;
        resumeInput.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
        resumeInput.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
        if (resumeInput.files && resumeInput.files.length > 0) {
          highlightEl(resumeInput.parentElement || resumeInput);
          attachedResume = true;
        }
      } catch {
        // Ignore sites blocking synthetic DataTransfer
      }
    }
  }

  return { filledFields, attachedResume };
}

async function autofillTab(tabId, requestedResumeId) {
  const cfg = await getConfig();
  const [profileData, resumePayload] = await Promise.all([
    getProfileCached(),
    getResumeCached(requestedResumeId),
  ]);

  let results;
  try {
    results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: injectedAutofillFrame,
      args: [profileData?.profile || {}, cfg.extraAnswers, resumePayload],
    });
  } catch (err) {
    const msg = String(err?.message || "");
    if (/cannot access|restricted|extensions gallery|chrome:\/\//i.test(msg)) {
      throw new Error("Cannot autofill this browser page. Open a job application page first.");
    }
    throw err;
  }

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
          clearCaches();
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
          const body = {
            company: msg.company,
            role: msg.role,
            url: msg.url,
            status: msg.status,
            notes: msg.notes,
            updateIfExists: Boolean(msg.updateIfExists),
          };
          if (msg.location) body.location = msg.location;
          if (msg.workMode) body.workMode = msg.workMode;
          if (msg.salaryRange) body.salaryRange = msg.salaryRange;
          if (msg.resumeId !== undefined) body.resumeId = msg.resumeId;
          const data = await apiFetchJson("/api/extension/applications", {
            method: "POST",
            body: JSON.stringify(body),
          });
          profileCache.data = null;
          sendResponse({ ok: true, data });
          return;
        }
        case "JT_UPDATE_JOB": {
          const body = {
            id: msg.id,
            status: msg.status,
            notes: msg.notes,
          };
          if (msg.location !== undefined) body.location = msg.location;
          if (msg.workMode !== undefined) body.workMode = msg.workMode;
          if (msg.salaryRange !== undefined) body.salaryRange = msg.salaryRange;
          if (msg.resumeId !== undefined) body.resumeId = msg.resumeId;
          const data = await apiFetchJson("/api/extension/applications", {
            method: "PATCH",
            body: JSON.stringify(body),
          });
          profileCache.data = null;
          sendResponse({ ok: true, data });
          return;
        }
        case "JT_AUTOFILL_TAB": {
          const targetTabId = msg.tabId || sender.tab?.id;
          if (!targetTabId) throw new Error("No active tab found.");
          const summary = await autofillTab(targetTabId, msg.resumeId);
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
