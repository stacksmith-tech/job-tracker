const DEFAULT_APP_URL = "https://job-tracker-kappa-orpin.vercel.app";

const els = {
  toggleSettings: document.getElementById("toggleSettings"),
  settingsPanel: document.getElementById("settingsPanel"),
  appUrl: document.getElementById("appUrl"),
  apiToken: document.getElementById("apiToken"),
  saveSettings: document.getElementById("saveSettings"),
  autofillBtn: document.getElementById("autofillBtn"),
  company: document.getElementById("company"),
  role: document.getElementById("role"),
  jobUrl: document.getElementById("jobUrl"),
  saveWishlistBtn: document.getElementById("saveWishlistBtn"),
  saveAppliedBtn: document.getElementById("saveAppliedBtn"),
  trackedBadge: document.getElementById("trackedBadge"),
  statusBox: document.getElementById("statusBox"),
};

function setStatus(message, kind = "info") {
  els.statusBox.textContent = message;
  els.statusBox.className = `status ${kind}`;
}

function cleanBaseUrl(raw) {
  return (raw || DEFAULT_APP_URL).trim().replace(/\/+$/, "");
}

async function getConfig() {
  const data = await chrome.storage.local.get(["appUrl", "apiToken"]);
  return {
    appUrl: cleanBaseUrl(data.appUrl || DEFAULT_APP_URL),
    apiToken: (data.apiToken || "").trim(),
  };
}

