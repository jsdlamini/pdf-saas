import { db, ensureMigrated } from "@/lib/db";
import { DEFAULT_SESSION_COUNT, DEFAULT_TEST_COUNT, DEFAULT_EXAM_COUNT } from "@/lib/groups";
import {
  getStudentMarksVisibility,
  isCaVisible,
  isExamVisible,
  isSessionVisible,
  isTest3CappedVisible,
  type MarksKind,
} from "@/lib/student-marks-visibility";
import { capTest3, computeContinuousAssessment } from "@/lib/assessment-ca";
import { getAssessmentWindows, isAssessmentLockedFor } from "@/lib/assessment-windows";

export type AssessKind = "practical" | "test" | "exam";

export type AssessStudent = {
  userId: string;
  name: string;
  surname: string;
  studentId: string;
  programme: string;
};

export type AssessItem = {
  id: number;
  kind: AssessKind;
  title: string;
  maxMarks: number;
};

export type AssessMark = { itemId: number; studentId: string; score: number | null };

/** Assessment rows are keyed by the student number (marks use `student_id`),
 *  so a duplicate membership — the same student number joined under a second
 *  account, or a group switch whose cleanup never ran — must never render the
 *  same student twice. Keep the first row per student number, falling back to
 *  the account id for rows with an empty student number. */
