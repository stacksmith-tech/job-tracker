import { afterEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { revalidatePath } from "next/cache";
import { NextRequest } from "next/server";
import { updateApplication } from "@/app/actions/applications";
import {
  changePasswordAction,
  sendResetEmailForCurrentUserAction,
} from "@/app/actions/auth";
import { saveDiscoveredJob } from "@/app/actions/discover";
import { importJobFromUrl } from "@/app/actions/import-url";
import { extensionCorsHeaders, isAllowedExtensionOrigin } from "@/lib/api-token";
import { toDateInputValue } from "@/lib/application-status";
import { applicationsCsvHeaders } from "@/lib/applications-csv";
import { sanitizeNextPath } from "@/lib/auth-validation";
import { csvField, neutralizeCsvFormula, parseCsv, toCsv } from "@/lib/csv";
import { prisma } from "@/lib/db";
import { resolveAppOriginFrom } from "@/lib/email";
import { normalizeUrlKey, rankDiscoveredJobs, type DiscoveredJob } from "@/lib/job-matcher";
import {
  fetchJobFromUrl,
  isPrivateOrReservedIp,
  isSafePublicHttpUrl,
} from "@/lib/job-url-import";
import {
  checkRateLimit,
  getClientIpFromHeaders,
  resetRateLimits,
} from "@/lib/rate-limit";
import { resumeDownloadHeaders } from "@/lib/resume-storage";
import { extractDocxText, ResumeTextError } from "@/lib/resume-text";
import { proxy } from "@/proxy";

describe("SSRF URL & IP validation (lib/job-url-import)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("blocks private, loopback, link-local, CGNAT, IPv6, credentials, and internal hosts", () => {
    const blocked = [
      "http://localhost/admin",
      "http://sub.localhost/admin",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://host.local/secret",
      "http://metadata/latest",
      "http://0.0.0.0/",
      "http://127.0.0.1/",
      "http://0x7f000001/",
      "http://10.0.0.5/",
      "http://100.64.0.1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://172.16.0.1/",
      "http://192.168.1.1/",
      "http://224.0.0.1/",
      "http://[::1]/",
      "http://[::]/",
      "http://[fc00::1]/",
      "http://[fd12:3456::1]/",
      "http://[fe80::1]/",
      "http://[::ffff:127.0.0.1]/",
      "http://[::ffff:169.254.169.254]/",
      "https://user:pass@boards.greenhouse.io/stripe/jobs/1",
      "javascript:alert(1)",
      "file:///etc/passwd",
    ];
    for (const url of blocked) {
      expect(isSafePublicHttpUrl(url), `expected blocked: ${url}`).toBeNull();
    }

    expect(
      isSafePublicHttpUrl("https://boards.greenhouse.io/stripe/jobs/12345")
    ).not.toBeNull();
    expect(isSafePublicHttpUrl("https://93.184.216.34/jobs/1")).not.toBeNull();
  });

  it("classifies private/reserved vs public IPv4 and IPv6 addresses", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("100.100.100.200")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:7f00:1")).toBe(true);
    expect(isPrivateOrReservedIp("64:ff9b::169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1%eth0")).toBe(true);
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
    expect(isPrivateOrReservedIp("2606:4700:4700::1111")).toBe(false);
  });

  it("blocks redirects to internal/metadata endpoints during HTML fetch", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      })
    );

    const result = await fetchJobFromUrl("https://93.184.216.34/jobs/123");
    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.redirect).toBe("manual");
  });

  it("rejects non-HTML content types during HTML fetch", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("binary-content", {
        status: 200,
        headers: { "content-type": "application/octet-stream" },
      })
    );

    const result = await fetchJobFromUrl("https://93.184.216.34/archive.bin");
    expect(result).toBeNull();
  });
});

describe("password reset origin resolution (lib/email)", () => {
  it("prefers trusted env vars over attacker-supplied request headers", () => {
    const spoofedHeaders = new Headers({
      origin: "https://evil.example",
      host: "evil.example",
      "x-forwarded-host": "evil.example",
    });

    expect(
      resolveAppOriginFrom({
        env: { APP_URL: "https://tracker.example.com/" },
        headers: spoofedHeaders,
      })
    ).toBe("https://tracker.example.com");

    expect(
      resolveAppOriginFrom({
        env: { VERCEL_PROJECT_PRODUCTION_URL: "job-tracker.vercel.app" },
        headers: spoofedHeaders,
      })
    ).toBe("https://job-tracker.vercel.app");
  });

  it("ignores mismatched Origin headers and malformed Host headers", () => {
    expect(
      resolveAppOriginFrom({
        env: {},
        headers: new Headers({
          host: "localhost:3000",
          origin: "https://evil.example",
        }),
      })
    ).toBe("http://localhost:3000");

    expect(
      resolveAppOriginFrom({
        env: {},
        headers: new Headers({
          host: "evil.example/phish",
          origin: "https://evil.example",
        }),
      })
    ).toBe("http://localhost:3000");

    expect(
      resolveAppOriginFrom({
        env: {},
        headers: new Headers({
          host: "app.mycompany.com",
          "x-forwarded-proto": "https",
        }),
      })
    ).toBe("https://app.mycompany.com");
  });
});

