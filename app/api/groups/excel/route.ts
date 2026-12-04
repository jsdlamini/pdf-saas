import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { auth } from "@clerk/nextjs/server";
import { getUserRole } from "@/lib/user-roles";
import { getGroupRecord } from "@/lib/groups-store";
import { getRosterWithMarks, type RosterColumn, type RosterMarkRow } from "@/lib/assess-store";
import { db } from "@/lib/db";

const execFileAsync = promisify(execFile);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SheetPayload = {
  title?: string;
  headers: string[];
  rows: (string | number)[][];
};

const fmt = (score: number | null) => (score == null ? "—" : score);

export async function GET(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Sign in required." }, { status: 401 });

  const role = await getUserRole(userId);
  if (role !== "admin") {
    return Response.json({ error: "Admin access required to download the roster." }, { status: 403 });
  }

  const url = new URL(request.url);
  const groupId = url.searchParams.get("group") || "";
  const courseIdRaw = url.searchParams.get("courseId");
  const courseId = courseIdRaw ? Number(courseIdRaw) : null;
  const all = groupId === "all";

  let filename: string;
  let payload: SheetPayload;

  if (all) {
    const data = await getRosterWithMarks(null, courseId);
    const course = courseId != null
      ? (await db.query(`SELECT code, title FROM wiserfiles_courses WHERE id = $1`, [courseId])).rows[0] as { code: string; title: string } | undefined
      : undefined;
    const title = course
      ? `${course.code} — ${course.title} — Assessment Marks Sheet`
      : "Assessment Marks Sheet";
    filename = course ? `${course.code}-assessment-marks-sheet.xlsx` : "assessment-marks-sheet.xlsx";
    payload = buildMarksSheet(title, data);
  } else {
    const group = await getGroupRecord(groupId);
    if (!group) return Response.json({ error: "Unknown group." }, { status: 404 });
    const data = await getRosterWithMarks(groupId);
    filename = `${group.id}-roster.xlsx`;
    payload = buildRoster(data);
  }

  const dir = await mkdtemp(join(tmpdir(), "roster-export-"));
  const jsonPath = join(dir, "data.json");
  const xlsxPath = join(dir, "roster.xlsx");

  try {
    await writeFile(jsonPath, JSON.stringify(payload), "utf8");
    await execFileAsync("python3", [join(process.cwd(), "scripts", "roster-export.py"), jsonPath, xlsxPath], {
      maxBuffer: 16 * 1024 * 1024,
    });
    const bytes = await readFile(xlsxPath);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("[roster-export] failed:", error);
    return Response.json({ error: "Could not build the spreadsheet." }, { status: 500 });
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => { /* best-effort cleanup */ });
  }
}

/** Signable whole-course marks sheet: No., Programme, ID, Last name, First
 *  name, the assessment columns, then empty CA + Signature for manual fill. */
function buildMarksSheet(
  title: string,
  data: { columns: RosterColumn[]; rows: RosterMarkRow[] }
): SheetPayload {
  const headers = [
    "No.",
    "Programme",
    "ID number",
    "Last name",
    "First name",
    ...data.columns.map((c) => c.title),
    "CA",
    "Signature",
  ];
  const rows = data.rows.map((r, i) => [
    i + 1,
    r.programme,
    r.studentId,
    r.surname,
    r.name,
    ...r.scores.map(fmt),
    "",
    "",
  ]);
  return { title, headers, rows };
}

function buildRoster(data: { columns: RosterColumn[]; rows: RosterMarkRow[] }): SheetPayload {
  const headers = ["Group", "Student ID", "Name", "Surname", "Programme", ...data.columns.map((c) => c.title)];
  const rows = data.rows.map((r) => [
    r.group,
    r.studentId,
    r.name,
    r.surname,
    r.programme,
    ...r.scores.map(fmt),
  ]);
  return { headers, rows };
}
