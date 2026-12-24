import { clerkMiddleware } from "@clerk/nextjs/server";

// Minimal middleware. The tools app has no route protection or logged-out
// redirects; the middleware exists so Clerk's handshake requests (ticket /
// session-sync round trips to `/`) flow through clerkMiddleware like they did
// in the single-app setup.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
