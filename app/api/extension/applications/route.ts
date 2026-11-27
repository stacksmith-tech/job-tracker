import { ApplicationStatus, WorkMode } from "@prisma/client";
import { NextResponse } from "next/server";
import {
  authenticateApiToken,
  extensionCorsHeaders,
} from "@/lib/api-token";
import {
  createApplicationRecord,
  updateApplicationStatusRecord,
} from "@/lib/applications-store";
import { prisma } from "@/lib/db";
import {
  normalizeCompanyRoleKey,
  normalizeUrlKey,
} from "@/lib/job-matcher";
import { postingUrl } from "@/lib/job-url";
import { checkRateLimit } from "@/lib/rate-limit";
import { getDefaultResume, getResumeForUser } from "@/lib/resumes";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = new Set<string>(Object.values(ApplicationStatus));
const ALLOWED_WORK_MODES = new Set<string>(Object.values(WorkMode));
const MAX_LOCATION_LENGTH = 120;
const MAX_SALARY_RANGE_LENGTH = 80;
const MAX_RESUME_ID_LENGTH = 64;
const EXTENSION_WRITE_RATE_LIMIT = 60;
const EXTENSION_WRITE_WINDOW_MS = 60_000;

function enforceWriteRateLimit(userId: string, headers: HeadersInit) {
  const rate = checkRateLimit(`extension:applications:write:${userId}`, {
    limit: EXTENSION_WRITE_RATE_LIMIT,
    windowMs: EXTENSION_WRITE_WINDOW_MS,
  });
  if (!rate.allowed) {
    const resHeaders = new Headers(headers);
    resHeaders.set("Retry-After", String(rate.retryAfterSeconds));
    return NextResponse.json(
      { error: "Too many requests. Please try again shortly." },
      { status: 429, headers: resHeaders }
    );
  }
  return null;
}

function parseOptionalResumeId(
  value: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return { ok: false, error: "Invalid resumeId." };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (trimmed.length > MAX_RESUME_ID_LENGTH) {
    return { ok: false, error: "Invalid resumeId." };
  }
  return { ok: true, value: trimmed };
}

async function resolveOwnedResumeId(
  userId: string,
  rawResumeId: string | null
): Promise<string | null> {
  if (!rawResumeId) return null;
  const resume = await getResumeForUser(userId, rawResumeId);
  return resume?.id === rawResumeId ? resume.id : null;
}

async function parseJsonObject(
  request: Request
): Promise<Record<string, unknown> | null> {
  try {
    const raw: unknown = await request.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return null;
    }
    return raw as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parseStatus(
  value: unknown,
  fallback: ApplicationStatus = "WISHLIST"
): ApplicationStatus {
  if (typeof value === "string" && ALLOWED_STATUSES.has(value)) {
    return value as ApplicationStatus;
  }
  return fallback;
}

function parseOptionalStringField(
  value: unknown,
  maxLength: number,
  fieldLabel: string
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return { ok: false, error: `Invalid ${fieldLabel}.` };
  }
  const cleaned = value
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
  return { ok: true, value: cleaned || null };
}

function parseOptionalWorkMode(
  value: unknown
): { ok: true; value: WorkMode | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return {
      ok: false,
      error: "Invalid workMode. Expected REMOTE, HYBRID, or ONSITE.",
    };
  }
  const normalized = value.trim().toUpperCase();
  if (!normalized) {
    return { ok: true, value: null };
  }
  if (!ALLOWED_WORK_MODES.has(normalized)) {
    return {
      ok: false,
      error: "Invalid workMode. Expected REMOTE, HYBRID, or ONSITE.",
    };
  }
  return { ok: true, value: normalized as WorkMode };
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: extensionCorsHeaders(request),
  });
}

