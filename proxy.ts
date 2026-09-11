import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isPublicRoute = createRouteMatcher([
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/__clerk(.*)",
]);

export default clerkMiddleware(
  async (auth, req) => {
    if (!isPublicRoute(req)) {
      await auth.protect();
    }
  },
  (req) => ({
    // Handshake only. /__clerk is served by app/%5F%5Fclerk (Node route),
    // not this proxy — Next.js 16 Proxy turns ?__clerk_js_version= into a
    // POST form field and Clerk FAPI returns 422 form_param_unknown.
    proxyUrl: `${req.nextUrl.origin}/__clerk`,
  })
);

export const config = {
  matcher: [
    "/((?!_next|__clerk|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
