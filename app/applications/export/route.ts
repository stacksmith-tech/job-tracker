import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import {
  applicationsCsvFilename,
  applicationsCsvHeaders,
  loadApplicationsCsv,
} from "@/lib/applications-csv";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const { userId, redirectToSignIn } = await auth();
  if (!userId) {
    return redirectToSignIn({ returnBackUrl: "/applications" });
  }

  const csv = await loadApplicationsCsv(userId);
  const filename = applicationsCsvFilename();

  return new NextResponse(csv, {
    status: 200,
    headers: applicationsCsvHeaders(filename),
  });
}
