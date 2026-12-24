import { db, ensureMigrated } from "@/lib/db";

// Admin-controlled editing windows for the shared assessment columns
// (Practical 1..4, Test 1..3, Exam). Stored in `wiserfiles_settings` under
// ASSESSMENT_WINDOWS_KEY so it survives deploys without a schema migration,
// exactly like the student-marks visibility and studio button visibility
// configs. Columns are shared across groups, so each window is addressed by
// kind + sort_order (see getAssessmentForClass in lib/assess-store.ts).
//
// When a window is `enforced` and the current date is outside its
// [startDate, endDate] range, that assessment column is locked for editing
// (its mark inputs are disabled for everyone, admin included). When a window
// is not enforced (the default), editing is always allowed regardless of
// dates.

export type AssessmentKind = "practical" | "test" | "exam";

export type AssessmentWindow = {
  kind: AssessmentKind;
  order: number;
  /** Calendar date YYYY-MM-DD in the assessment timezone, or null. */
  startDate: string | null;
  endDate: string | null;
  enforced: boolean;
};

export const ASSESSMENT_WINDOWS_KEY = "assessment_windows";

/** The canonical list of shared assessment columns the admin can gate. */
export const ASSESSMENT_ITEMS: ReadonlyArray<{
  kind: AssessmentKind;
  order: number;
  title: string;
}> = [
  { kind: "practical", order: 1, title: "Practical 1" },
  { kind: "practical", order: 2, title: "Practical 2" },
  { kind: "practical", order: 3, title: "Practical 3" },
  { kind: "practical", order: 4, title: "Practical 4" },
  { kind: "test", order: 1, title: "Test 1" },
  { kind: "test", order: 2, title: "Test 2" },
  { kind: "test", order: 3, title: "Test 3" },
  { kind: "exam", order: 1, title: "Exam" },
];

export const DEFAULT_ASSESSMENT_WINDOWS: AssessmentWindow[] = ASSESSMENT_ITEMS.map(
  (a) => ({ kind: a.kind, order: a.order, startDate: null, endDate: null, enforced: false })
);

// Mbabane, Eswatini observes Central Africa Time (CAT, UTC+2) with no
// daylight saving. Editing windows are evaluated against the current calendar
// date in this timezone, so a window is independent of where the browser is.
export const ASSESSMENT_TIMEZONE_OFFSET_MINUTES = 2 * 60;

/** The current calendar date (YYYY-MM-DD) in the assessment timezone. */
export function dateInAssessmentTimezone(now: Date): string {
  const shifted = new Date(now.getTime() + ASSESSMENT_TIMEZONE_OFFSET_MINUTES * 60_000);
  return shifted.toISOString().slice(0, 10);
}

function isKind(v: unknown): v is AssessmentKind {
  return v === "practical" || v === "test" || v === "exam";
}

function sanitizeDate(v: unknown): string | null {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return null;
}

const windowKey = (kind: AssessmentKind, order: number) => `${kind}:${order}`;

export async function getAssessmentWindows(): Promise<AssessmentWindow[]> {
  await ensureMigrated();
  const r = await db.query(`SELECT value FROM wiserfiles_settings WHERE key = $1`, [
    ASSESSMENT_WINDOWS_KEY,
  ]);
  const raw = r.rows[0]?.value;

  const stored = new Map<string, AssessmentWindow>();
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const w of parsed) {
          if (!w || typeof w !== "object") continue;
          if (!isKind(w.kind)) continue;
          const order = Number(w.order);
          if (!Number.isInteger(order) || order < 1) continue;
          stored.set(windowKey(w.kind, order), {
            kind: w.kind,
            order,
            startDate: sanitizeDate(w.startDate),
            endDate: sanitizeDate(w.endDate),
            enforced: w.enforced === true,
          });
        }
      }
    } catch {
      // Unparseable stored value falls back to defaults below.
    }
  }

  return ASSESSMENT_ITEMS.map(
    (a) => stored.get(windowKey(a.kind, a.order)) ?? {
      kind: a.kind,
      order: a.order,
      startDate: null,
      endDate: null,
      enforced: false,
    }
  );
}

export async function setAssessmentWindows(windows: AssessmentWindow[]): Promise<void> {
  await ensureMigrated();
  const list = Array.isArray(windows) ? windows : [];
  const sanitized: AssessmentWindow[] = ASSESSMENT_ITEMS.map((a) => {
    const w = list.find(
      (x) => x && x.kind === a.kind && Number(x.order) === a.order
    );
    return {
      kind: a.kind,
      order: a.order,
      startDate: w ? sanitizeDate(w.startDate) : null,
      endDate: w ? sanitizeDate(w.endDate) : null,
      enforced: w ? w.enforced === true : false,
    };
  });
  await db.query(
    `INSERT INTO wiserfiles_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = $2`,
    [ASSESSMENT_WINDOWS_KEY, JSON.stringify(sanitized)]
  );
}

/** Whether one window locks editing as of `now` (in the assessment timezone). */
export function isAssessmentLocked(
  window: Pick<AssessmentWindow, "startDate" | "endDate" | "enforced">,
  now: Date = new Date()
): boolean {
  if (!window.enforced) return false;
  const today = dateInAssessmentTimezone(now);
  // Locked strictly before the start date or strictly after the end date;
  // the window itself (both edges inclusive) stays open.
  if (window.startDate && today < window.startDate) return true;
  if (window.endDate && today > window.endDate) return true;
  return false;
}

/** Whether a column (kind + sort_order) is locked across the given windows. */
export function isAssessmentLockedFor(
  windows: AssessmentWindow[],
  kind: AssessmentKind,
  order: number,
  now: Date = new Date()
): boolean {
  const w = windows.find((x) => x.kind === kind && x.order === order);
  return w ? isAssessmentLocked(w, now) : false;
}
