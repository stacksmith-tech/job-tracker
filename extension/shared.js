(() => {
  const COMMON_TECH_KEYWORDS = [
    "TypeScript",
    "JavaScript",
    "Python",
    "Go",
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
    "REST",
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

  function keywordMatches(needle, haystackLower) {
    const clean = String(needle || "").trim().toLowerCase();
    if (!clean) return false;
    const pattern = new RegExp(
      `(^|[^a-z0-9])${escapeRegExp(clean)}([^a-z0-9]|$)`,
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

  // Self-contained job extractor (safe to run directly or inject via executeScript).
  function extractJobFromPage() {
    const rawUrl = window.location.href;
    const host = window.location.hostname.toLowerCase();
    const params = new URLSearchParams(window.location.search);

    const norm = (str) => String(str || "").replace(/\s+/g, " ").trim();
    const pick = (sels) => {
      for (const s of sels) {
        const el = document.querySelector(s);
        const t = norm(el?.textContent || "");
        if (t) return t;
      }
      return "";
    };
    const titleCase = (slug) =>
      String(slug || "")
        .split(/[-_]+/)
        .filter(Boolean)
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
        .join(" ");

    // 1. LinkedIn Jobs (supports split-pane search & direct /jobs/view/)
    if (host.includes("linkedin.com")) {
      const currentJobId =
        params.get("currentJobId") ||
        (window.location.pathname.match(/\/jobs\/view\/(\d+)/) || [])[1] ||
        "";
      const canonicalUrl = currentJobId
        ? `https://www.linkedin.com/jobs/view/${currentJobId}/`
        : rawUrl;
      const role = pick([
        ".job-details-jobs-unified-top-card__job-title h1",
        ".job-details-jobs-unified-top-card__job-title",
        ".jobs-unified-top-card__job-title",
        "h1.t-24",
        "h1",
      ]);
      const company = pick([
        ".job-details-jobs-unified-top-card__company-name a",
        ".job-details-jobs-unified-top-card__company-name",
        ".jobs-unified-top-card__company-name a",
        ".jobs-unified-top-card__company-name",
        ".topcard__org-name-link",
      ]);
      const location = pick([
        ".job-details-jobs-unified-top-card__tertiary-description-container .tvm__text",
        ".job-details-jobs-unified-top-card__primary-description-container .tvm__text",
        ".jobs-unified-top-card__bullet",
        ".topcard__flavor--bullet",
      ]);
      const salary = pick([
        ".job-details-preferences-and-skills__pill",
        ".salary-main-rail__data-amount",
      ]);
      const descriptionText = pick([
        "#job-details",
        ".jobs-description__content",
        ".jobs-box__html-content",
        ".show-more-less-html__markup",
      ]).slice(0, 8000);

      if (role || company) {
        return {
          company,
          role,
          location,
          salary: /\$|\d+k/i.test(salary) ? salary : "",
          url: canonicalUrl,
          descriptionText,
          site: "linkedin",
        };
      }
    }

    // 2. Indeed (supports right-hand split pane & /viewjob)
    if (host.includes("indeed.com")) {
      const vjk = params.get("vjk") || params.get("jk") || "";
      const canonicalUrl = vjk
        ? `https://www.indeed.com/viewjob?jk=${encodeURIComponent(vjk)}`
        : rawUrl;
      const role = pick([
        '[data-testid="jobsearch-JobInfoHeader-title"] span',
        '[data-testid="jobsearch-JobInfoHeader-title"]',
        "h1.jobsearch-JobInfoHeader-title",
        "h2.jobsearch-JobInfoHeader-title",
      ]).replace(/\s*-\s*job post$/i, "");
      const company = pick([
        '[data-testid="inlineHeader-companyName"] a',
        '[data-testid="inlineHeader-companyName"]',
        '[data-company-name="true"]',
        ".jobsearch-CompanyInfoWithoutHeaderImage a",
      ]);
      const location = pick([
        '[data-testid="inlineHeader-companyLocation"]',
        '[data-testid="job-location"]',
        ".jobsearch-JobInfoHeader-subtitle div:last-child",
      ]);
      const salary = pick([
        "#salaryInfoAndJobType span",
        '[data-testid="attribute_snippet_testid"]',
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
          salary: /\$|\d+k/i.test(salary) ? salary : "",
          url: canonicalUrl,
          descriptionText,
          site: "indeed",
        };
      }
    }

    // 3. ZipRecruiter
    if (host.includes("ziprecruiter.com")) {
      const role = pick([
        '[data-testid="job-details-header-title"]',
        "h1.job_title",
        "main h1",
        "h1",
      ]);
      const company = pick([
        '[data-testid="job-details-header-company"]',
        ".hiring_company_text",
        'a[href*="/co/"]',
      ]);
      const location = pick([
        '[data-testid="job-details-header-location"]',
        ".hiring_location",
      ]);
      const salary = pick(['[data-testid="job-details-header-salary"]', ".compensation"]);
      const descriptionText = pick([
        '[data-testid="job-details-description"]',
        ".job_description",
        "main",
      ]).slice(0, 8000);

      if (role || company) {
        return {
          company,
          role,
          location,
          salary: /\$|\d+k/i.test(salary) ? salary : "",
          url: rawUrl,
          descriptionText,
          site: "ziprecruiter",
        };
      }
    }

    // 4. Workday
    if (host.includes("myworkdayjobs.com")) {
      const role = pick([
        '[data-automation-id="jobPostingHeader"]',
        "h2[data-automation-id]",
        "h1",
      ]);
      const sub = host.split(".")[0] || "";
      const company = titleCase(sub.replace(/\d+$/, ""));
      const location = pick(['[data-automation-id="locations"] dd', '[data-automation-id="locations"]']);
      const descriptionText = pick(['[data-automation-id="jobPostingDescription"]', "main"]).slice(
        0,
        8000
      );
      if (role || company) {
        return {
          company,
          role,
          location,
          salary: "",
          url: rawUrl,
          descriptionText,
          site: "workday",
        };
      }
    }

    // 5. Glassdoor
    if (host.includes("glassdoor.com")) {
      const role = pick(['[data-test="job-title"]', "h1"]);
      const company = pick(['[data-test="employer-name"]', '[class*="EmployerProfile_employerName"]']).replace(
        /\s*\d\.\d\s*★?.*$/,
        ""
      );
      const location = pick(['[data-test="location"]']);
      const salary = pick(['[data-test="detailSalary"]']);
      const descriptionText = pick([
        '[data-test="jobDescriptionContent"]',
        '[class*="JobDetails_jobDescription"]',
      ]).slice(0, 8000);
      if (role || company) {
        return {
          company,
          role,
          location,
          salary: /\$|\d+k/i.test(salary) ? salary : "",
          url: rawUrl,
          descriptionText,
          site: "glassdoor",
        };
      }
    }

    // 6. JSON-LD JobPosting (works on many career sites + ATS boards)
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
          const addr = Array.isArray(job.jobLocation)
            ? job.jobLocation[0]?.address
            : job.jobLocation?.address;
          const location = addr
            ? [addr.addressLocality, addr.addressRegion].filter(Boolean).join(", ")
            : job.jobLocationType === "TELECOMMUTE"
              ? "Remote"
              : "";
          const desc = String(job.description || "")
            .replace(/<[^>]+>/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 8000);
          return {
            company: norm(company),
            role: norm(job.title),
            location: norm(location),
            salary: "",
            url: rawUrl,
            descriptionText: desc || norm(document.body?.innerText || "").slice(0, 6000),
            site: "json-ld",
          };
        }
      } catch {
        // Ignore malformed JSON-LD
      }
    }

    // 7. Greenhouse / Lever / Ashby / SmartRecruiters
    const h1 = pick(["h1", ".app-title", ".posting-headline h2"]);
    if (
      host.endsWith("greenhouse.io") ||
      host.endsWith("lever.co") ||
      host.endsWith("ashbyhq.com") ||
      host.endsWith("smartrecruiters.com")
    ) {
      const slug = window.location.pathname.split("/").filter(Boolean)[0] || "";
      const location = pick([
        ".location",
        ".posting-categories .location",
        '[class*="location"]',
      ]);
      const descriptionText = pick([
        "#content",
        ".posting-page",
        "main",
        "article",
      ]).slice(0, 8000);
      return {
        company: titleCase(slug),
        role: h1 || document.title,
        location,
        salary: "",
        url: rawUrl,
        descriptionText: descriptionText || norm(document.body?.innerText || "").slice(0, 6000),
        site: "ats",
      };
    }

    // 8. OpenGraph / <title> fallback
    const ogTitle =
      document.querySelector('meta[property="og:title"]')?.getAttribute("content") ||
      document.title ||
      "";
    const ogSite =
      document.querySelector('meta[property="og:site_name"]')?.getAttribute("content") ||
      "";
    const bodyText = norm(document.body?.innerText || "").slice(0, 6000);

    const atMatch = ogTitle.match(/^(.+?)\s+at\s+([^|-]+)/i);
    if (atMatch) {
      return {
        company: norm(atMatch[2]),
        role: norm(atMatch[1]),
        location: "",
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
      return {
        role: h1 || parts[0],
        company: ogSite || parts[parts.length - 1],
        location: "",
        salary: "",
        url: rawUrl,
        descriptionText: bodyText,
        site: "meta",
      };
    }

    return {
      company: ogSite || titleCase(host.replace(/^www\./, "").split(".")[0] || ""),
      role: h1 || ogTitle,
      location: "",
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
    const haystack = `${job?.role || ""} ${job?.descriptionText || ""}`.toLowerCase();
    const titleLower = String(job?.role || "").toLowerCase();

    const matchedSkills = [];
    for (const skill of skills) {
      if (keywordMatches(skill, haystack)) {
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
        const hits = tokens.filter((t) => keywordMatches(t, titleLower)).length;
        score += Math.round(Math.min(1, hits / Math.min(tokens.length, 2)) * 25);
      }
    }

    // Find notable keywords in the JD that aren't in the user's profile yet.
    const profileSkillLower = new Set(skills.map((s) => s.toLowerCase()));
    const missingKeywords = [];
    for (const kw of COMMON_TECH_KEYWORDS) {
      if (profileSkillLower.has(kw.toLowerCase())) continue;
      if (keywordMatches(kw, haystack)) {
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

  globalThis.JobTrackerShared = {
    extractJobFromPage,
    scoreJobWithProfile,
    cleanText,
    firstText,
    titleCaseSlug,
  };
})();
