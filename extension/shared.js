(() => {
  const COMMON_TECH_KEYWORDS = [
    "TypeScript",
    "JavaScript",
    "Python",
    "Golang",
    "Rust",
    "Java",
    "C++",
    "C#",
    "Ruby",
    "Swift",
    "Kotlin",
    "SQL",
    "React",
    "Next.js",
    "Vue",
    "Angular",
    "Node.js",
    "Express",
    "Django",
    "FastAPI",
    "Spring Boot",
    "GraphQL",
    "REST API",
    "PostgreSQL",
    "MySQL",
    "MongoDB",
    "Redis",
    "Kafka",
    "Docker",
    "Kubernetes",
    "AWS",
    "GCP",
    "Azure",
    "Terraform",
    "CI/CD",
    "Linux",
    "PyTorch",
    "TensorFlow",
    "LLM",
    "Tailwind",
    "Figma",
  ];

  // Keywords that are also common English words need stricter matching to avoid false positives.
  const KEYWORD_MATCHERS = {
    go: (rawText) =>
      /(^|[^a-z0-9])golang([^a-z0-9]|$)/i.test(rawText) ||
      /(?:^|[,/(\s])Go(?:\s*(?:,|\/|\)|\blang\b|\blanguage\b|\bengineer|\bdeveloper|\bbackend|\bservices?\b|\bmicroservices?\b))/.test(
        rawText
      ),
    golang: (rawText) =>
      /(^|[^a-z0-9])golang([^a-z0-9]|$)/i.test(rawText) ||
      /(?:^|[,/(\s])Go(?:\s*(?:,|\/|\)|\blang\b|\blanguage\b|\bengineer|\bdeveloper|\bbackend|\bservices?\b|\bmicroservices?\b))/.test(
        rawText
      ),
    rest: (rawText) =>
      /(^|[^a-z0-9])(?:restful|rest\s+api(?:s)?|rest\s+services?)([^a-z0-9]|$)/i.test(rawText) ||
      /(^|[^A-Za-z0-9])REST([^A-Za-z0-9]|$)/.test(rawText),
    "rest api": (rawText) =>
      /(^|[^a-z0-9])(?:restful|rest\s+api(?:s)?|rest\s+services?)([^a-z0-9]|$)/i.test(rawText) ||
      /(^|[^A-Za-z0-9])REST([^A-Za-z0-9]|$)/.test(rawText),
    "next.js": (rawText) => /(^|[^a-z0-9])next\.?js([^a-z0-9]|$)/i.test(rawText),
    "node.js": (rawText) => /(^|[^a-z0-9])node\.?js([^a-z0-9]|$)/i.test(rawText),
  };

  const STOP_WORDS = new Set([
    "the",
    "and",
    "for",
    "with",
    "from",
    "into",
    "your",
    "senior",
    "junior",
    "staff",
    "lead",
    "principal",
    "mid",
    "level",
  ]);

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function keywordMatches(needle, haystackRaw, haystackLower) {
    const clean = String(needle || "").trim().toLowerCase();
    if (!clean) return false;
    const custom = KEYWORD_MATCHERS[clean];
    if (custom) {
      return custom(haystackRaw || haystackLower || "");
    }
    const pattern = new RegExp(
      `(^|[^a-z0-9])${escapeRegExp(clean)}([^a-z0-9+#]|$)`,
      "i"
    );
    return pattern.test(haystackLower);
  }

  function cleanText(raw) {
    return String(raw || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function firstText(selectors, root = document) {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      const txt = cleanText(el?.textContent || "");
      if (txt) return txt;
    }
    return "";
  }

  function titleCaseSlug(slug) {
    return String(slug || "")
      .split(/[-_]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }

  function safeHttpUrl(raw) {
    try {
      const u = new URL(String(raw || "").trim());
      if (u.protocol === "http:" || u.protocol === "https:") {
        return u.href.replace(/\/+$/, "");
      }
    } catch {
      // Invalid URL
    }
    return "";
  }

  function inferWorkMode(hintText, locationText, roleText, descText) {
    const primary = [hintText, locationText, roleText]
      .filter(Boolean)
      .join(" ");
    if (/\bhybrid\b/i.test(primary)) return "HYBRID";
    if (/\b(?:remote|telecommute|work\s+from\s+home|wfh|distributed)\b/i.test(primary)) {
      return "REMOTE";
    }
    if (/\b(?:on-?site|in-?office|in-?person)\b/i.test(primary)) {
      return "ONSITE";
    }

    const intro = String(descText || "").slice(0, 1500);
    if (
      /\bhybrid\s+(?:work|role|position|schedule|model|environment)\b|\bwork(?:ing)?\s+hybrid\b/i.test(
        intro
      )
    ) {
      return "HYBRID";
    }
    if (
      /\b(?:fully|100%)\s+remote\b|\bremote[-\s]+(?:first|only|friendly|position|role|opportunity)\b|\bwork\s+from\s+home\b/i.test(
        intro
      )
    ) {
      return "REMOTE";
    }
    if (
      /\b(?:on-?site|in-?office)\s+(?:role|position|required|only|environment)\b|\b5\s+days\s+(?:a\s+week\s+)?in[-\s]+office\b/i.test(
        intro
      )
    ) {
      return "ONSITE";
    }
    return "";
  }

  // Self-contained job extractor (safe to run directly or inject via executeScript).
  // IMPORTANT: Do not reference outer-scope helpers inside this function.
  function extractJobFromPage() {
    const rawUrl = window.location.href;
    const host = window.location.hostname.toLowerCase();
    const params = new URLSearchParams(window.location.search);

    const hostMatches = (domain) => host === domain || host.endsWith(`.${domain}`);
    const norm = (str) => String(str || "").replace(/\s+/g, " ").trim();
    const pick = (sels, root = document) => {
      for (const s of sels) {
        let el = null;
        try {
          el = root.querySelector(s);
        } catch {
          el = null;
        }
        const t = norm(el?.textContent || "");
        if (t) return t;
      }
      return "";
    };
    const pickMatching = (sels, regex, root = document) => {
      for (const s of sels) {
        let nodes = [];
        try {
          nodes = root.querySelectorAll(s);
        } catch {
          nodes = [];
        }
        for (const el of nodes) {
          const t = norm(el?.textContent || "");
          if (t && regex.test(t)) return t;
        }
      }
      return "";
    };
    const pickAllText = (sels, root = document) => {
      const parts = [];
      for (const s of sels) {
        let nodes = [];
        try {
          nodes = root.querySelectorAll(s);
        } catch {
          nodes = [];
        }
        for (const el of nodes) {
          const t = norm(el?.textContent || "");
          if (t) parts.push(t);
        }
      }
      return parts.join(" ");
    };
    const detectWorkMode = (hintText, locationText, roleText, descText) => {
      const primary = [hintText, locationText, roleText]
        .filter(Boolean)
        .join(" ");
      if (/\bhybrid\b/i.test(primary)) return "HYBRID";
      if (/\b(?:remote|telecommute|work\s+from\s+home|wfh|distributed)\b/i.test(primary)) {
        return "REMOTE";
      }
      if (/\b(?:on-?site|in-?office|in-?person)\b/i.test(primary)) {
        return "ONSITE";
      }
      const intro = String(descText || "").slice(0, 1500);
      if (
        /\bhybrid\s+(?:work|role|position|schedule|model|environment)\b|\bwork(?:ing)?\s+hybrid\b/i.test(
          intro
        )
      ) {
        return "HYBRID";
      }
      if (
        /\b(?:fully|100%)\s+remote\b|\bremote[-\s]+(?:first|only|friendly|position|role|opportunity)\b|\bwork\s+from\s+home\b/i.test(
          intro
        )
      ) {
        return "REMOTE";
      }
      if (
        /\b(?:on-?site|in-?office)\s+(?:role|position|required|only|environment)\b|\b5\s+days\s+(?:a\s+week\s+)?in[-\s]+office\b/i.test(
          intro
        )
      ) {
        return "ONSITE";
      }
      return "";
    };
    const titleCase = (slug) =>
      String(slug || "")
        .split(/[-_]+/)
        .filter(Boolean)
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
        .join(" ");
    const decodeHtmlText = (raw) =>
      norm(
        String(raw || "")
          .replace(/&lt;/gi, "<")
          .replace(/&gt;/gi, ">")
          .replace(/&amp;/gi, "&")
          .replace(/&quot;/gi, '"')
          .replace(/&#39;|&apos;/gi, "'")
          .replace(/&nbsp;/gi, " ")
          .replace(/<[^>]+>/g, " ")
      );
    const salaryRe = /(?:[$€£¥]\s?\d|\d{2,3}\s?k\b|\b\d{1,3}(?:,\d{3})+\s*(?:[-–—to]+\s*[$€£¥]?\d|\/yr|per\s+year|a\s+year|\/hr|an\s+hour))/i;

    const findJsonLdJob = () => {
      const scripts = document.querySelectorAll('script[type="application/ld+json"]');
      for (const script of scripts) {
        try {
          const parsed = JSON.parse(script.textContent || "");
          const list = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.["@graph"])
              ? parsed["@graph"]
              : [parsed];
          const job = list.find(
            (node) =>
              node &&
              (node["@type"] === "JobPosting" ||
                (Array.isArray(node["@type"]) && node["@type"].includes("JobPosting")))
          );
          if (job && job.title) return job;
        } catch {
          // Ignore malformed JSON-LD
        }
      }
      return null;
    };

    const formatJsonLdSalary = (baseSalary) => {
      if (!baseSalary || typeof baseSalary !== "object") return "";
      const parseSalaryNum = (v) => {
        if (v === null || v === undefined || String(v).trim() === "") return null;
        const n = Number(v);
        return Number.isFinite(n) && n > 0 ? n : null;
      };
      const currency =
        baseSalary.currency === "USD" || !baseSalary.currency
          ? "$"
          : `${baseSalary.currency} `;
      const val = baseSalary.value || baseSalary;
      const min = parseSalaryNum(val.minValue);
      const max = parseSalaryNum(val.maxValue);
      const single = parseSalaryNum(val.value);
      const unit = val.unitText ? `/${String(val.unitText).toLowerCase()}` : "";
      if (min !== null && max !== null) {
        return `${currency}${min.toLocaleString()} - ${currency}${max.toLocaleString()}${unit}`;
      }
      if (single !== null) {
        return `${currency}${single.toLocaleString()}${unit}`;
      }
      return "";
    };

    // 1. LinkedIn Jobs (supports split-pane search, collections, & direct /jobs/view/)
    if (hostMatches("linkedin.com")) {
      const currentJobId =
        params.get("currentJobId") ||
        (window.location.pathname.match(/\/jobs\/view\/(\d+)/) || [])[1] ||
        "";
      const canonicalUrl = currentJobId
        ? `https://www.linkedin.com/jobs/view/${currentJobId}/`
        : rawUrl;
      const detailRoot =
        document.querySelector(".jobs-search__job-details") ||
        document.querySelector(".scaffold-layout__detail") ||
        document;
      const role = pick(
        [
          ".job-details-jobs-unified-top-card__job-title h1",
          ".job-details-jobs-unified-top-card__job-title a",
          ".job-details-jobs-unified-top-card__job-title",
          ".jobs-unified-top-card__job-title",
          ".top-card-layout__title",
          ".topcard__title",
          "h1.t-24",
        ],
        detailRoot
      );
      const company = pick(
        [
          ".job-details-jobs-unified-top-card__company-name a",
          ".job-details-jobs-unified-top-card__company-name",
          ".jobs-unified-top-card__company-name a",
          ".jobs-unified-top-card__company-name",
          'a[data-tracking-control-name="public_jobs_topcard-org-name"]',
          ".topcard__org-name-link",
        ],
        detailRoot
      );
      const location = pick(
        [
          ".job-details-jobs-unified-top-card__tertiary-description-container .tvm__text",
          ".job-details-jobs-unified-top-card__primary-description-container .tvm__text",
          ".jobs-unified-top-card__bullet",
          ".topcard__flavor--bullet",
        ],
        detailRoot
      );
      const salary = pickMatching(
        [
          ".job-details-fit-level-preferences button",
          ".job-details-preferences-and-skills__pill",
          ".salary-main-rail__data-amount",
          ".compensation__salary",
        ],
        salaryRe,
        detailRoot
      );
      const workplaceHint = pickAllText(
        [
          ".job-details-fit-level-preferences button",
          ".job-details-preferences-and-skills__pill",
          ".job-details-jobs-unified-top-card__workplace-type",
          ".ui-label",
        ],
        detailRoot
      );
      const descriptionText = pick(
        [
          "#job-details",
          ".jobs-description__content",
          ".jobs-box__html-content",
          ".show-more-less-html__markup",
        ],
        detailRoot
      ).slice(0, 8000);

      if (role || company) {
        return {
          company,
          role,
          location,
          workMode: detectWorkMode(workplaceHint, location, role, descriptionText),
          salary,
          url: canonicalUrl,
          descriptionText,
          site: "linkedin",
        };
      }
    }

    // 2. Indeed (supports right-hand split pane & /viewjob across regional domains)
    if (hostMatches("indeed.com")) {
      const vjk = params.get("vjk") || params.get("jk") || "";
      const canonicalUrl = vjk
        ? `${window.location.origin}/viewjob?jk=${encodeURIComponent(vjk)}`
        : rawUrl;
      const role = pick([
        '[data-testid="jobsearch-JobInfoHeader-title"] span',
        '[data-testid="jobsearch-JobInfoHeader-title"]',
        "h1.jobsearch-JobInfoHeader-title",
        "h2.jobsearch-JobInfoHeader-title",
      ]).replace(/\s*[-–—]\s*job post$/i, "");
      const company = pick([
        '[data-testid="inlineHeader-companyName"] a',
        '[data-testid="inlineHeader-companyName"]',
        '[data-company-name="true"]',
        ".jobsearch-CompanyInfoWithoutHeaderImage a",
        ".jobsearch-InlineCompanyRating a",
      ]);
      const location = pick([
        '[data-testid="inlineHeader-companyLocation"]',
        '[data-testid="jobsearch-JobInfoHeader-companyLocation"]',
        '[data-testid="job-location"]',
        ".jobsearch-JobInfoHeader-subtitle div:last-child",
      ]);
      const salary = pickMatching(
        [
          "#salaryInfoAndJobType span",
          '[data-testid="attribute_snippet_testid"]',
          ".salary-snippet-container",
          '[data-testid="jobsearch-OtherJobDetailsContainer"] span',
        ],
        salaryRe
      );
      const workplaceHint = pickAllText([
        "#salaryInfoAndJobType span",
        '[data-testid="attribute_snippet_testid"]',
        '[data-testid="jobsearch-OtherJobDetailsContainer"] span',
      ]);
      const descriptionText = pick(["#jobDescriptionText", ".jobsearch-jobDescriptionText"]).slice(
        0,
        8000
      );

      if (role || company) {
        return {
          company,
          role,
          location,
          workMode: detectWorkMode(workplaceHint, location, role, descriptionText),
          salary,
          url: canonicalUrl,
          descriptionText,
          site: "indeed",
        };
      }
    }

    // 3. ZipRecruiter
    if (hostMatches("ziprecruiter.com")) {
      const role = pick([
        '[data-testid="job-details-header-title"]',
        '[data-testid="job-title"]',
        'h1[class*="job_title"]',
        "h1.job_title",
        "main h1",
      ]);
      const company = pick([
        '[data-testid="job-details-header-company"]',
        '[data-testid="company-name"]',
        ".hiring_company_text",
        'a[href*="/co/"]',
      ]);
      const location = pick([
        '[data-testid="job-details-header-location"]',
        '[data-testid="job-location"]',
        ".hiring_location",
      ]);
      const salary = pickMatching(
        [
          '[data-testid="job-details-header-salary"]',
          '[data-testid="job-salary"]',
          ".compensation",
        ],
        salaryRe
      );
      const descriptionText = pick([
        '[data-testid="job-details-description"]',
        '[data-testid="job-description"]',
        ".job_description",
        "main",
      ]).slice(0, 8000);

      if (role || company) {
        return {
          company,
          role,
          location,
          workMode: detectWorkMode("", location, role, descriptionText),
          salary,
          url: rawUrl,
          descriptionText,
          site: "ziprecruiter",
        };
      }
    }

    // 4. Workday (myworkdayjobs.com & myworkdaysite.com)
    if (hostMatches("myworkdayjobs.com") || hostMatches("myworkdaysite.com")) {
      const ldJob = findJsonLdJob();
      const role =
        pick([
          '[data-automation-id="jobPostingHeader"]',
          '[data-automation-id="jobTitle"]',
          "h2[data-automation-id]",
          "main h1",
          "h1",
        ]) || norm(ldJob?.title || "");

      const ldCompany =
        typeof ldJob?.hiringOrganization === "string"
          ? ldJob.hiringOrganization
          : ldJob?.hiringOrganization?.name || "";
      const ogSite =
        document.querySelector('meta[property="og:site_name"]')?.getAttribute("content") || "";
      const logoAlt =
        document.querySelector('img[data-automation-id="logo"]')?.getAttribute("alt") || "";
      let fallbackCompany = "";
      if (hostMatches("myworkdaysite.com")) {
        const segs = window.location.pathname.split("/").filter(Boolean);
        // Pattern: /recruiting/<company>/<site>/...
        const candidateSlug = segs[0]?.toLowerCase() === "recruiting" ? segs[1] : segs[0];
        fallbackCompany = titleCase(candidateSlug || "");
      } else {
        const sub = host.split(".")[0] || "";
        if (!/^wd\d+$/i.test(sub)) {
          fallbackCompany = titleCase(sub.replace(/\d+$/, ""));
        }
      }
      const company =
        norm(ldCompany) ||
        norm(ogSite) ||
        norm(logoAlt.replace(/\s*logo$/i, "")) ||
        fallbackCompany;

      const location = pick([
        '[data-automation-id="locations"] dd',
        '[data-automation-id="locations"]',
      ]);
      const workplaceHint = [
        pickAllText(['[data-automation-id="remoteType"]']),
        ldJob?.jobLocationType === "TELECOMMUTE" ? "Remote" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const descriptionText = (
        pick(['[data-automation-id="jobPostingDescription"]', "main"]) ||
        decodeHtmlText(ldJob?.description || "")
      ).slice(0, 8000);

      if (role || company) {
        return {
          company,
          role,
          location,
          workMode: detectWorkMode(workplaceHint, location, role, descriptionText),
          salary: formatJsonLdSalary(ldJob?.baseSalary),
          url: rawUrl,
          descriptionText,
          site: "workday",
        };
      }
    }

    // 5. Glassdoor (glassdoor.com, glassdoor.co.uk, etc.)
    if (hostMatches("glassdoor.com") || hostMatches("glassdoor.co.uk")) {
      const role = pick([
        '[data-test="job-title"]',
        '[data-test="jobTitle"]',
        '[class*="JobDetails_jobTitle"]',
        'h1[id^="jd-job-title"]',
        "main h1",
      ]);
      const company = pick([
        '[data-test="employer-name"]',
        '[class*="EmployerProfile_employerNameHeading"]',
        '[class*="EmployerProfile_employerName"]',
      ])
        .replace(/\s*[1-5](?:\.\d)?\s*★.*$/, "")
        .replace(/\s+[1-5]\.\d\s*$/, "");
      const location = pick([
        '[data-test="location"]',
        '[data-test="emp-location"]',
        '[class*="JobDetails_location"]',
      ]);
      const salary = pickMatching(
        [
          '[data-test="detailSalary"]',
          '[class*="SalaryEstimate_salaryRange"]',
          '[data-test="salary-estimate"]',
        ],
        salaryRe
      );
      const descriptionText = pick([
        '[data-test="jobDescriptionContent"]',
        '[class*="JobDetails_jobDescription"]',
      ]).slice(0, 8000);
      if (role || company) {
        return {
          company,
          role,
          location,
          workMode: detectWorkMode("", location, role, descriptionText),
          salary,
          url: rawUrl,
          descriptionText,
          site: "glassdoor",
        };
      }
    }

    // 6. Greenhouse / Lever / Ashby / SmartRecruiters (before generic JSON-LD so ATS specifics win)
    if (
      hostMatches("greenhouse.io") ||
      hostMatches("lever.co") ||
      hostMatches("ashbyhq.com") ||
      hostMatches("smartrecruiters.com")
    ) {
      const ldJob = findJsonLdJob();
      const pathSegs = window.location.pathname.split("/").filter(Boolean);
      const ogSite =
        document.querySelector('meta[property="og:site_name"]')?.getAttribute("content") || "";
      const ldCompany =
        typeof ldJob?.hiringOrganization === "string"
          ? ldJob.hiringOrganization
          : ldJob?.hiringOrganization?.name || "";

      let role = "";
      let company = "";
      let location = "";
      let workplaceHint = ldJob?.jobLocationType === "TELECOMMUTE" ? "Remote" : "";
      let descriptionText = "";

      if (hostMatches("greenhouse.io")) {
        role = pick([
          ".job__title h1",
          "h1.app-title",
          ".app-title",
          "main h1",
          "h1",
        ]);
        const ghCompany = pick([".company-name"]).replace(/^at\s+/i, "");
        const slug =
          pathSegs[0] === "embed" ? params.get("for") || "" : pathSegs[0] || "";
        const titleAtMatch = document.title.match(/\bat\s+([^|-]+)$/i);
        company =
          norm(ldCompany) ||
          ghCompany ||
          norm(titleAtMatch ? titleAtMatch[1] : "") ||
          norm(ogSite) ||
          titleCase(slug);
        location = pick([".job__location", ".location", '[class*="location"]']);
        descriptionText = pick([
          ".job__description",
          "#content",
          "main",
          "article",
        ]);
      } else if (hostMatches("lever.co")) {
        role = pick([".posting-headline h2", "h2", "h1"]);
        const logoAlt =
          document.querySelector(".main-header-logo img")?.getAttribute("alt") || "";
        const titleCompany = (document.title.split(/\s+[-–—]\s+/)[0] || "").trim();
        company =
          norm(ldCompany) ||
          norm(logoAlt.replace(/\s*logo$/i, "")) ||
          (titleCompany && titleCompany !== role ? titleCompany : "") ||
          titleCase(pathSegs[0] || "");
        location = pick([
          ".posting-categories .location",
          ".posting-categories .workplaceTypes",
          ".location",
        ]);
        workplaceHint = [
          workplaceHint,
          pickAllText([".posting-categories .workplaceTypes"]),
        ]
          .filter(Boolean)
          .join(" ");
        descriptionText = pick([".posting-page", ".section-wrapper", "main"]);
      } else if (hostMatches("ashbyhq.com")) {
        role = pick([
          "h1.ashby-job-posting-heading",
          '[class*="ashby-job-posting-heading"]',
          "main h1",
          "h1",
        ]);
        const titleAt = document.title.match(/(?:@|\bat\b)\s*([^|-]+)$/i);
        company =
          norm(ldCompany) ||
          norm(titleAt ? titleAt[1] : "") ||
          norm(ogSite) ||
          titleCase(pathSegs[0] || "");
        location = pick([
          '[class*="ashby-job-posting-brief"] p',
          '[class*="location"]',
        ]);
        workplaceHint = [
          workplaceHint,
          pickAllText(['[class*="ashby-job-posting-brief"] p']),
        ]
          .filter(Boolean)
          .join(" ");
        descriptionText = pick([
          '[class*="ashby-job-posting-description"]',
          "main",
          "article",
        ]);
      } else {
        role = pick(["h1.job-title", "main h1", "h1"]);
        company = norm(ldCompany) || norm(ogSite) || titleCase(pathSegs[0] || "");
        location = pick([".job-location", '[class*="location"]']);
        descriptionText = pick([".job-sections", "main", "article"]);
      }

      if (role || company) {
        const finalRole = role || norm(ldJob?.title || "") || document.title;
        const finalDesc = (
          descriptionText ||
          decodeHtmlText(ldJob?.description || "") ||
          norm(document.body?.innerText || "")
        ).slice(0, 8000);
        return {
          company,
          role: finalRole,
          location,
          workMode: detectWorkMode(workplaceHint, location, finalRole, finalDesc),
          salary: formatJsonLdSalary(ldJob?.baseSalary),
          url: rawUrl,
          descriptionText: finalDesc,
          site: "ats",
        };
      }
    }

    // 7. JSON-LD JobPosting (works on many career sites + ATS boards)
    const ldJob = findJsonLdJob();
    if (ldJob && ldJob.title) {
      const company =
        typeof ldJob.hiringOrganization === "string"
          ? ldJob.hiringOrganization
          : ldJob.hiringOrganization?.name || "";
      const addr = Array.isArray(ldJob.jobLocation)
        ? ldJob.jobLocation[0]?.address
        : ldJob.jobLocation?.address;
      const location = addr
        ? [addr.addressLocality, addr.addressRegion].filter(Boolean).join(", ")
        : ldJob.jobLocationType === "TELECOMMUTE"
          ? "Remote"
          : "";
      const desc = decodeHtmlText(ldJob.description || "").slice(0, 8000);
      const finalRole = norm(ldJob.title);
      const finalLocation = norm(location);
      const finalDesc = desc || norm(document.body?.innerText || "").slice(0, 6000);
      const workplaceHint = ldJob.jobLocationType === "TELECOMMUTE" ? "Remote" : "";
      return {
        company: norm(company),
        role: finalRole,
        location: finalLocation,
        workMode: detectWorkMode(workplaceHint, finalLocation, finalRole, finalDesc),
        salary: formatJsonLdSalary(ldJob.baseSalary),
        url: rawUrl,
        descriptionText: finalDesc,
        site: "json-ld",
      };
    }

    // 8. OpenGraph / <title> fallback
    const h1 = pick(["main h1", "article h1", "h1", ".app-title", ".posting-headline h2"]);
    const ogTitle =
      document.querySelector('meta[property="og:title"]')?.getAttribute("content") ||
      document.title ||
      "";
    const ogSite =
      document.querySelector('meta[property="og:site_name"]')?.getAttribute("content") ||
      "";
    const bodyText = norm(document.body?.innerText || "").slice(0, 6000);

    const atMatch = ogTitle.match(/^(.+?)\s+(?:at|@)\s+([^|-]+)/i);
    if (atMatch) {
      const parsedRole = norm(atMatch[1]);
      return {
        company: norm(atMatch[2]),
        role: parsedRole,
        location: "",
        workMode: detectWorkMode("", "", parsedRole, bodyText),
        salary: "",
        url: rawUrl,
        descriptionText: bodyText,
        site: "meta",
      };
    }

    const parts = ogTitle
      .split(/\s+[|—–-]\s+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const parsedRole = h1 || parts[0];
      return {
        role: parsedRole,
        company: ogSite || parts[parts.length - 1],
        location: "",
        workMode: detectWorkMode("", "", parsedRole, bodyText),
        salary: "",
        url: rawUrl,
        descriptionText: bodyText,
        site: "meta",
      };
    }

    const fallbackRole = h1 || ogTitle;
    return {
      company: ogSite || titleCase(host.replace(/^www\./, "").split(".")[0] || ""),
      role: fallbackRole,
      location: "",
      workMode: detectWorkMode("", "", fallbackRole, bodyText),
      salary: "",
      url: rawUrl,
      descriptionText: bodyText,
      site: "generic",
    };
  }

  function scoreJobWithProfile(job, profile) {
    const rawSkills = Array.isArray(profile?.skills) ? profile.skills : [];
    const skills = Array.from(
      new Set(
        rawSkills
          .map((s) =>
            String(s || "")
              .trim()
              .replace(/^[A-Za-z][A-Za-z0-9 &/-]{1,28}:\s*/, "")
              .trim()
          )
          .filter(Boolean)
      )
    );

    const headline = String(profile?.headline || "").trim();
    const hasCriteria = skills.length > 0 || Boolean(headline);
    const haystackRaw = `${job?.role || ""} ${job?.descriptionText || ""}`;
    const haystackLower = haystackRaw.toLowerCase();
    const titleRaw = String(job?.role || "");
    const titleLower = titleRaw.toLowerCase();

    const matchedSkills = [];
    for (const skill of skills) {
      if (keywordMatches(skill, haystackRaw, haystackLower)) {
        matchedSkills.push(skill);
      }
    }

    let score = 0;
    if (skills.length > 0) {
      const target = Math.max(1, Math.min(skills.length, 6));
      score += Math.round(Math.min(1, matchedSkills.length / target) * 75);
    }

    if (headline) {
      const tokens = headline
        .toLowerCase()
        .split(/[^a-z0-9+#.]+/)
        .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
      if (tokens.length > 0) {
        const hits = tokens.filter((t) => keywordMatches(t, titleRaw, titleLower)).length;
        score += Math.round(Math.min(1, hits / Math.min(tokens.length, 2)) * 25);
      }
    }

    // Find notable keywords in the JD that aren't in the user's profile yet.
    const profileSkillLower = new Set(skills.map((s) => s.toLowerCase()));
    const hasGoSkill = profileSkillLower.has("go") || profileSkillLower.has("golang");
    const hasRestSkill =
      profileSkillLower.has("rest") ||
      profileSkillLower.has("rest api") ||
      profileSkillLower.has("restful");

    const missingKeywords = [];
    for (const kw of COMMON_TECH_KEYWORDS) {
      const kwLower = kw.toLowerCase();
      if (profileSkillLower.has(kwLower)) continue;
      if (kwLower === "golang" && hasGoSkill) continue;
      if (kwLower === "rest api" && hasRestSkill) continue;
      if (keywordMatches(kw, haystackRaw, haystackLower)) {
        missingKeywords.push(kw);
      }
    }

    return {
      hasCriteria,
      matchScore: Math.min(100, Math.max(0, score)),
      matchedSkills,
      missingKeywords: missingKeywords.slice(0, 6),
    };
  }

  const STATUS_LABELS = {
    WISHLIST: "Wishlist",
    APPLIED: "Applied",
    INTERVIEW: "Interview",
    OFFER: "Offer",
    REJECTED: "Rejected",
  };

  const WORK_MODE_LABELS = {
    REMOTE: "Remote",
    HYBRID: "Hybrid",
    ONSITE: "On-site",
  };

  function formatStatusLabel(status) {
    const key = String(status || "").trim().toUpperCase();
    return STATUS_LABELS[key] || String(status || "");
  }

  function formatWorkModeLabel(workMode) {
    const key = String(workMode || "").trim().toUpperCase();
    return WORK_MODE_LABELS[key] || String(workMode || "");
  }

  function resolveActiveResumeId(selectedResumeId, profileData) {
    const resumes = Array.isArray(profileData?.resumes)
      ? profileData.resumes
      : [];
    const trimmed =
      typeof selectedResumeId === "string" ? selectedResumeId.trim() : "";
    if (trimmed && resumes.some((r) => r.id === trimmed)) {
      return trimmed;
    }
    const defaultItem =
      resumes.find((r) => r.isDefault) ||
      resumes[0] ||
      profileData?.resume ||
      null;
    return defaultItem?.id || "";
  }

  globalThis.JobTrackerShared = {
    extractJobFromPage,
    scoreJobWithProfile,
    inferWorkMode,
    cleanText,
    firstText,
    titleCaseSlug,
    safeHttpUrl,
    formatStatusLabel,
    formatWorkModeLabel,
    resolveActiveResumeId,
  };
})();
