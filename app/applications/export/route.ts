import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { APPLICATION_CSV_COLUMNS, toCsv } from "@/lib/csv";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const { userId, redirectToSignIn } = await auth();
  if (!userId) {
    return redirectToSignIn({ returnBackUrl: "/applications" });
  }

  const applications = await prisma.application.findMany({
    where: { userId },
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
