import { db, ensureMigrated } from "@/lib/db";

// Admin-controlled visibility of assessment marks on a student's "My scores"
// view. Stored in `wiserfiles_settings` under STUDENT_MARKS_VISIBILITY_KEY so
// it survives deploys without a schema migration, exactly like the studio
// button visibility config.
//
// Two levels of hiding:
//   - hiddenKinds: hide every session of a kind (e.g. all practicals).
//   - hiddenSessions: hide one specific session (e.g. Test 3 while it is
//     still being marked), addressed by kind + sort_order.
//   - hiddenCa: hide the computed Continuous Assessment (CA) summary row.
//   - hiddenTest3Capped: hide the derived "Test 3 capped" row.
//   - hiddenExam: hide the exam marks. Defaults to hidden so exam marks are
//     not released unless the admin explicitly enables them.

export type MarksKind = "practical" | "test" | "exam";

export type HiddenSession = { kind: MarksKind; order: number };

export type StudentMarksVisibility = {
  hiddenKinds: MarksKind[];
  hiddenSessions: HiddenSession[];
  hiddenCa: boolean;
  hiddenTest3Capped: boolean;
  hiddenExam: boolean;
};

export const STUDENT_MARKS_VISIBILITY_KEY = "student_marks_visibility";

export const DEFAULT_STUDENT_MARKS_VISIBILITY: StudentMarksVisibility = {
  hiddenKinds: [],
  hiddenSessions: [],
  hiddenCa: false,
  hiddenTest3Capped: false,
  hiddenExam: true,
};

const KINDS: MarksKind[] = ["practical", "test", "exam"];

export async function getStudentMarksVisibility(): Promise<StudentMarksVisibility> {
  await ensureMigrated();
  const r = await db.query(`SELECT value FROM wiserfiles_settings WHERE key = $1`, [
    STUDENT_MARKS_VISIBILITY_KEY,
  ]);
  const raw = r.rows[0]?.value;
  if (!raw) return DEFAULT_STUDENT_MARKS_VISIBILITY;
  try {
    const parsed = JSON.parse(raw) as Partial<StudentMarksVisibility>;
    return {
      hiddenKinds: Array.isArray(parsed.hiddenKinds)
        ? parsed.hiddenKinds.filter((k): k is MarksKind => KINDS.includes(k))
        : [],
      hiddenSessions: Array.isArray(parsed.hiddenSessions)
        ? parsed.hiddenSessions.filter(
            (s): s is HiddenSession =>
              Boolean(s) && KINDS.includes(s.kind) && typeof s.order === "number"
          )
        : [],
      hiddenCa: parsed.hiddenCa === true,
      hiddenTest3Capped: parsed.hiddenTest3Capped === true,
      // Exam marks are released (shown) only when the admin explicitly opts in,
      // so a missing/absent value stays hidden.
      hiddenExam: parsed.hiddenExam !== false,
    };
  } catch {
    return DEFAULT_STUDENT_MARKS_VISIBILITY;
  }
}

export async function setStudentMarksVisibility(config: StudentMarksVisibility): Promise<void> {
  await ensureMigrated();
  await db.query(
    `INSERT INTO wiserfiles_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = $2`,
    [STUDENT_MARKS_VISIBILITY_KEY, JSON.stringify(config)]
  );
}

export function isSessionVisible(
  kind: MarksKind,
  order: number,
  config: StudentMarksVisibility
): boolean {
  if (config.hiddenKinds.includes(kind)) return false;
  if (config.hiddenSessions.some((s) => s.kind === kind && s.order === order)) return false;
  return true;
}

export function isCaVisible(config: StudentMarksVisibility): boolean {
  return !config.hiddenCa;
}

export function isTest3CappedVisible(config: StudentMarksVisibility): boolean {
  return !config.hiddenTest3Capped;
}

export function isExamVisible(config: StudentMarksVisibility): boolean {
  return !config.hiddenExam;
}

export type AssessmentSessionList = {
  practicals: { order: number; title: string }[];
  tests: { order: number; title: string }[];
};

/** Distinct practical/test sessions across all groups, used to render the
 *  dashboard switcher. Returns an empty list when no group has materialised
 *  its sessions yet (callers fall back to the default counts). */
export async function listAssessmentSessions(): Promise<AssessmentSessionList> {
  await ensureMigrated();
  const r = await db.query(
    `SELECT kind, sort_order, MAX(title) AS title
     FROM wiserfiles_group_sessions
     WHERE kind IN ('practical', 'test')
     GROUP BY kind, sort_order
     ORDER BY kind ASC, sort_order ASC`
  );
  return {
    practicals: r.rows
      .filter((x) => x.kind === "practical")
      .map((x) => ({ order: x.sort_order as number, title: x.title as string })),
    tests: r.rows
      .filter((x) => x.kind === "test")
      .map((x) => ({ order: x.sort_order as number, title: x.title as string })),
  };
}