export async function GET(request: Request) {
  const headers = extensionCorsHeaders(request);
  const userId = await authenticateApiToken(request);
  if (!userId) {
    return NextResponse.json(
      { error: "Invalid or missing API token." },
      { status: 401, headers }
    );
  }

  const { searchParams } = new URL(request.url);
  const targetUrl = normalizeUrlKey(searchParams.get("url"));
  const company = searchParams.get("company")?.trim() ?? "";
  const role = searchParams.get("role")?.trim() ?? "";
  const targetPair =
    company && role ? normalizeCompanyRoleKey(company, role) : "";

  if (!targetUrl && !targetPair) {
    return NextResponse.json({ tracked: false }, { status: 200, headers });
  }

  const apps = await prisma.application.findMany({
    where: { userId, archivedAt: null },
    select: {
      id: true,
      company: true,
      role: true,
      url: true,
      status: true,
      notes: true,
      location: true,
      workMode: true,
      salaryRange: true,
      resumeId: true,
      timelineNotes: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { body: true },
      },
    },
  });

  const found = apps.find((app) => {
    if (targetUrl && normalizeUrlKey(app.url) === targetUrl) return true;
    if (
      targetPair &&
      normalizeCompanyRoleKey(app.company, app.role) === targetPair
    ) {
      return true;
    }
    return false;
  });

  return NextResponse.json(
    found
      ? {
          tracked: true,
          applicationId: found.id,
          status: found.status,
          notes: found.timelineNotes[0]?.body ?? found.notes ?? "",
          location: found.location ?? null,
          workMode: found.workMode ?? null,
          salaryRange: found.salaryRange ?? null,
          resumeId: found.resumeId ?? null,
        }
      : { tracked: false },
    { status: 200, headers }
  );
}

export async function POST(request: Request) {
  const headers = extensionCorsHeaders(request);
  const userId = await authenticateApiToken(request);
  if (!userId) {
    return NextResponse.json(
      { error: "Invalid or missing API token." },
      { status: 401, headers }
    );
  }

  const rateLimited = enforceWriteRateLimit(userId, headers);
  if (rateLimited) return rateLimited;

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers }
    );
  }

  const company =
    typeof body.company === "string" ? body.company.trim().slice(0, 200) : "";
  const role =
    typeof body.role === "string" ? body.role.trim().slice(0, 200) : "";
  const rawUrl =
    typeof body.url === "string" ? body.url.trim().slice(0, 2000) : "";
  const url = rawUrl ? postingUrl(rawUrl) : null;
  if (rawUrl && !url) {
    return NextResponse.json(
      { error: "Job URL must be a valid http:// or https:// URL." },
      { status: 400, headers }
    );
  }
  const notes =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim().slice(0, 2000)
      : null;

  const parsedLocation = parseOptionalStringField(
    body.location,
    MAX_LOCATION_LENGTH,
    "location"
  );
  if (!parsedLocation.ok) {
    return NextResponse.json(
      { error: parsedLocation.error },
      { status: 400, headers }
    );
  }

  const parsedWorkMode = parseOptionalWorkMode(body.workMode);
  if (!parsedWorkMode.ok) {
    return NextResponse.json(
      { error: parsedWorkMode.error },
      { status: 400, headers }
    );
  }

  const parsedSalaryRange = parseOptionalStringField(
    body.salaryRange,
    MAX_SALARY_RANGE_LENGTH,
    "salaryRange"
  );
  if (!parsedSalaryRange.ok) {
    return NextResponse.json(
      { error: parsedSalaryRange.error },
      { status: 400, headers }
    );
  }

  const parsedResumeId =
    body.resumeId !== undefined ? parseOptionalResumeId(body.resumeId) : null;
  if (parsedResumeId && !parsedResumeId.ok) {
    return NextResponse.json(
      { error: parsedResumeId.error },
      { status: 400, headers }
    );
  }

  const status = parseStatus(body.status, "WISHLIST");
  const updateIfExists = body.updateIfExists === true;

  if (!company || !role) {
    return NextResponse.json(
      { error: "Company and role are required." },
      { status: 400, headers }
    );
  }

  const incomingUrlKey = normalizeUrlKey(url);
  const incomingPairKey = normalizeCompanyRoleKey(company, role);

  const existing = await prisma.application.findMany({
    where: { userId, archivedAt: null },
    select: {
      id: true,
      company: true,
      role: true,
      url: true,
      status: true,
      notes: true,
      location: true,
      workMode: true,
      salaryRange: true,
      resumeId: true,
      timelineNotes: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { body: true },
      },
    },
  });

  const duplicate = existing.find((row) => {
    if (incomingUrlKey && normalizeUrlKey(row.url) === incomingUrlKey) {
      return true;
    }
    return normalizeCompanyRoleKey(row.company, row.role) === incomingPairKey;
  });

  if (duplicate) {
    if (updateIfExists) {
      if (duplicate.status !== status) {
        await updateApplicationStatusRecord(userId, duplicate.id, status);
      }
      const patchData: {
        notes?: string | null;
        location?: string | null;
        workMode?: WorkMode | null;
        salaryRange?: string | null;
        resumeId?: string | null;
      } = {};
      let hasTimelineNotes = duplicate.timelineNotes.length > 0;
      const latestNote =
        duplicate.timelineNotes[0]?.body ?? duplicate.notes ?? null;
      if (notes !== null && notes !== latestNote) {
        await prisma.applicationNote.create({
          data: {
            applicationId: duplicate.id,
            userId,
            body: notes,
          },
        });
        hasTimelineNotes = true;
      }
      if (hasTimelineNotes && duplicate.notes !== null) {
        patchData.notes = null;
      }
      if (
        body.location !== undefined &&
        parsedLocation.value !== duplicate.location
      ) {
        patchData.location = parsedLocation.value;
      }
      if (
        body.workMode !== undefined &&
        parsedWorkMode.value !== duplicate.workMode
      ) {
        patchData.workMode = parsedWorkMode.value;
      }
      if (
        body.salaryRange !== undefined &&
        parsedSalaryRange.value !== duplicate.salaryRange
      ) {
        patchData.salaryRange = parsedSalaryRange.value;
      }
      let nextResumeId = duplicate.resumeId;
      if (parsedResumeId && parsedResumeId.ok) {
        if (parsedResumeId.value === null) {
          if (duplicate.resumeId !== null) {
            patchData.resumeId = null;
            nextResumeId = null;
          }
        } else {
          const ownedResumeId = await resolveOwnedResumeId(
            userId,
            parsedResumeId.value
          );
          if (ownedResumeId && ownedResumeId !== duplicate.resumeId) {
            patchData.resumeId = ownedResumeId;
            nextResumeId = ownedResumeId;
          }
        }
      }
      if (Object.keys(patchData).length > 0) {
        await prisma.application.update({
          where: { id: duplicate.id },
          data: patchData,
        });
      }
      return NextResponse.json(
        {
          ok: true,
          id: duplicate.id,
          status,
          resumeId: nextResumeId,
          alreadyExists: true,
          updated: true,
        },
        { status: 200, headers }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        id: duplicate.id,
        status: duplicate.status,
        resumeId: duplicate.resumeId,
        alreadyExists: true,
      },
      { status: 200, headers }
    );
  }

  let resolvedResumeId: string | null;
  if (parsedResumeId && parsedResumeId.ok) {
    resolvedResumeId = parsedResumeId.value
      ? await resolveOwnedResumeId(userId, parsedResumeId.value)
      : null;
  } else {
    resolvedResumeId = (await getDefaultResume(userId))?.id ?? null;
  }

  const created = await createApplicationRecord(userId, {
    company,
    role,
    url,
    notes: null,
    status,
    appliedAt: status === "APPLIED" ? new Date() : null,
    location: parsedLocation.value,
    workMode: parsedWorkMode.value,
    salaryRange: parsedSalaryRange.value,
    resumeId: resolvedResumeId,
  });

  if (notes) {
    await prisma.applicationNote.create({
      data: {
        applicationId: created.id,
        userId,
        body: notes,
      },
    });
  }

  return NextResponse.json(
    {
      ok: true,
      id: created.id,
      status: created.status,
      resumeId: created.resumeId,
      alreadyExists: false,
    },
    { status: 201, headers }
  );
}

