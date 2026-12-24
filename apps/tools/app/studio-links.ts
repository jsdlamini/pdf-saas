// Cross-app links from the tools app to the Research Studio app.
//
// The two apps deploy independently, so studio routes (e.g. /research-studio,
// /history) are not part of the tools app's route table. Render them as plain
// anchors against the studio app's base URL. NEXT_PUBLIC_STUDIO_URL defaults
// to the original single-app production domain, so links keep working with no
// extra configuration until the studio moves to its own domain.
const DEFAULT_STUDIO_BASE = "https://pdf.idealsoftwaresolutions.com";

export function studioHref(path: string): string {
  const base = (process.env.NEXT_PUBLIC_STUDIO_URL || DEFAULT_STUDIO_BASE).replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}
