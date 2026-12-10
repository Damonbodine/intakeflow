import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// /apply is the public application form: no account needed. Its Convex
// functions (convex/publicIntake.ts) do their own checks.
const isPublicRoute = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)", "/apply(.*)"]);

export default clerkMiddleware(async (auth, request) => {
  if (!isPublicRoute(request)) {
    await auth.protect();
  }
});

export const config = {
  matcher: ["/((?!.*\\..*|_next).*)", "/", "/(api|trpc)(.*)"],
};