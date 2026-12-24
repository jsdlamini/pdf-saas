import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const PUBLIC_PATHS = [
  "/research-studio",
  "/history",
  "/online/",
  "/join",
];

export default clerkMiddleware(async (_auth, req) => {
  const path = req.nextUrl.pathname;

  // The studio homepage lives at `/` itself. Rewrite `/` to the Research
  // Studio route so the address bar stays `/` while the `/research-studio`
  // content is served — for both signed-in and signed-out visitors. The
  // rewrite preserves the original query string, so Clerk's own handshake
  // params (sign-in/sign-up return, OAuth/email-link, session sync) survive.
  if (path === "/") {
    const url = req.nextUrl.clone();
    url.pathname = "/research-studio";
    return NextResponse.rewrite(url);
  }

  if (PUBLIC_PATHS.some((p) => path === p || path.startsWith(p))) {
    return NextResponse.next();
  }
  return;
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