function uniqueStudents<T extends { studentId: string; userId: string }>(students: T[]): T[] {
  const seen = new Set<string>();
  return students.filter((st) => {
    const key = st.studentId.trim() ? `sid:${st.studentId}` : `uid:${st.userId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const KIND_BASE: Record<AssessKind, number> = {
  practical: 1000,
  test: 2000,
  exam: 3000,
};

/** Whole-class views share columns across groups, so each column is addressed
 *  by a deterministic virtual id (kind + sort_order) rather than a per-group
 *  session id. Saving resolves these back to each student's own group's session. */
export function encodeClassItemId(kind: AssessKind, order: number): number {
  return KIND_BASE[kind] + order;
}

export function decodeClassItemId(id: number): { kind: AssessKind; order: number } {
  if (id >= KIND_BASE.exam) return { kind: "exam", order: id - KIND_BASE.exam };
  if (id >= KIND_BASE.test) return { kind: "test", order: id - KIND_BASE.test };
  return { kind: "practical", order: id - KIND_BASE.practical };
}

async function ensureItems(groupId: string): Promise<void> {
  await ensureMigrated();
  const g = await db.query(
    `SELECT session_count, test_count, exam_count FROM wiserfiles_groups WHERE id = $1`,
    [groupId]
  );
  const counts: Record<AssessKind, number> = {
    practical: (g.rows[0]?.session_count as number | undefined) ?? DEFAULT_SESSION_COUNT,
    test: (g.rows[0]?.test_count as number | undefined) ?? DEFAULT_TEST_COUNT,
    exam: (g.rows[0]?.exam_count as number | undefined) ?? DEFAULT_EXAM_COUNT,
  };

  const existing = await db.query(
    `SELECT id, kind FROM wiserfiles_group_sessions WHERE group_id = $1 ORDER BY kind ASC, sort_order ASC, id ASC`,
    [groupId]
  );

  for (const kind of ["practical", "test", "exam"] as AssessKind[]) {
    const target = counts[kind];
    const items = existing.rows.filter((x) => x.kind === kind);

    // Add missing items.
    for (let i = items.length + 1; i <= target; i++) {
      await db.query(
        `INSERT INTO wiserfiles_group_sessions (group_id, kind, title, max_marks, sort_order)
         VALUES ($1, $2, $3, 10, $4)`,
        [groupId, kind, `${kind === "practical" ? "Practical" : kind === "test" ? "Test" : "Exam"} ${i}`, i]
      );
    }

    // Remove items beyond the configured count (marks cascade on delete).
    if (items.length > target) {
      for (const s of items.slice(target)) {
        await db.query(`DELETE FROM wiserfiles_group_sessions WHERE id = $1`, [s.id]);
      }
    }
  }
}

export async function getAssessment(groupId: string) {
  await ensureItems(groupId);

  const members = await db.query(
    `SELECT user_id, name, surname, student_id, programme
     FROM wiserfiles_group_members
     WHERE group_id = $1
     ORDER BY joined_at ASC`,
    [groupId]
  );
  const items = await db.query(
    `SELECT id, kind, title, max_marks
     FROM wiserfiles_group_sessions
     WHERE group_id = $1
     ORDER BY kind ASC, sort_order ASC, id ASC`,
    [groupId]
  );
  const marks = await db.query(
    `SELECT m.session_id, m.student_id, m.score
     FROM wiserfiles_assessment_marks m
     JOIN wiserfiles_group_sessions s ON s.id = m.session_id
     WHERE s.group_id = $1`,
    [groupId]
  );

  const itemRows = items.rows.map((x) => ({
    id: x.id as number,
    kind: x.kind as AssessKind,
    title: x.title as string,
    maxMarks: x.max_marks as number,
  })) as AssessItem[];

  // The items query is ordered by kind then sort_order, so a per-kind running
  // counter recovers each column's sort_order without an extra field.
  const windows = await getAssessmentWindows();
  const orderCounters: Record<AssessKind, number> = { practical: 0, test: 0, exam: 0 };
  const lockedItemIds: number[] = [];
  for (const item of itemRows) {
    orderCounters[item.kind] += 1;
    if (isAssessmentLockedFor(windows, item.kind, orderCounters[item.kind])) {
      lockedItemIds.push(item.id);
    }
  }

  return {
    students: uniqueStudents(
      members.rows.map((x) => ({
        userId: x.user_id as string,
        name: x.name as string,
        surname: x.surname as string,
        studentId: x.student_id as string,
        programme: x.programme as string,
      })) as AssessStudent[]
    ),
    practicals: itemRows.filter((i) => i.kind === "practical"),
    tests: itemRows.filter((i) => i.kind === "test"),
    exams: itemRows.filter((i) => i.kind === "exam"),
    marks: marks.rows.map((x) => ({
      itemId: x.session_id as number,
      studentId: x.student_id as string,
      score: x.score == null ? null : Number(x.score),
    })) as AssessMark[],
    lockedItemIds,
  };
}

/** Whole-class assessment for one course: every student across the course's
 *  groups, ordered group → surname → name, with shared columns whose virtual
 *  ids resolve per student. */
export async function getAssessmentForClass(courseId: number) {
  await ensureMigrated();

  // Ensure every group in the course has its session items so the shared
  // columns line up.
  const groups = await db.query(
    `SELECT id FROM wiserfiles_groups WHERE course_id = $1 ORDER BY sort_order ASC, id ASC`,
    [courseId]
  );
  for (const g of groups.rows) {
    await ensureItems(g.id as string);
  }

  const members = await db.query(
    `SELECT m.user_id, m.name, m.surname, m.student_id, m.programme, m.group_id, g.name AS group_name
     FROM wiserfiles_group_members m
     JOIN wiserfiles_groups g ON g.id = m.group_id
     WHERE g.course_id = $1
     ORDER BY g.sort_order ASC, LOWER(m.surname) ASC, LOWER(m.name) ASC`,
    [courseId]
  );

  const cols = await db.query(
    `SELECT s.kind, s.sort_order, MAX(s.title) AS title, MAX(s.max_marks) AS max_marks
     FROM wiserfiles_group_sessions s
     JOIN wiserfiles_groups g ON g.id = s.group_id
     WHERE g.course_id = $1
     GROUP BY s.kind, s.sort_order
     ORDER BY CASE s.kind WHEN 'practical' THEN 0 WHEN 'test' THEN 1 ELSE 2 END ASC, s.sort_order ASC`,
    [courseId]
  );
  const columns = cols.rows.map((x) => ({
    kind: x.kind as AssessKind,
    order: x.sort_order as number,
    title: x.title as string,
    maxMarks: x.max_marks as number,
  }));

  const sessions = await db.query(
    `SELECT s.group_id, s.kind, s.sort_order, s.id
     FROM wiserfiles_group_sessions s
     JOIN wiserfiles_groups g ON g.id = s.group_id
     WHERE g.course_id = $1`,
    [courseId]
  );
  const sessionMeta = new Map<number, { kind: AssessKind; order: number }>();
  for (const x of sessions.rows) {
    sessionMeta.set(x.id as number, { kind: x.kind as AssessKind, order: x.sort_order as number });
  }

  const marks = await db.query(
    `SELECT student_id, session_id, score FROM wiserfiles_assessment_marks`
  );
  const marksOut: AssessMark[] = [];
  for (const x of marks.rows) {
    const meta = sessionMeta.get(x.session_id as number);
    if (!meta) continue;
    const score = x.score == null ? null : Number(x.score);
    if (score == null) continue;
    marksOut.push({
      itemId: encodeClassItemId(meta.kind, meta.order),
      studentId: x.student_id as string,
      score,
    });
  }

  const toItem = (c: { kind: AssessKind; order: number; title: string; maxMarks: number }) => ({
    id: encodeClassItemId(c.kind, c.order),
    title: c.title,
    maxMarks: c.maxMarks,
  });

  const windows = await getAssessmentWindows();
  const lockedItemIds = columns
    .filter((c) => isAssessmentLockedFor(windows, c.kind, c.order))
    .map((c) => encodeClassItemId(c.kind, c.order));

  return {
    students: uniqueStudents(
      members.rows.map((x) => ({
        userId: x.user_id as string,
        name: x.name as string,
        surname: x.surname as string,
        studentId: x.student_id as string,
        programme: x.programme as string,
        group: x.group_name as string,
        groupId: x.group_id as string,
      }))
    ),
    practicals: columns.filter((c) => c.kind === "practical").map(toItem),
    tests: columns.filter((c) => c.kind === "test").map(toItem),
    exams: columns.filter((c) => c.kind === "exam").map(toItem),
    marks: marksOut,
    lockedItemIds,
  };
}

export async function saveAssessment(
  groupId: string,
  marks: AssessMark[]
): Promise<void> {
  await ensureMigrated();
  for (const m of marks) {
    await upsertMark(m.itemId, m.studentId, m.score);
  }
}

async function upsertMark(
  sessionId: number,
  studentId: string,
  score: number | null
): Promise<void> {
  if (score == null || Number.isNaN(score)) {
    await db.query(
      `DELETE FROM wiserfiles_assessment_marks WHERE session_id = $1 AND student_id = $2`,
      [sessionId, studentId]
    );
  } else {
    await db.query(
      `INSERT INTO wiserfiles_assessment_marks (session_id, student_id, score)
       VALUES ($1, $2, $3)
       ON CONFLICT (session_id, student_id) DO UPDATE SET score = $3`,
      [sessionId, studentId, score]
    );
  }
}

/** Resolve whole-class virtual item ids to each student's own group's session. */
export function resolveClassMarks(
  marks: AssessMark[],
  groupByStudent: Map<string, string>,
  sessionByKey: Map<string, number>
): { sessionId: number; studentId: string; score: number | null }[] {
  const resolved: { sessionId: number; studentId: string; score: number | null }[] = [];
  for (const m of marks) {
    const { kind, order } = decodeClassItemId(m.itemId);
    const groupId = groupByStudent.get(m.studentId);
    if (!groupId) continue;
    const sessionId = sessionByKey.get(`${groupId}:${kind}:${order}`);
    if (sessionId == null) continue;
    resolved.push({ sessionId, studentId: m.studentId, score: m.score });
  }
  return resolved;
}

export async function saveAssessmentForClass(marks: AssessMark[], courseId: number): Promise<void> {
  await ensureMigrated();

  const members = await db.query(
    `SELECT m.student_id, m.group_id
     FROM wiserfiles_group_members m
     JOIN wiserfiles_groups g ON g.id = m.group_id
     WHERE g.course_id = $1`,
    [courseId]
  );
  const groupByStudent = new Map<string, string>();
  for (const x of members.rows) {
    groupByStudent.set(x.student_id as string, x.group_id as string);
  }

  const sessions = await db.query(
    `SELECT s.group_id, s.kind, s.sort_order, s.id
     FROM wiserfiles_group_sessions s
     JOIN wiserfiles_groups g ON g.id = s.group_id
     WHERE g.course_id = $1`,
    [courseId]
  );
  const sessionByKey = new Map<string, number>();
  for (const x of sessions.rows) {
    sessionByKey.set(`${x.group_id}:${x.kind}:${x.sort_order}`, x.id as number);
  }

  for (const m of resolveClassMarks(marks, groupByStudent, sessionByKey)) {
    await upsertMark(m.sessionId, m.studentId, m.score);
  }
}

export type RosterColumn = {
  kind: "practical" | "test" | "exam";
  order: number;
  title: string;
  maxMarks: number;
};

export type RosterMarkRow = {
  group: string;
  userId: string;
  name: string;
  surname: string;
  programme: string;
  studentId: string;
  /** Raw scores, aligned with the columns array (practical, test, exam
   *  order). Missing marks are 0, so a report never renders a dash/null. */
  scores: number[];
  /** Derived "Test 3 capped" = min(Test 3, TEST3_CAP); 0 when there is no
   *  Test 3 item or Test 3 is missing. Rounded to one decimal place. */
  test3Capped: number;
  /** Derived Continuous Assessment, rounded to one decimal place
   *  (0.6 × best 2 tests with Test 3 capped + 0.4 × practical average). */
  ca: number;
};

/** Roster of group members with raw per-item marks (Practical 1, 2, …, Test 1, …).
 *  When groupId is null the roster spans one course (courseId), not the world. */
export async function getRosterWithMarks(
  groupId: string | null,
  courseId: number | null = null
): Promise<{ columns: RosterColumn[]; rows: RosterMarkRow[] }> {
  await ensureMigrated();
  const where = groupId ? "WHERE m.group_id = $1" : courseId != null ? "WHERE g.course_id = $1" : "";
  const params = groupId ? [groupId] : courseId != null ? [courseId] : [];

  // Course-wide sheets are ordered Programme → Surname → Name (the signable
  // marks-sheet order); a single group's roster stays Surname → Name.
  const orderBy = groupId
    ? "ORDER BY LOWER(m.surname) ASC, LOWER(m.name) ASC, m.student_id ASC"
    : "ORDER BY LOWER(m.programme) ASC, LOWER(m.surname) ASC, LOWER(m.name) ASC, m.student_id ASC";

  const members = await db.query(
    `SELECT m.user_id, m.name, m.surname, m.programme, m.student_id, m.group_id, g.name AS group_name
     FROM wiserfiles_group_members m
     JOIN wiserfiles_groups g ON g.id = m.group_id
     ${where}
     ${orderBy}`,
    params
  );

  // Distinct assessment columns across the selected groups, in practical,
  // test, exam order, then by position.
  const colsFrom = groupId
    ? "FROM wiserfiles_group_sessions s"
    : "FROM wiserfiles_group_sessions s JOIN wiserfiles_groups g ON g.id = s.group_id";
  const colsWhere = groupId ? "WHERE s.group_id = $1" : courseId != null ? "WHERE g.course_id = $1" : "";
  const cols = await db.query(
    `SELECT s.kind, s.sort_order, MAX(s.title) AS title, MAX(s.max_marks) AS max_marks
     ${colsFrom}
     ${colsWhere}
     GROUP BY s.kind, s.sort_order
     ORDER BY CASE s.kind WHEN 'practical' THEN 0 WHEN 'test' THEN 1 ELSE 2 END ASC, s.sort_order ASC`,
    params
  );
  const columns: RosterColumn[] = cols.rows.map((x) => ({
    kind: x.kind as RosterColumn["kind"],
    order: x.sort_order as number,
    title: x.title as string,
    maxMarks: x.max_marks as number,
  }));

  // Sessions keyed by group + kind + sort_order so each student's raw score
  // maps to their own group's item of the same position.
  const sessions = await db.query(
    `SELECT group_id, kind, sort_order, id FROM wiserfiles_group_sessions`
  );
  const sessionByKey = new Map<string, number>();
  for (const x of sessions.rows) {
    sessionByKey.set(`${x.group_id}:${x.kind}:${x.sort_order}`, x.id as number);
  }

  const marks = await db.query(
    `SELECT student_id, session_id, score FROM wiserfiles_assessment_marks`
  );
  const markMap = new Map<string, number | null>();
  for (const x of marks.rows) {
    markMap.set(`${x.student_id}:${x.session_id}`, x.score == null ? null : Number(x.score));
  }

  const rows: RosterMarkRow[] = members.rows.map((m) => {
    const studentNumber = m.student_id as string;
    const gid = m.group_id as string;
    const scoreFor = (c: RosterColumn): number | null => {
      const sid = sessionByKey.get(`${gid}:${c.kind}:${c.order}`);
      if (sid == null) return null;
      return markMap.has(`${studentNumber}:${sid}`) ? (markMap.get(`${studentNumber}:${sid}`) as number | null) : null;
    };
    const testScores = columns.filter((c) => c.kind === "test").map(scoreFor);
    const practicalScores = columns.filter((c) => c.kind === "practical").map(scoreFor);
    const test3Col = columns.find((c) => c.kind === "test" && c.order === 3);
    return {
      group: m.group_name as string,
      userId: m.user_id as string,
      name: (m.name as string).toUpperCase(),
      surname: (m.surname as string).toUpperCase(),
      programme: (m.programme as string).toUpperCase(),
      studentId: m.student_id as string,
      scores: columns.map(scoreFor).map((s) => s ?? 0),
      test3Capped: test3Col ? Number(capTest3(scoreFor(test3Col)).toFixed(1)) : 0,
      ca: Number(computeContinuousAssessment(testScores, practicalScores).toFixed(1)),
    };
  });

  return { columns, rows };
}

export type MarksSheetTable = {
  /** Full header row: No., Programme, ID number, Last name, First name,
   *  practicals, tests, Test 3 capped (when 3+ tests), CA, exams, Signature. */
  headers: string[];
  /** Row values aligned with `headers`; the Signature cell is always "". */
  rows: (string | number)[][];
};

/** Ordered, render-ready rows for the signable whole-course marks sheet.
 *  Column order matches the on-screen assessment sheet: practicals → tests →
 *  Test 3 capped → CA → exam, then an empty Signature. */
export function buildMarksSheetTable(data: {
  columns: RosterColumn[];
  rows: RosterMarkRow[];
}): MarksSheetTable {
  const practicals = data.columns.filter((c) => c.kind === "practical");
  const tests = data.columns.filter((c) => c.kind === "test");
  const exams = data.columns.filter((c) => c.kind === "exam");
  const hasTest3 = tests.length >= 3;
  const pCount = practicals.length;
  const tCount = tests.length;

  const headers = [
    "No.",
    "Programme",
    "ID number",
    "Last name",
    "First name",
    ...practicals.map((c) => c.title),
    ...tests.map((c) => c.title),
    ...(hasTest3 ? ["Test 3 capped"] : []),
    "CA",
    ...exams.map((c) => c.title),
    "Signature",
  ];

  const rows = data.rows.map((r, i) => [
    i + 1,
    r.programme,
    r.studentId,
    r.surname,
    r.name,
    ...r.scores.slice(0, pCount),
    ...r.scores.slice(pCount, pCount + tCount),
    ...(hasTest3 ? [r.test3Capped] : []),
    r.ca,
    ...r.scores.slice(pCount + tCount),
    "",
  ]);

  return { headers, rows };
}

export type StudentScoreRow = {
  id: number;
  title: string;
  maxMarks: number;
  score: number | null;
};

/** A student's own scores, keyed by the student number so one account can
 *  never see another student's marks. Sessions hidden by the admin's
 *  student-marks visibility setting are omitted entirely (see
 *  lib/student-marks-visibility.ts).
 *
 *  Returns practicals, tests, the derived "Test 3 capped" value, exam marks,
 *  and the computed Continuous Assessment (CA) summary. "Test 3 capped" and
 *  CA are null when hidden by the admin; exam marks default to hidden unless
 *  the admin explicitly enables them. */
export async function getStudentScores(
  groupId: string,
  studentNumber: string
): Promise<{
  practicals: StudentScoreRow[];
  tests: StudentScoreRow[];
  test3Capped: number | null;
  exams: StudentScoreRow[];
  ca: number | null;
}> {
  await ensureItems(groupId);
  const visibility = await getStudentMarksVisibility();

  const items = await db.query(
    `SELECT id, kind, title, max_marks, sort_order
     FROM wiserfiles_group_sessions
     WHERE group_id = $1 AND kind IN ('practical', 'test', 'exam')
     ORDER BY kind ASC, sort_order ASC, id ASC`,
    [groupId]
  );
  const visibleItems = items.rows.filter((x) =>
    isSessionVisible(x.kind as MarksKind, x.sort_order as number, visibility)
  );
  const marks = await db.query(
    `SELECT m.session_id, m.score
     FROM wiserfiles_assessment_marks m
     JOIN wiserfiles_group_sessions s ON s.id = m.session_id
     WHERE s.group_id = $1 AND m.student_id = $2`,
    [groupId, studentNumber]
  );
  const markMap = new Map<number, number | null>(
    marks.rows.map((x) => [x.session_id as number, x.score == null ? null : Number(x.score)])
  );
  const toRow = (x: {
    id: number;
    title: string;
    max_marks: number;
  }): StudentScoreRow => ({
    id: x.id,
    title: x.title as string,
    maxMarks: x.max_marks as number,
    score: markMap.get(x.id) ?? null,
  });

  // CA is derived from the full set of practical/test items (before the
  // visibility filter) so hiding one session never silently changes the
  // summary; the admin's hiddenCa toggle alone decides whether to show it.
  const ca = computeContinuousAssessment(
    items.rows.filter((x) => x.kind === "test").map((x) => markMap.get(x.id as number) ?? null),
    items.rows.filter((x) => x.kind === "practical").map((x) => markMap.get(x.id as number) ?? null)
  );

  // "Test 3 capped" only exists when the group actually has a Test 3 item;
  // otherwise there is nothing to cap, so it stays null.
  const test3Item = items.rows.find((x) => x.kind === "test" && (x.sort_order as number) === 3);
  const test3Capped =
    isTest3CappedVisible(visibility) && test3Item
      ? capTest3(markMap.get(test3Item.id as number) ?? null)
      : null;

  // Exam marks are their own release switch (hidden by default); the
  // practical/test kind/session toggles do not apply to them.
  const exams = isExamVisible(visibility)
    ? items.rows
        .filter((x) => x.kind === "exam")
        .map((x) => toRow(x as { id: number; title: string; max_marks: number }))
    : [];

  return {
    practicals: visibleItems.filter((x) => x.kind === "practical").map((x) => toRow(x as { id: number; title: string; max_marks: number })),
    tests: visibleItems.filter((x) => x.kind === "test").map((x) => toRow(x as { id: number; title: string; max_marks: number })),
    test3Capped,
    exams,
    ca: isCaVisible(visibility) ? ca : null,
  };
}
