import { requireDashboardAccess } from "@/lib/dashboard-access";
import {
  getStudentMarksVisibility,
  setStudentMarksVisibility,
  listAssessmentSessions,
  type StudentMarksVisibility,
} from "@/lib/student-marks-visibility";
import { DEFAULT_SESSION_COUNT, DEFAULT_TEST_COUNT } from "@/lib/groups";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

function defaultSessionList(kind: "practical" | "test", count: number) {
  return Array.from({ length: count }, (_, i) => ({
    order: i + 1,
    title: `${kind === "practical" ? "Practical" : "Test"} ${i + 1}`,
  }));
}

// Admin-only: read the current student-marks visibility plus the list of
// practical/test sessions the switcher should render.
export async function GET() {
  const access = await requireDashboardAccess();
  if (access.error) return jsonError(access.error, access.status);

  const config = await getStudentMarksVisibility();
  let sessions;
  try {
    sessions = await listAssessmentSessions();
  } catch {
    sessions = { practicals: [], tests: [] };
  }
  // Fall back to the default counts before any group has materialised its
  // sessions, so the switcher is never empty on a fresh install.
  if (sessions.practicals.length === 0) {
    sessions.practicals = defaultSessionList("practical", DEFAULT_SESSION_COUNT);
  }
  if (sessions.tests.length === 0) {
    sessions.tests = defaultSessionList("test", DEFAULT_TEST_COUNT);
  }

  return Response.json({ config, ...sessions });
}

// Admin-only: persist the visibility config.
export async function POST(request: Request) {
  const access = await requireDashboardAccess();
  if (access.error) return jsonError(access.error, access.status);

  const body = (await request.json().catch(() => null)) as {
    config?: StudentMarksVisibility;
  } | null;
  if (!body || !body.config) return jsonError("config is required.", 400);

  await setStudentMarksVisibility(body.config);
  return Response.json({ ok: true });
}
