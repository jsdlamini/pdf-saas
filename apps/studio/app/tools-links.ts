// Cross-app links from the Research Studio app to the PDF tools app.
//
// The two apps deploy independently, so tools routes (e.g. /tools/*, /docs,
// the marketing pages) are not part of the studio app's route table. Render
// them as plain anchors against the tools app's base URL. NEXT_PUBLIC_TOOLS_URL
// defaults to the original single-app production domain, so links keep working
// with no extra configuration.
const DEFAULT_TOOLS_BASE = "https://pdf.idealsoftwaresolutions.com";

export function toolsHref(path: string): string {
  const base = (process.env.NEXT_PUBLIC_TOOLS_URL || DEFAULT_TOOLS_BASE).replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}
