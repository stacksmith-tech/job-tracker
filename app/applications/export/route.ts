import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import {
  applicationsCsvFilename,
  applicationsCsvHeaders,
  loadApplicationsCsv,
} from "@/lib/applications-csv";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.redirect(
      new URL("/sign-in?next=/applications", request.url)
    );
  }

  const csv = await loadApplicationsCsv(userId);
  const filename = applicationsCsvFilename();

  return new NextResponse(csv, {
    status: 200,
    headers: applicationsCsvHeaders(filename),
  });
}
