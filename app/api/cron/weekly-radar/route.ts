import { NextResponse } from "next/server";
import {
  runWeeklyRadarDigest,
  verifyCronBearerToken,
} from "@/lib/weekly-digest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const auth = verifyCronBearerToken(
    request.headers.get("authorization"),
    process.env.CRON_SECRET,
    process.env.NODE_ENV
  );

  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      {
        status: auth.status,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  try {
    const { sent, skipped, errors } = await runWeeklyRadarDigest();
    return NextResponse.json(
      { ok: true, sent, skipped, errors },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error(
      "[cron/weekly-radar] Failed to run weekly digest",
      error instanceof Error ? error.name : "error"
    );
    return NextResponse.json(
      { ok: false, error: "Weekly radar digest run failed." },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