describe("auth redirect sanitization & rate limiter", () => {
  afterEach(() => {
    resetRateLimits();
  });

  it("blocks auth subpaths, backslashes, and control characters in next", () => {
    expect(sanitizeNextPath("/sign-in/callback")).toBe("/applications");
    expect(sanitizeNextPath("/reset-password/123")).toBe("/applications");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/applications");
    expect(sanitizeNextPath("/applications\\foo")).toBe("/applications");
    expect(sanitizeNextPath("/applications\r\nSet-Cookie: a=1")).toBe("/applications");
    expect(sanitizeNextPath("/applications/radar?tab=due#top")).toBe(
      "/applications/radar?tab=due#top"
    );
  });

  it("enforces sliding-window rate limits and extracts client IP safely", () => {
    const t0 = 1_700_000_000_000;
    expect(checkRateLimit("k", { limit: 2, windowMs: 10_000, now: t0 }).allowed).toBe(true);
    expect(checkRateLimit("k", { limit: 2, windowMs: 10_000, now: t0 + 100 }).allowed).toBe(true);
    const blocked = checkRateLimit("k", { limit: 2, windowMs: 10_000, now: t0 + 200 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(9);

    // Window expired
    expect(checkRateLimit("k", { limit: 2, windowMs: 10_000, now: t0 + 10_001 }).allowed).toBe(
      true
    );

    expect(
      getClientIpFromHeaders(new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }))
    ).toBe("203.0.113.5");
    expect(getClientIpFromHeaders(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe(
      "198.51.100.2"
    );
  });
});

describe("extension CORS & download header hygiene", () => {
  it("allows extension and localhost origins and omits wildcard for untrusted origins", () => {
    const extReq = new Request("https://app.example/api/extension/profile", {
      headers: { origin: "chrome-extension://abcdefghijklmnop" },
    });
    const extHeaders = extensionCorsHeaders(extReq);
    expect(extHeaders["Access-Control-Allow-Origin"]).toBe(
      "chrome-extension://abcdefghijklmnop"
    );
    expect(extHeaders.Vary).toBe("Origin");
    expect(extHeaders["X-Content-Type-Options"]).toBe("nosniff");

    const evilReq = new Request("https://app.example/api/extension/profile", {
      headers: { origin: "https://evil.example" },
    });
    const evilHeaders = extensionCorsHeaders(evilReq);
    expect(evilHeaders["Access-Control-Allow-Origin"]).toBeUndefined();

    expect(isAllowedExtensionOrigin("http://localhost:80@evil.example")).toBe(false);
    expect(isAllowedExtensionOrigin("http://localhost:3000")).toBe(true);
    expect(applicationsCsvHeaders("apps.csv")["X-Content-Type-Options"]).toBe("nosniff");
  });

  it("produces ASCII-safe RFC 5987 headers for Unicode and control-char resume filenames", () => {
    const { asciiName, contentDisposition } = resumeDownloadHeaders(
      'Résumé—João\r\n"2026".pdf',
      "application/pdf"
    );
    expect(asciiName).toMatch(/^[\x20-\x7e]+\.pdf$/);
    expect(contentDisposition).toContain(`filename="${asciiName}"`);
    expect(contentDisposition).toContain("filename*=UTF-8''");

    // Must not throw TypeError (ByteString error) when passed to Fetch Headers
    const headers = new Headers({
      "Content-Disposition": contentDisposition,
      "X-Resume-Filename": asciiName,
    });
    expect(headers.get("X-Resume-Filename")).toBe(asciiName);
  });

  it("blocks oversized decompressed .docx XML (zip-bomb protection)", async () => {
    const zip = new JSZip();
    const hugeXml = `<w:document><w:body><w:p><w:r><w:t>${"A".repeat(
      11 * 1024 * 1024
    )}</w:t></w:r></w:p></w:body></w:document>`;
    zip.file("word/document.xml", hugeXml);
    const compressed = Buffer.from(
      await zip.generateAsync({
        type: "uint8array",
        compression: "DEFLATE",
        compressionOptions: { level: 9 },
      })
    );
    // Compressed payload is tiny (< 50 KB) yet expands > 10 MB
    expect(compressed.length).toBeLessThan(50 * 1024);
    await expect(extractDocxText(compressed)).rejects.toBeInstanceOf(
      ResumeTextError
    );
  });
});

describe("proxy security headers", () => {
  it("sets strict headers and no-referrer on /reset-password", () => {
    const resetRes = proxy(
      new NextRequest("https://app.example/reset-password?token=secret123")
    );
    expect(resetRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(resetRes.headers.get("X-Frame-Options")).toBe("DENY");
    expect(resetRes.headers.get("Referrer-Policy")).toBe("no-referrer");

    const redirectRes = proxy(new NextRequest("https://app.example/applications"));
    expect(redirectRes.status).toBe(307);
    expect(redirectRes.headers.get("X-Frame-Options")).toBe("DENY");
    expect(redirectRes.headers.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin"
    );
  });
});

describe("job URL deduplication and NaN-safe sorting", () => {
  it("preserves job-id query parameters while stripping tracking params", () => {
    const indeed1 = normalizeUrlKey(
      "https://www.indeed.com/viewjob?jk=abc123&utm_source=email"
    );
    const indeed2 = normalizeUrlKey(
      "https://www.indeed.com/viewjob?jk=def456&utm_source=email"
    );
    const indeed1Dup = normalizeUrlKey(
      "https://www.indeed.com/viewjob?utm_medium=cpc&jk=abc123"
    );
    expect(indeed1).not.toBe(indeed2);
    expect(indeed1).toBe(indeed1Dup);

    const gh1 = normalizeUrlKey("https://company.com/careers?gh_jid=101");
    const gh2 = normalizeUrlKey("https://company.com/careers?gh_jid=202");
    expect(gh1).not.toBe(gh2);
  });

  it("handles invalid publishedAt dates without breaking sort order", () => {
    const base: DiscoveredJob = {
      externalId: "a",
      source: "remotive",
      company: "Acme",
      role: "Engineer",
      url: "https://acme.example/1",
      location: "Remote",
      remote: true,
      salary: null,
      tags: [],
      snippet: "",
      searchText: "",
      publishedAt: "not-a-date",
    };
    const newer: DiscoveredJob = {
      ...base,
      externalId: "b",
      url: "https://acme.example/2",
      publishedAt: "2026-11-20T00:00:00.000Z",
    };
    const ranked = rankDiscoveredJobs([base, newer], null, [], { sort: "newest" });
    expect(ranked[0]?.externalId).toBe("b");
    expect(ranked[1]?.externalId).toBe("a");
  });
});

describe("CSV formula injection neutralization (lib/csv)", () => {
  it("prefixes spreadsheet formula triggers including after leading spaces", () => {
    expect(neutralizeCsvFormula("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(neutralizeCsvFormula("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(neutralizeCsvFormula("-2+3+cmd|' /C calc'!A0")).toBe("'-2+3+cmd|' /C calc'!A0");
    expect(neutralizeCsvFormula("@SUM(1+1)*cmd|' /C calc'!A0")).toBe(
      "'@SUM(1+1)*cmd|' /C calc'!A0"
    );
    expect(neutralizeCsvFormula("\t=1+1")).toBe("'\t=1+1");
    expect(neutralizeCsvFormula("\r=1+1")).toBe("'\r=1+1");
    expect(neutralizeCsvFormula("   =HYPERLINK(\"https://evil.example\")")).toBe(
      "'   =HYPERLINK(\"https://evil.example\")"
    );
  });

  it("preserves plain negative numbers and benign cell values", () => {
    expect(neutralizeCsvFormula("-10")).toBe("-10");
    expect(neutralizeCsvFormula("-42.5")).toBe("-42.5");
    expect(neutralizeCsvFormula("  -7")).toBe("  -7");
    expect(neutralizeCsvFormula("$180k - $210k")).toBe("$180k - $210k");
    expect(neutralizeCsvFormula("https://example.com/jobs/1")).toBe(
      "https://example.com/jobs/1"
    );
    expect(csvField("=1+1,foo")).toBe("\"'=1+1,foo\"");

    const parsed = parseCsv(toCsv([["company", "notes"], ["=EvilCo", "-10"]]));
    expect(parsed[1]).toEqual(["'=EvilCo", "-10"]);
  });
});

describe("UTC date input formatting (lib/application-status)", () => {
  it("formats UTC dates without Western-hemisphere rollback", () => {
    expect(toDateInputValue(new Date("2026-04-01T00:00:00.000Z"))).toBe("2026-04-01");
    expect(toDateInputValue(new Date("2026-04-01T12:00:00.000Z"))).toBe("2026-04-01");
    expect(toDateInputValue(new Date("2026-04-01T23:59:59.000Z"))).toBe("2026-04-01");
    expect(toDateInputValue(null)).toBe("");
  });
});

describe("action-level rate limiting", () => {
  afterEach(() => {
    resetRateLimits();
    vi.restoreAllMocks();
  });

  it("rate limits importJobFromUrl after 20 attempts per 5 minutes", async () => {
    for (let i = 0; i < 20; i += 1) {
      const res = await importJobFromUrl("http://localhost/private");
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/valid public/i);
      }
    }
    const blocked = await importJobFromUrl("https://boards.greenhouse.io/stripe/jobs/1");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error).toMatch(/too many/i);
    }
  });

  it("rate limits sendResetEmailForCurrentUserAction after 5 attempts per 15 minutes", async () => {
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue(null);

    for (let i = 0; i < 5; i += 1) {
      const res = await sendResetEmailForCurrentUserAction();
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/account not found/i);
      }
    }
    const blocked = await sendResetEmailForCurrentUserAction();
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error).toMatch(/too many/i);
    }
  });

  it("rate limits changePasswordAction after 10 attempts per 15 minutes", async () => {
    const emptyForm = new FormData();
    for (let i = 0; i < 10; i += 1) {
      const res = await changePasswordAction({}, emptyForm);
      expect(res.fieldErrors?.currentPassword).toBeTruthy();
    }
    const blocked = await changePasswordAction({}, emptyForm);
    expect(blocked.error).toMatch(/too many/i);
  });
});

