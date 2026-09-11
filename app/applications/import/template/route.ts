import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { APPLICATION_CSV_COLUMNS, toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

export async function GET() {
  const { userId, redirectToSignIn } = await auth();
  if (!userId) {
    return redirectToSignIn({ returnBackUrl: "/applications" });
  }

  const csv = "\uFEFF" + toCsv([[...APPLICATION_CSV_COLUMNS]]);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="applications-template.csv"',
      "Cache-Control": "no-store",
    },
  });
}
