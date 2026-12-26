"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FooterShareLink } from "@wiserfiles/ui";
import { toolsHref } from "@/app/tools-links";

// Marketing footer for the Research Studio app. Hidden on workspace routes
// (Research Studio, dashboard) where a compact app bar is the right chrome.
// Links to the tools app (marketing pages, tool pages) go cross-app.
export default function SiteFooter() {
  const pathname = usePathname();
  if (pathname === "/" || pathname.startsWith("/research-studio") || pathname.startsWith("/dashboard")) {
    return null;
  }

  return (
    <footer className="glass-3d mt-8">
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-6 py-10 md:grid-cols-4 md:px-10">
        <div className="space-y-3">
          <p className="font-display text-2xl font-semibold tracking-tight text-slate-950">
            WiserFiles
          </p>
          <p className="text-sm text-slate-600">
            by <a href={toolsHref("/about")} className="font-semibold text-slate-800 underline decoration-slate-300 hover:decoration-slate-600">Ideal Software Solutions</a>
          </p>
          <p className="max-w-sm text-sm text-slate-600">
            Write, compile, and collaborate on LaTeX, Python, and C++ projects.
          </p>
          <a
            href={toolsHref("/")}
            className="inline-flex items-center gap-2 rounded-full bg-[#1e40af] px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1e3a8a]"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 3h6l3 3v11H6V3z" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M12 3v3h3M8 11h4M8 14h2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            PDF Tools — Merge, Convert, OCR
          </a>
        </div>

        <div>
          <p className="type-eyebrow text-slate-500">Core Tools</p>
          <div className="mt-3 flex flex-col gap-2 text-sm text-slate-700">
            <a href={toolsHref("/tools/merge-pdf")} className="footer-link">Merge PDF</a>
            <a href={toolsHref("/tools/split-pdf")} className="footer-link">Split PDF</a>
            <a href={toolsHref("/tools/compress-pdf")} className="footer-link">Compress PDF</a>
            <a href={toolsHref("/tools/pdf-to-word")} className="footer-link">PDF to Word</a>
            <a href={toolsHref("/tools/sign-pdf")} className="footer-link">Sign PDF</a>
          </div>
        </div>

        <div>
          <p className="type-eyebrow text-slate-500">Product</p>
          <div className="mt-3 flex flex-col gap-2 text-sm text-slate-700">
            <Link href="/research-studio" className="footer-link">Research Studio</Link>
            <a href={toolsHref("/docs")} className="footer-link">Docs</a>
            <Link href="/history" className="footer-link">Activity history</Link>
            <FooterShareLink />
          </div>
        </div>

        <div>
          <p className="type-eyebrow text-slate-500">Company</p>
          <div className="mt-3 flex flex-col gap-2 text-sm text-slate-700">
            <a href={toolsHref("/about")} className="footer-link">About</a>
            <a href={toolsHref("/faq")} className="footer-link">FAQ</a>
            <a href={toolsHref("/privacy")} className="footer-link">Privacy</a>
            <a href={toolsHref("/terms")} className="footer-link">Terms</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
