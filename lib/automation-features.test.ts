import { beforeEach, describe, expect, it } from "vitest";
import {
  createExtensionToken,
  revokeExtensionToken,
} from "@/app/actions/api-tokens";
import {
  addWatchedCompany,
  removeWatchedCompany,
} from "@/app/actions/watchlist";
import {
  GET as getExtApps,
  PATCH as patchExtApps,
  POST as postExtApps,
} from "@/app/api/extension/applications/route";
import { GET as getExtProfile } from "@/app/api/extension/profile/route";
import { GET as getExtResume } from "@/app/api/extension/resume/route";
import { authenticateApiToken } from "@/lib/api-token";
import { prisma } from "@/lib/db";
import {
  isSafePublicHttpUrl,
  parseJobPostingHtml,
} from "@/lib/job-url-import";
import { resetRateLimits } from "@/lib/rate-limit";
import { mockUserId } from "../vitest.setup";

const USER_A = "user_A";
const USER_B = "user_B";

describe("paste-URL auto-import parsing & SSRF guard", () => {
  it("blocks localhost and private network URLs", () => {
    expect(isSafePublicHttpUrl("http://localhost:3000/secret")).toBeNull();
    expect(isSafePublicHttpUrl("http://127.0.0.1/admin")).toBeNull();
    expect(isSafePublicHttpUrl("http://169.254.169.254/latest/meta-data")).toBeNull();
    expect(isSafePublicHttpUrl("http://192.168.1.5/jobs")).toBeNull();
    expect(isSafePublicHttpUrl("file:///etc/passwd")).toBeNull();
    expect(
      isSafePublicHttpUrl("https://boards.greenhouse.io/stripe/jobs/12345")
    ).not.toBeNull();
  });

  it("extracts company, role, location, and description from JSON-LD JobPosting", () => {
    const html = `
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "JobPosting",
              "title": "Senior Backend Engineer",
              "hiringOrganization": { "@type": "Organization", "name": "Linear" },
              "jobLocation": {
                "@type": "Place",
                "address": { "addressLocality": "San Francisco", "addressRegion": "CA" }
              },
              "description": "<p>Build fast <b>TypeScript</b> and <b>PostgreSQL</b> sync engines.</p>"
            }
          </script>
        </head>
      </html>
    `;

    const parsed = parseJobPostingHtml(html, "https://linear.app/careers/backend");
    expect(parsed).not.toBeNull();
    expect(parsed?.company).toBe("Linear");
    expect(parsed?.role).toBe("Senior Backend Engineer");
    expect(parsed?.location).toBe("San Francisco, CA");
    expect(parsed?.source).toBe("json-ld");
    expect(parsed?.descriptionText).toContain("TypeScript");
  });

  it("falls back to OpenGraph / title parsing", () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Staff Platform Engineer at Vercel" />
          <meta property="og:description" content="Next.js and Node.js infrastructure." />
        </head>
      </html>
    `;
    const parsed = parseJobPostingHtml(html, "https://vercel.com/careers/1");
    expect(parsed?.company).toBe("Vercel");
    expect(parsed?.role).toBe("Staff Platform Engineer");
    expect(parsed?.source).toBe("meta");
  });
});

describe("saved company watchlists isolation", () => {
  beforeEach(() => {
    mockUserId.mockImplementation(async () => USER_A);
  });

  it("adds and removes watched companies strictly per user", async () => {
    const added = await addWatchedCompany("Stripe", {
      skipProbe: true,
      ats: "greenhouse",
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.company.slug).toBe("stripe");
    expect(added.company.ats).toBe("greenhouse");

    // User B cannot delete User A's watched company.
    mockUserId.mockImplementation(async () => USER_B);
    await removeWatchedCompany(added.company.id);
    expect(await prisma.watchedCompany.count({ where: { userId: USER_A } })).toBe(1);

    mockUserId.mockImplementation(async () => USER_A);
    await removeWatchedCompany(added.company.id);
    expect(await prisma.watchedCompany.count({ where: { userId: USER_A } })).toBe(0);
  });
});

describe("chrome extension API tokens & endpoints", () => {
  beforeEach(() => {
    resetRateLimits();
    mockUserId.mockImplementation(async () => USER_A);
  });

  it("issues bearer tokens, serves profile, saves applications, and revokes cleanly", async () => {
    await prisma.profile.create({
      data: {
        userId: USER_A,
        fullName: "Ada Lovelace",
        email: "ada@example.com",
        phone: "555-0100",
        githubUrl: "https://github.com/ada",
        skills: ["TypeScript", "Go"],
      },
    });

    const created = await createExtensionToken("Work Chrome");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.token).toMatch(/^jt_ext_/);

    // Reject missing/bad token
    const unauthRes = await getExtProfile(
      new Request("http://localhost:3000/api/extension/profile")
    );
    expect(unauthRes.status).toBe(401);

    // Authenticate valid token & read profile
    const authHeaders = { Authorization: `Bearer ${created.token}` };
    const profileRes = await getExtProfile(
      new Request("http://localhost:3000/api/extension/profile", {
        headers: authHeaders,
      })
    );
    expect(profileRes.status).toBe(200);
    const profileJson = (await profileRes.json()) as {
      profile: { firstName: string; lastName: string; email: string };
    };
    expect(profileJson.profile.firstName).toBe("Ada");
    expect(profileJson.profile.lastName).toBe("Lovelace");
    expect(profileJson.profile.email).toBe("ada@example.com");

    // Save job via extension POST
    const postRes = await postExtApps(
      new Request("http://localhost:3000/api/extension/applications", {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          company: "Figma",
          role: "Product Engineer",
          url: "https://boards.greenhouse.io/figma/jobs/999",
          status: "APPLIED",
        }),
      })
    );
    expect(postRes.status).toBe(201);
    const postJson = (await postRes.json()) as { ok: boolean; id: string; alreadyExists: boolean };
    expect(postJson.ok).toBe(true);
    expect(postJson.alreadyExists).toBe(false);

    // Check tracked via extension GET (both URL and company+role fallback)
    const checkRes = await getExtApps(
      new Request(
        "http://localhost:3000/api/extension/applications?url=https://boards.greenhouse.io/figma/jobs/999",
        { headers: authHeaders }
      )
    );
    const checkJson = (await checkRes.json()) as { tracked: boolean; status: string };
    expect(checkJson.tracked).toBe(true);
    expect(checkJson.status).toBe("APPLIED");

    const checkPairRes = await getExtApps(
      new Request(
        "http://localhost:3000/api/extension/applications?company=Figma&role=Product+Engineer",
        { headers: authHeaders }
      )
    );
    const checkPairJson = (await checkPairRes.json()) as {
      tracked: boolean;
      applicationId: string;
    };
    expect(checkPairJson.tracked).toBe(true);
    expect(checkPairJson.applicationId).toBe(postJson.id);

    // Update status & notes via extension PATCH
    const patchRes = await patchExtApps(
      new Request("http://localhost:3000/api/extension/applications", {
        method: "PATCH",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          id: postJson.id,
          status: "INTERVIEW",
          notes: "Recruiter screen scheduled",
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as {
      ok: boolean;
      status: string;
      notes: string;
    };
    expect(patchJson.ok).toBe(true);
    expect(patchJson.status).toBe("INTERVIEW");
    expect(patchJson.notes).toBe("Recruiter screen scheduled");

    // Extension resume endpoint returns 401 without token and 404 when no resume uploaded
    const unauthResume = await getExtResume(
      new Request("http://localhost:3000/api/extension/resume")
    );
    expect(unauthResume.status).toBe(401);
    const missingResume = await getExtResume(
      new Request("http://localhost:3000/api/extension/resume", {
        headers: authHeaders,
      })
    );
    expect(missingResume.status).toBe(404);

    // User B cannot revoke User A's token
    mockUserId.mockImplementation(async () => USER_B);
    await revokeExtensionToken(created.record.id);
    expect(
      await authenticateApiToken(
        new Request("http://localhost:3000/api/extension/profile", {
          headers: authHeaders,
        })
      )
    ).toBe(USER_A);

    // User A revokes token -> immediately invalid
    mockUserId.mockImplementation(async () => USER_A);
    await revokeExtensionToken(created.record.id);
    expect(
      await authenticateApiToken(
        new Request("http://localhost:3000/api/extension/profile", {
          headers: authHeaders,
        })
      )
    ).toBeNull();
  });

  it("persists resumeId (default, explicit, ownership-checked, cleared) and ApplicationNote timeline entries across POST, PATCH, and GET", async () => {
    const defaultResumeA = await prisma.resume.create({
      data: {
        userId: USER_A,
        label: "Default SWE",
        isDefault: true,
        fileName: "ada-default.pdf",
        storedName: "ada-default-stored.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024,
      },
    });
    const mlResumeA = await prisma.resume.create({
      data: {
        userId: USER_A,
        label: "ML Focus",
        isDefault: false,
        fileName: "ada-ml.pdf",
        storedName: "ada-ml-stored.pdf",
        mimeType: "application/pdf",
        sizeBytes: 2048,
      },
    });
    const resumeB = await prisma.resume.create({
      data: {
        userId: USER_B,
        label: "User B Resume",
        isDefault: true,
        fileName: "bob.pdf",
        storedName: "bob-stored.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024,
      },
    });

    const tokenRes = await createExtensionToken("Sync Test Chrome");
    expect(tokenRes.ok).toBe(true);
    if (!tokenRes.ok) return;
    const authHeaders = {
      Authorization: `Bearer ${tokenRes.token}`,
      "Content-Type": "application/json",
    };

    // 1. POST without resumeId credits user's default resume and writes note to ApplicationNote (keeping Application.notes null)
    const postDefaultRes = await postExtApps(
      new Request("http://localhost:3000/api/extension/applications", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          company: "Stripe",
          role: "Backend Engineer",
          url: "https://boards.greenhouse.io/stripe/jobs/1001",
          status: "APPLIED",
          notes: "Referred by Sam",
          location: "San Francisco, CA",
          workMode: "HYBRID",
          salaryRange: "$180k - $220k",
        }),
      })
    );
    expect(postDefaultRes.status).toBe(201);
    const postDefaultJson = (await postDefaultRes.json()) as {
      ok: boolean;
      id: string;
      resumeId: string | null;
    };
    expect(postDefaultJson.resumeId).toBe(defaultResumeA.id);

    const dbApp1 = await prisma.application.findUnique({
      where: { id: postDefaultJson.id },
      include: { timelineNotes: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] } },
    });
    expect(dbApp1?.resumeId).toBe(defaultResumeA.id);
    expect(dbApp1?.notes).toBeNull();
    expect(dbApp1?.timelineNotes).toHaveLength(1);
    expect(dbApp1?.timelineNotes[0]?.body).toBe("Referred by Sam");

    // GET returns latest timeline note + metadata + resumeId
    const getAfterPost = await getExtApps(
      new Request(
        "http://localhost:3000/api/extension/applications?url=https://boards.greenhouse.io/stripe/jobs/1001",
        { headers: { Authorization: `Bearer ${tokenRes.token}` } }
      )
    );
    expect(getAfterPost.status).toBe(200);
    const getAfterPostJson = (await getAfterPost.json()) as {
      tracked: boolean;
      notes: string;
      resumeId: string | null;
      location: string | null;
      workMode: string | null;
      salaryRange: string | null;
    };
    expect(getAfterPostJson.tracked).toBe(true);
    expect(getAfterPostJson.notes).toBe("Referred by Sam");
    expect(getAfterPostJson.resumeId).toBe(defaultResumeA.id);
    expect(getAfterPostJson.location).toBe("San Francisco, CA");
    expect(getAfterPostJson.workMode).toBe("HYBRID");
    expect(getAfterPostJson.salaryRange).toBe("$180k - $220k");

    // 2. PATCH with identical note does NOT duplicate ApplicationNote; PATCH with new note creates a new timeline entry
    const patchSameNote = await patchExtApps(
      new Request("http://localhost:3000/api/extension/applications", {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({
          id: postDefaultJson.id,
          status: "INTERVIEW",
          notes: "Referred by Sam",
        }),
      })
    );
    expect(patchSameNote.status).toBe(200);
    expect(
      await prisma.applicationNote.count({ where: { applicationId: postDefaultJson.id } })
    ).toBe(1);

    const patchNewNoteAndMeta = await patchExtApps(
      new Request("http://localhost:3000/api/extension/applications", {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({
          id: postDefaultJson.id,
          notes: "Tech screen scheduled for Tuesday",
          resumeId: mlResumeA.id,
          location: "New York, NY",
          workMode: "REMOTE",
          salaryRange: "$195k - $235k",
        }),
      })
    );
    expect(patchNewNoteAndMeta.status).toBe(200);
    const patchNewJson = (await patchNewNoteAndMeta.json()) as {
      ok: boolean;
      notes: string;
      resumeId: string | null;
      location: string | null;
      workMode: string | null;
      salaryRange: string | null;
    };
    expect(patchNewJson.notes).toBe("Tech screen scheduled for Tuesday");
    expect(patchNewJson.resumeId).toBe(mlResumeA.id);
    expect(patchNewJson.location).toBe("New York, NY");
    expect(patchNewJson.workMode).toBe("REMOTE");
    expect(patchNewJson.salaryRange).toBe("$195k - $235k");

    const dbApp1AfterPatch = await prisma.application.findUnique({
      where: { id: postDefaultJson.id },
      include: { timelineNotes: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] } },
    });
    expect(dbApp1AfterPatch?.notes).toBeNull();
    expect(dbApp1AfterPatch?.resumeId).toBe(mlResumeA.id);
    expect(dbApp1AfterPatch?.timelineNotes).toHaveLength(2);
    expect(dbApp1AfterPatch?.timelineNotes[0]?.body).toBe(
      "Tech screen scheduled for Tuesday"
    );

    // GET returns the latest timeline note after PATCH
    const getAfterPatch = await getExtApps(
      new Request(
        "http://localhost:3000/api/extension/applications?url=https://boards.greenhouse.io/stripe/jobs/1001",
        { headers: { Authorization: `Bearer ${tokenRes.token}` } }
      )
    );
    const getAfterPatchJson = (await getAfterPatch.json()) as {
      notes: string;
      resumeId: string | null;
    };
    expect(getAfterPatchJson.notes).toBe("Tech screen scheduled for Tuesday");
    expect(getAfterPatchJson.resumeId).toBe(mlResumeA.id);

    // 3. PATCH rejects another user's resumeId and allows clearing resumeId with null
    const patchForeignResume = await patchExtApps(
      new Request("http://localhost:3000/api/extension/applications", {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({
          id: postDefaultJson.id,
          resumeId: resumeB.id,
        }),
      })
    );
    expect(patchForeignResume.status).toBe(400);

    const patchClearResume = await patchExtApps(
      new Request("http://localhost:3000/api/extension/applications", {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({
          id: postDefaultJson.id,
          resumeId: null,
        }),
      })
    );
    expect(patchClearResume.status).toBe(200);
    const clearedJson = (await patchClearResume.json()) as { resumeId: string | null };
    expect(clearedJson.resumeId).toBeNull();

    // 4. POST with explicit owned resumeId attaches that resume; POST with another user's resumeId does NOT attach it
    const postExplicitOwned = await postExtApps(
      new Request("http://localhost:3000/api/extension/applications", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          company: "OpenAI",
          role: "ML Engineer",
          url: "https://jobs.ashbyhq.com/openai/123",
          status: "WISHLIST",
          resumeId: mlResumeA.id,
        }),
      })
    );
    expect(postExplicitOwned.status).toBe(201);
    const postExplicitJson = (await postExplicitOwned.json()) as {
      id: string;
      resumeId: string | null;
    };
    expect(postExplicitJson.resumeId).toBe(mlResumeA.id);

    const postForeignResume = await postExtApps(
      new Request("http://localhost:3000/api/extension/applications", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          company: "Anthropic",
          role: "Research Engineer",
          url: "https://boards.greenhouse.io/anthropic/jobs/456",
          status: "WISHLIST",
          resumeId: resumeB.id,
        }),
      })
    );
    expect(postForeignResume.status).toBe(201);
    const postForeignJson = (await postForeignResume.json()) as {
      id: string;
      resumeId: string | null;
    };
    expect(postForeignJson.resumeId).toBeNull();
  });

  it("rate limits extension POST/PATCH writes per user with 429 and CORS headers", async () => {
    const tokenRes = await createExtensionToken("Rate Limit Chrome");
    expect(tokenRes.ok).toBe(true);
    if (!tokenRes.ok) return;

    const headers = {
      Authorization: `Bearer ${tokenRes.token}`,
      "Content-Type": "application/json",
      Origin: "chrome-extension://abcdefghijklmnop",
    };

    // Exhaust 60 requests in the 60s window
    for (let i = 0; i < 60; i += 1) {
      const res = await postExtApps(
        new Request("http://localhost:3000/api/extension/applications", {
          method: "POST",
          headers,
          body: JSON.stringify({ company: "", role: "" }),
        })
      );
      expect(res.status).toBe(400);
    }

    const limitedRes = await postExtApps(
      new Request("http://localhost:3000/api/extension/applications", {
        method: "POST",
        headers,
        body: JSON.stringify({
          company: "Vercel",
          role: "Engineer",
        }),
      })
    );
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get("Access-Control-Allow-Origin")).toBe(
      "chrome-extension://abcdefghijklmnop"
    );
    expect(limitedRes.headers.get("Retry-After")).toBeTruthy();
  });
});
