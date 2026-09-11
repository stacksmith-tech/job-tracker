import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { applicationListWhere, parseApplicationListQuery } from "@/lib/application-query";
import { APPLICATION_CSV_COLUMNS, toCsv } from "@/lib/csv";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { userId, redirectToSignIn } = await auth();
  if (!userId) {
    return redirectToSignIn({ returnBackUrl: "/applications" });
  }

  const { searchParams } = new URL(request.url);
  const { q, status } = parseApplicationListQuery({
    q: searchParams.get("q") ?? undefined,
    status: searchParams.get("status") ?? undefined,
  });

  const applications = await prisma.application.findMany({
    where: applicationListWhere(userId, q, status),
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      company: true,
      role: true,
      url: true,
      status: true,
      notes: true,
      appliedAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const header = [...APPLICATION_CSV_COLUMNS];

  const body = applications.map((application) => [
    application.id,
    application.company,
    application.role,
    application.url,
    application.status,
    application.notes,
    application.appliedAt,
    application.createdAt,
    application.updatedAt,
  ]);

  const csv = "\uFEFF" + toCsv([header, ...body]);
  const date = new Date().toISOString().slice(0, 10);
  const filename = `applications-${date}.csv`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