export async function PATCH(request: Request) {
  const headers = extensionCorsHeaders(request);
  const userId = await authenticateApiToken(request);
  if (!userId) {
    return NextResponse.json(
      { error: "Invalid or missing API token." },
      { status: 401, headers }
    );
  }

  const rateLimited = enforceWriteRateLimit(userId, headers);
  if (rateLimited) return rateLimited;

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers }
    );
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) {
    return NextResponse.json(
      { error: "Application id is required." },
      { status: 400, headers }
    );
  }

  if (
    body.status !== undefined &&
    (typeof body.status !== "string" || !ALLOWED_STATUSES.has(body.status))
  ) {
    return NextResponse.json(
      { error: "Invalid application status." },
      { status: 400, headers }
    );
  }

  const parsedLocation =
    body.location !== undefined
      ? parseOptionalStringField(
          body.location,
          MAX_LOCATION_LENGTH,
          "location"
        )
      : null;
  if (parsedLocation && !parsedLocation.ok) {
    return NextResponse.json(
      { error: parsedLocation.error },
      { status: 400, headers }
    );
  }

  const parsedWorkMode =
    body.workMode !== undefined ? parseOptionalWorkMode(body.workMode) : null;
  if (parsedWorkMode && !parsedWorkMode.ok) {
    return NextResponse.json(
      { error: parsedWorkMode.error },
      { status: 400, headers }
    );
  }

  const parsedSalaryRange =
    body.salaryRange !== undefined
      ? parseOptionalStringField(
          body.salaryRange,
          MAX_SALARY_RANGE_LENGTH,
          "salaryRange"
        )
      : null;
  if (parsedSalaryRange && !parsedSalaryRange.ok) {
    return NextResponse.json(
      { error: parsedSalaryRange.error },
      { status: 400, headers }
    );
  }

  const parsedResumeId =
    body.resumeId !== undefined ? parseOptionalResumeId(body.resumeId) : null;
  if (parsedResumeId && !parsedResumeId.ok) {
    return NextResponse.json(
      { error: parsedResumeId.error },
      { status: 400, headers }
    );
  }

  let validatedResumeId: string | null | undefined = undefined;
  if (parsedResumeId && parsedResumeId.ok) {
    if (parsedResumeId.value === null) {
      validatedResumeId = null;
    } else {
      const ownedResumeId = await resolveOwnedResumeId(
        userId,
        parsedResumeId.value
      );
      if (!ownedResumeId) {
        return NextResponse.json(
          { error: "Resume not found." },
          { status: 400, headers }
        );
      }
      validatedResumeId = ownedResumeId;
    }
  }

  const existing = await prisma.application.findFirst({
    where: { id, userId, archivedAt: null },
    select: {
      id: true,
      status: true,
      notes: true,
      location: true,
      workMode: true,
      salaryRange: true,
      resumeId: true,
      timelineNotes: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { body: true },
      },
    },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Application not found." },
      { status: 404, headers }
    );
  }

  let nextStatus = existing.status;
  if (typeof body.status === "string" && ALLOWED_STATUSES.has(body.status)) {
    nextStatus = body.status as ApplicationStatus;
    await updateApplicationStatusRecord(userId, existing.id, nextStatus);
  }

  const updateData: {
    notes?: string | null;
    location?: string | null;
    workMode?: WorkMode | null;
    salaryRange?: string | null;
    resumeId?: string | null;
  } = {};

  let hasTimelineNotes = existing.timelineNotes.length > 0;
  const currentLatestNote =
    existing.timelineNotes[0]?.body ?? existing.notes ?? "";
  let nextNotes = currentLatestNote;
  if (typeof body.notes === "string") {
    const trimmed = body.notes.trim().slice(0, 2000);
    if (trimmed && trimmed !== currentLatestNote) {
      await prisma.applicationNote.create({
        data: {
          applicationId: existing.id,
          userId,
          body: trimmed,
        },
      });
      hasTimelineNotes = true;
      nextNotes = trimmed;
      if (existing.notes !== null) {
        updateData.notes = null;
      }
    } else if (!trimmed && !hasTimelineNotes) {
      if (existing.notes !== null) {
        updateData.notes = null;
      }
      nextNotes = "";
    } else if (hasTimelineNotes && existing.notes !== null) {
      updateData.notes = null;
    }
  }

  let nextLocation = existing.location;
  if (parsedLocation && parsedLocation.ok) {
    updateData.location = parsedLocation.value;
    nextLocation = parsedLocation.value;
  }

  let nextWorkMode = existing.workMode;
  if (parsedWorkMode && parsedWorkMode.ok) {
    updateData.workMode = parsedWorkMode.value;
    nextWorkMode = parsedWorkMode.value;
  }

  let nextSalaryRange = existing.salaryRange;
  if (parsedSalaryRange && parsedSalaryRange.ok) {
    updateData.salaryRange = parsedSalaryRange.value;
    nextSalaryRange = parsedSalaryRange.value;
  }

  let nextResumeId = existing.resumeId;
  if (validatedResumeId !== undefined) {
    updateData.resumeId = validatedResumeId;
    nextResumeId = validatedResumeId;
  }

  if (Object.keys(updateData).length > 0) {
    await prisma.application.update({
      where: { id: existing.id },
      data: updateData,
    });
  }

  return NextResponse.json(
    {
      ok: true,
      id: existing.id,
      status: nextStatus,
      notes: nextNotes,
      location: nextLocation,
      workMode: nextWorkMode,
      salaryRange: nextSalaryRange,
      resumeId: nextResumeId,
    },
    { status: 200, headers }
  );
}
