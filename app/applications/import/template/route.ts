import { NextResponse, type NextRequest } from "next/server";
import { APPLICATIONS_CSV_EXPORT_COLUMNS } from "@/lib/applications-csv";
import { getCurrentUserId } from "@/lib/current-user";
import { toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.redirect(
      new URL("/sign-in?next=/applications", request.url)
    );
  }

  const csv = "\uFEFF" + toCsv([[...APPLICATIONS_CSV_EXPORT_COLUMNS]]);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="applications-template.csv"',
      "Cache-Control": "no-store",
    },
  });
}
