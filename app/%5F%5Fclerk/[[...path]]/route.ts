import { createFrontendApiProxyHandlers } from "@clerk/nextjs/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const { GET, POST, PUT, DELETE, PATCH } =
  createFrontendApiProxyHandlers();