async function apiFetch(path, options = {}) {
  const { appUrl, apiToken } = await getConfig();
  if (!apiToken) {
    els.settingsPanel.classList.remove("hidden");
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

// Runs inside the active browser tab to detect company & role from the page.
function extractJobFromPage() {
  const url = window.location.href;
  const host = window.location.hostname.toLowerCase();

  function titleCase(slug) {
    return slug
      .split(/[-_]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }

  // 1. JSON-LD JobPosting
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    try {
      const parsed = JSON.parse(script.textContent || "");
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed["@graph"])
          ? parsed["@graph"]
          : [parsed];
      const job = list.find(
        (node) =>
          node &&
          (node["@type"] === "JobPosting" ||
            (Array.isArray(node["@type"]) && node["@type"].includes("JobPosting")))
      );
      if (job && job.title) {
        const company =
          typeof job.hiringOrganization === "string"
            ? job.hiringOrganization
            : job.hiringOrganization?.name || "";
        return { company: String(company).trim(), role: String(job.title).trim(), url };
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  // 2. Greenhouse / Lever / Ashby common selectors
  const h1 = document.querySelector("h1")?.textContent?.trim() || "";
  if (
    host.endsWith("greenhouse.io") ||
    host.endsWith("lever.co") ||
    host.endsWith("ashbyhq.com")
  ) {
    const slug = window.location.pathname.split("/").filter(Boolean)[0] || "";
    return { company: titleCase(slug), role: h1 || document.title, url };
  }

  // 3. OpenGraph / <title> fallback
  const ogTitle =
    document.querySelector('meta[property="og:title"]')?.getAttribute("content") ||
    document.title ||
    "";
  const ogSite =
    document.querySelector('meta[property="og:site_name"]')?.getAttribute("content") ||
    "";

  const atMatch = ogTitle.match(/^(.+?)\s+at\s+([^|-]+)/i);
  if (atMatch) {
    return { company: atMatch[2].trim(), role: atMatch[1].trim(), url };
  }

  const parts = ogTitle
    .split(/\s+[|—–-]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return {
      role: h1 || parts[0],
      company: ogSite || parts[parts.length - 1],
      url,
    };
  }

  return {
    company: ogSite || titleCase(host.replace(/^www\./, "").split(".")[0] || ""),
    role: h1 || ogTitle,
    url,
  };
}

// Runs inside the active browser tab to fill application form fields from Profile.
function autofillPageForm(profile) {
  function setNativeValue(el, value) {
    const proto =
      el.tagName === "TEXTAREA"
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) {
      setter.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function fieldSignal(el) {
    const id = el.id || "";
    const labelText = id
      ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent || ""
      : "";
    const wrappingLabel = el.closest("label")?.textContent || "";
    return [
      el.name,
      el.id,
      el.placeholder,
      el.getAttribute("aria-label"),
      el.getAttribute("autocomplete"),
      labelText,
      wrappingLabel,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  }

  const rules = [
    { match: /first.?name|given.?name|\bfname\b/, value: profile.firstName },
    { match: /last.?name|family.?name|surname|\blname\b/, value: profile.lastName },
    { match: /full.?name|your.?name|^name$|\bname\b/, value: profile.fullName },
    { match: /e-?mail/, value: profile.email },
    { match: /phone|mobile|tel/, value: profile.phone },
    { match: /linkedin/, value: profile.linkedinUrl },
    { match: /github|portfolio|website|url/, value: profile.githubUrl },
    { match: /location|city|address/, value: profile.location },
    { match: /headline|current.?title/, value: profile.headline },
  ];

  const inputs = Array.from(
    document.querySelectorAll("input, textarea")
  ).filter((el) => {
    if (el.disabled || el.readOnly) return false;
    const type = (el.type || "text").toLowerCase();
    if (["hidden", "submit", "button", "checkbox", "radio", "file", "password"].includes(type)) {
      return false;
    }
    return el.offsetParent !== null;
  });

  let filled = 0;
  for (const input of inputs) {
    if (input.value && input.value.trim().length > 0) continue;
    const signal = fieldSignal(input);
    if (!signal) continue;

    for (const rule of rules) {
      if (!rule.value) continue;
      if (rule.match.test(signal)) {
        setNativeValue(input, rule.value);
        filled += 1;
        break;
      }
    }
  }
  return filled;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function init() {
  const cfg = await getConfig();
  els.appUrl.value = cfg.appUrl;
  els.apiToken.value = cfg.apiToken;
  if (!cfg.apiToken) {
    els.settingsPanel.classList.remove("hidden");
  }

  const tab = await getActiveTab();
  if (tab?.id && tab.url && /^https?:\/\//i.test(tab.url)) {
    els.jobUrl.value = tab.url;
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractJobFromPage,
      });
      if (result) {
        els.company.value = result.company || "";
        els.role.value = result.role || "";
        els.jobUrl.value = result.url || tab.url;
      }
    } catch {
      // Restricted page (chrome://, Web Store, etc.)
    }

    if (cfg.apiToken) {
      try {
        const check = await apiFetch(
          `/api/extension/applications?url=${encodeURIComponent(els.jobUrl.value)}`
        );
        if (check.tracked) {
          els.trackedBadge.textContent = `In tracker (${check.status})`;
          els.trackedBadge.classList.remove("hidden");
        }
      } catch {
        // Ignore silent status check errors on popup open
      }
    }
  }
}

els.toggleSettings.addEventListener("click", () => {
  els.settingsPanel.classList.toggle("hidden");
});

els.saveSettings.addEventListener("click", async () => {
  const appUrl = cleanBaseUrl(els.appUrl.value);
  const apiToken = els.apiToken.value.trim();
  await chrome.storage.local.set({ appUrl, apiToken });

  try {
    const data = await apiFetch("/api/extension/profile");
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
  setStatus("Loading profile and filling fields…", "info");
  try {
    const { profile } = await apiFetch("/api/extension/profile");
    const tab = await getActiveTab();
    if (!tab?.id) throw new Error("No active tab found.");

    const [{ result: filled }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: autofillPageForm,
      args: [profile],
    });

    if (filled > 0) {
      setStatus(`Autofilled ${filled} form ${filled === 1 ? "field" : "fields"} from your profile.`, "ok");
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
  if (!company || !role) {
    setStatus("Enter both Company and Role before saving.", "err");
    return;
  }

  els.saveWishlistBtn.disabled = true;
  els.saveAppliedBtn.disabled = true;
  try {
    const res = await apiFetch("/api/extension/applications", {
      method: "POST",
      body: JSON.stringify({ company, role, url, status }),
    });
    els.trackedBadge.textContent = `In tracker (${res.status})`;
    els.trackedBadge.classList.remove("hidden");
    setStatus(
      res.alreadyExists
        ? "Already saved in your Job Tracker."
        : status === "APPLIED"
          ? "Logged as Applied (7-day follow-up scheduled in Radar)."
          : "Saved to Wishlist.",
      "ok"
    );
  } catch (err) {
    setStatus(err.message, "err");
  } finally {
    els.saveWishlistBtn.disabled = false;
    els.saveAppliedBtn.disabled = false;
  }
}

els.saveWishlistBtn.addEventListener("click", () => saveCurrentJob("WISHLIST"));
els.saveAppliedBtn.addEventListener("click", () => saveCurrentJob("APPLIED"));

init();
