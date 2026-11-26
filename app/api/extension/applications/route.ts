import { ApplicationStatus } from "@prisma/client";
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

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = new Set<string>(Object.values(ApplicationStatus));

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
    },
  });

  const found = apps.find((app) => {
    if (targetUrl && normalizeUrlKey(app.url) === targetUrl) return true;
    if (targetPair && normalizeCompanyRoleKey(app.company, app.role) === targetPair) {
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
          notes: found.notes ?? "",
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
    select: { id: true, company: true, role: true, url: true, status: true, notes: true },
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
      if (notes !== null && notes !== duplicate.notes) {
        await prisma.application.updateMany({
          where: { id: duplicate.id, userId },
          data: { notes },
        });
      }
      return NextResponse.json(
        {
          ok: true,
          id: duplicate.id,
          status,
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
        alreadyExists: true,
      },
      { status: 200, headers }
    );
  }

  const created = await createApplicationRecord(userId, {
    company,
    role,
    url,
    notes,
    status,
    appliedAt: status === "APPLIED" ? new Date() : null,
  });

  return NextResponse.json(
    {
      ok: true,
      id: created.id,
      status: created.status,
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

  const existing = await prisma.application.findFirst({
    where: { id, userId, archivedAt: null },
    select: { id: true, status: true, notes: true },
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

  let nextNotes = existing.notes ?? "";
  if (typeof body.notes === "string") {
    const trimmed = body.notes.trim().slice(0, 2000);
    await prisma.application.updateMany({
      where: { id: existing.id, userId },
      data: { notes: trimmed || null },
    });
    nextNotes = trimmed;
  }

  return NextResponse.json(
    {
      ok: true,
      id: existing.id,
      status: nextStatus,
      notes: nextNotes,
    },
    { status: 200, headers }
  );
}
