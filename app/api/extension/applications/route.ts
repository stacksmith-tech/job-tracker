import { NextResponse } from "next/server";
import {
  authenticateApiToken,
  extensionCorsHeaders,
} from "@/lib/api-token";
import { createApplicationRecord } from "@/lib/applications-store";
import { prisma } from "@/lib/db";
import {
  normalizeCompanyRoleKey,
  normalizeUrlKey,
} from "@/lib/job-matcher";

export const dynamic = "force-dynamic";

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
  if (!targetUrl) {
    return NextResponse.json({ tracked: false }, { status: 200, headers });
  }

  const apps = await prisma.application.findMany({
    where: { userId, archivedAt: null },
    select: { id: true, url: true, status: true },
  });
  const found = apps.find((app) => normalizeUrlKey(app.url) === targetUrl);

  return NextResponse.json(
    found
      ? { tracked: true, applicationId: found.id, status: found.status }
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

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers }
    );
  }

  const company =
    typeof body.company === "string" ? body.company.trim().slice(0, 200) : "";
  const role =
    typeof body.role === "string" ? body.role.trim().slice(0, 200) : "";
  const url =
    typeof body.url === "string" ? body.url.trim().slice(0, 2000) : "";
  const notes =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim().slice(0, 2000)
      : null;
  const status = body.status === "APPLIED" ? "APPLIED" : "WISHLIST";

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
    select: { id: true, company: true, role: true, url: true, status: true },
  });

  const duplicate = existing.find((row) => {
    if (incomingUrlKey && normalizeUrlKey(row.url) === incomingUrlKey) {
      return true;
    }
    return normalizeCompanyRoleKey(row.company, row.role) === incomingPairKey;
  });

  if (duplicate) {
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
    url: url || null,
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