describe("edit-form automation, UTC noon appliedAt, and discover saves", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stores appliedAt at UTC noon, preserves omitted notes, automates followUpAt on status change, and revalidates analytics", async () => {
    vi.spyOn(prisma.application, "findFirst").mockResolvedValueOnce({
      id: "app_edit_1",
      status: "WISHLIST",
      appliedAt: null,
      followUpAt: null,
      notes: "Existing legacy note",
    } as never);
    const updateSpy = vi
      .spyOn(prisma.application, "update")
      .mockResolvedValueOnce({ id: "app_edit_1" } as never);

    const form = new FormData();
    form.set("company", "Acme");
    form.set("role", "Engineer");
    form.set("status", "APPLIED");
    form.set("appliedAt", "2026-04-01");
    // Intentionally omit "notes" to confirm existing notes are preserved.

    await expect(updateApplication("app_edit_1", {}, form)).rejects.toThrow(
      "NEXT_REDIRECT"
    );

    expect(updateSpy).toHaveBeenCalledTimes(1);
    const updateArg = updateSpy.mock.calls[0]?.[0];
    expect(updateArg?.data.notes).toBe("Existing legacy note");
    expect((updateArg?.data.appliedAt as Date).toISOString()).toBe(
      "2026-04-01T12:00:00.000Z"
    );
    expect(updateArg?.data.followUpAt).toBeInstanceOf(Date);
    expect(revalidatePath).toHaveBeenCalledWith("/applications/analytics");
  });

  it("saveDiscoveredJob attaches default resume, creates timeline ApplicationNote, and revalidates analytics", async () => {
    vi.spyOn(prisma.application, "findMany").mockResolvedValueOnce([]);
    vi.spyOn(prisma.resume, "findFirst").mockResolvedValueOnce({
      id: "res_default",
    } as never);
    const createAppSpy = vi
      .spyOn(prisma.application, "create")
      .mockResolvedValueOnce({ id: "app_disc_1" } as never);
    const createNoteSpy = vi
      .spyOn(prisma.applicationNote, "create")
      .mockResolvedValueOnce({ id: "note_1" } as never);

    const res = await saveDiscoveredJob({
      company: "Linear",
      role: "Staff Engineer",
      url: "https://linear.app/careers/staff",
      status: "APPLIED",
      note: "92% match — TypeScript, React",
    });

    expect(res).toEqual({ ok: true, id: "app_disc_1", alreadyExists: false });
    expect(createAppSpy.mock.calls[0]?.[0]?.data).toMatchObject({
      resumeId: "res_default",
      notes: null,
    });
    expect(createNoteSpy).toHaveBeenCalledWith({
      data: {
        applicationId: "app_disc_1",
        userId: "user_A",
        body: "92% match — TypeScript, React",
      },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/applications/analytics");
  });
});
