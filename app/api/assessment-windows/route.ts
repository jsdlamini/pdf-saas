import { requireDashboardAccess } from "@/lib/dashboard-access";
import {
  getAssessmentWindows,
  setAssessmentWindows,
  type AssessmentWindow,
} from "@/lib/assessment-windows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

// Admin-only: read the current assessment editing windows.
export async function GET() {
  const access = await requireDashboardAccess();
  if (access.error) return jsonError(access.error, access.status);

  const windows = await getAssessmentWindows();
  return Response.json({ windows });
}

// Admin-only: persist the assessment editing windows.
export async function POST(request: Request) {
  const access = await requireDashboardAccess();
  if (access.error) return jsonError(access.error, access.status);

  const body = (await request.json().catch(() => null)) as {
    windows?: AssessmentWindow[];
  } | null;
  if (!body || !Array.isArray(body.windows)) return jsonError("windows is required.", 400);

  await setAssessmentWindows(body.windows);
  return Response.json({ ok: true });
}
