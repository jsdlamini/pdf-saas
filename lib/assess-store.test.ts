import { beforeEach, describe, expect, it, vi } from "vitest";

const dbQueryMock = vi.hoisted(() => vi.fn());
const ensureMigratedMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  db: { query: dbQueryMock },
  ensureMigrated: ensureMigratedMock,
}));

import {
  decodeClassItemId,
  encodeClassItemId,
  getAssessment,
  getAssessmentForClass,
  getStudentScores,
  resolveClassMarks,
} from "./assess-store";

beforeEach(() => {
  vi.clearAllMocks();
  ensureMigratedMock.mockResolvedValue(undefined);
});

describe("getStudentScores", () => {
  it("returns a course-scoped group member's marks keyed by student number", async () => {
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("session_count, test_count, exam_count FROM wiserfiles_groups")) {
        return { rows: [{ session_count: 1, test_count: 1, exam_count: 0 }], rowCount: 1 };
      }
      if (sql.includes("SELECT id, kind FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical" },
            { id: 21, kind: "test" },
          ],
          rowCount: 2,
        };
      }
      if (sql.includes("kind IN ('practical', 'test', 'exam')")) {
        return {
          rows: [
            { id: 11, kind: "practical", title: "Practical 1", max_marks: 10, sort_order: 1 },
            { id: 21, kind: "test", title: "Test 1", max_marks: 10, sort_order: 1 },
          ],
          rowCount: 2,
        };
      }
      if (sql.includes("JOIN wiserfiles_group_sessions s ON s.id = m.session_id")) {
        return { rows: [{ session_id: 21, score: 7 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    const scores = await getStudentScores("group-a", "202705214");

    expect(scores).toEqual({
      practicals: [{ id: 11, title: "Practical 1", maxMarks: 10, score: null }],
      tests: [{ id: 21, title: "Test 1", maxMarks: 10, score: 7 }],
      test3Capped: null,
      exams: [],
      ca: 4.2,
    });
    // Marks must be scoped to the group + student number (not the account),
    // and the exam stays hidden by default.
    const marksCall = dbQueryMock.mock.calls.find((c) =>
      String(c[0]).includes("JOIN wiserfiles_group_sessions s ON s.id = m.session_id")
    );
    expect(marksCall?.[1]).toEqual(["group-a", "202705214"]);
  });

  it("omits sessions hidden by the student-marks visibility setting", async () => {
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("SELECT value FROM wiserfiles_settings")) {
        return {
          rows: [
            {
              value: JSON.stringify({
                hiddenKinds: [],
                hiddenSessions: [{ kind: "test", order: 2 }],
              }),
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes("session_count, test_count, exam_count FROM wiserfiles_groups")) {
        return { rows: [{ session_count: 1, test_count: 3, exam_count: 0 }], rowCount: 1 };
      }
      if (sql.includes("SELECT id, kind FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical" },
            { id: 21, kind: "test" },
            { id: 22, kind: "test" },
            { id: 23, kind: "test" },
          ],
          rowCount: 4,
        };
      }
      if (sql.includes("kind IN ('practical', 'test', 'exam')")) {
        return {
          rows: [
            { id: 11, kind: "practical", title: "Practical 1", max_marks: 10, sort_order: 1 },
            { id: 21, kind: "test", title: "Test 1", max_marks: 10, sort_order: 1 },
            { id: 22, kind: "test", title: "Test 2", max_marks: 10, sort_order: 2 },
            { id: 23, kind: "test", title: "Test 3", max_marks: 10, sort_order: 3 },
          ],
          rowCount: 4,
        };
      }
      if (sql.includes("JOIN wiserfiles_group_sessions s ON s.id = m.session_id")) {
        return { rows: [{ session_id: 22, score: 7 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    const scores = await getStudentScores("group-a", "202705214");

    expect(scores).toEqual({
      practicals: [{ id: 11, title: "Practical 1", maxMarks: 10, score: null }],
      tests: [
        { id: 21, title: "Test 1", maxMarks: 10, score: null },
        { id: 23, title: "Test 3", maxMarks: 10, score: null },
      ],
      test3Capped: 0,
      exams: [],
      ca: 2.1,
    });
  });

  it("computes CA from capped Test 3 and all practicals", async () => {
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("session_count, test_count, exam_count FROM wiserfiles_groups")) {
        return { rows: [{ session_count: 4, test_count: 3, exam_count: 0 }], rowCount: 1 };
      }
      if (sql.includes("SELECT id, kind FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical" },
            { id: 12, kind: "practical" },
            { id: 13, kind: "practical" },
            { id: 14, kind: "practical" },
            { id: 21, kind: "test" },
            { id: 22, kind: "test" },
            { id: 23, kind: "test" },
          ],
          rowCount: 7,
        };
      }
      if (sql.includes("kind IN ('practical', 'test', 'exam')")) {
        return {
          rows: [
            { id: 11, kind: "practical", title: "Practical 1", max_marks: 10, sort_order: 1 },
            { id: 12, kind: "practical", title: "Practical 2", max_marks: 10, sort_order: 2 },
            { id: 13, kind: "practical", title: "Practical 3", max_marks: 10, sort_order: 3 },
            { id: 14, kind: "practical", title: "Practical 4", max_marks: 10, sort_order: 4 },
            { id: 21, kind: "test", title: "Test 1", max_marks: 10, sort_order: 1 },
            { id: 22, kind: "test", title: "Test 2", max_marks: 10, sort_order: 2 },
            { id: 23, kind: "test", title: "Test 3", max_marks: 10, sort_order: 3 },
          ],
          rowCount: 7,
        };
      }
      if (sql.includes("JOIN wiserfiles_group_sessions s ON s.id = m.session_id")) {
        // Tests: 80, 70, 90 → Test 3 capped to 50. Practicals: 50, 60, 70, 80.
        return {
          rows: [
            { session_id: 21, score: 80 },
            { session_id: 22, score: 70 },
            { session_id: 23, score: 90 },
            { session_id: 11, score: 50 },
            { session_id: 12, score: 60 },
            { session_id: 13, score: 70 },
            { session_id: 14, score: 80 },
          ],
          rowCount: 7,
        };
      }
      return { rows: [], rowCount: 0 };
    });

    const scores = await getStudentScores("group-a", "202705214");

    // Best 2 of [80, 70, min(90, 50)=50] = [80, 70] → avg 75 → 0.6 × 75 = 45.
    // Practicals avg = (50+60+70+80)/4 = 65 → 0.4 × 65 = 26.
    // CA = 45 + 26 = 71.
    expect(scores.ca).toBeCloseTo(71, 5);
  });

  it("omits the CA column when the admin hides it", async () => {
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("SELECT value FROM wiserfiles_settings")) {
        return {
          rows: [
            { value: JSON.stringify({ hiddenKinds: [], hiddenSessions: [], hiddenCa: true }) },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes("session_count, test_count, exam_count FROM wiserfiles_groups")) {
        return { rows: [{ session_count: 1, test_count: 1, exam_count: 0 }], rowCount: 1 };
      }
      if (sql.includes("SELECT id, kind FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical" },
            { id: 21, kind: "test" },
          ],
          rowCount: 2,
        };
      }
      if (sql.includes("kind IN ('practical', 'test', 'exam')")) {
        return {
          rows: [
            { id: 11, kind: "practical", title: "Practical 1", max_marks: 10, sort_order: 1 },
            { id: 21, kind: "test", title: "Test 1", max_marks: 10, sort_order: 1 },
          ],
          rowCount: 2,
        };
      }
      if (sql.includes("JOIN wiserfiles_group_sessions s ON s.id = m.session_id")) {
        return { rows: [{ session_id: 21, score: 7 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    const scores = await getStudentScores("group-a", "202705214");

    expect(scores.ca).toBeNull();
  });

  it("includes exam marks only when the admin releases them", async () => {
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("SELECT value FROM wiserfiles_settings")) {
        return {
          rows: [{ value: JSON.stringify({ hiddenKinds: [], hiddenSessions: [], hiddenExam: false }) }],
          rowCount: 1,
        };
      }
      if (sql.includes("session_count, test_count, exam_count FROM wiserfiles_groups")) {
        return { rows: [{ session_count: 1, test_count: 1, exam_count: 1 }], rowCount: 1 };
      }
      if (sql.includes("SELECT id, kind FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical" },
            { id: 21, kind: "test" },
            { id: 31, kind: "exam" },
          ],
          rowCount: 3,
        };
      }
      if (sql.includes("kind IN ('practical', 'test', 'exam')")) {
        return {
          rows: [
            { id: 11, kind: "practical", title: "Practical 1", max_marks: 10, sort_order: 1 },
            { id: 21, kind: "test", title: "Test 1", max_marks: 10, sort_order: 1 },
            { id: 31, kind: "exam", title: "Exam 1", max_marks: 100, sort_order: 1 },
          ],
          rowCount: 3,
        };
      }
      if (sql.includes("JOIN wiserfiles_group_sessions s ON s.id = m.session_id")) {
        return {
          rows: [
            { session_id: 21, score: 7 },
            { session_id: 31, score: 62 },
          ],
          rowCount: 2,
        };
      }
      return { rows: [], rowCount: 0 };
    });

    const scores = await getStudentScores("group-a", "202705214");

    expect(scores.exams).toEqual([{ id: 31, title: "Exam 1", maxMarks: 100, score: 62 }]);
    expect(scores.ca).not.toBeNull();
  });

  it("hides Test 3 capped when the admin disables it", async () => {
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("SELECT value FROM wiserfiles_settings")) {
        return {
          rows: [
            {
              value: JSON.stringify({
                hiddenKinds: [],
                hiddenSessions: [],
                hiddenTest3Capped: true,
              }),
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes("session_count, test_count, exam_count FROM wiserfiles_groups")) {
        return { rows: [{ session_count: 1, test_count: 3, exam_count: 0 }], rowCount: 1 };
      }
      if (sql.includes("SELECT id, kind FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical" },
            { id: 21, kind: "test" },
            { id: 22, kind: "test" },
            { id: 23, kind: "test" },
          ],
          rowCount: 4,
        };
      }
      if (sql.includes("kind IN ('practical', 'test', 'exam')")) {
        return {
          rows: [
            { id: 11, kind: "practical", title: "Practical 1", max_marks: 10, sort_order: 1 },
            { id: 21, kind: "test", title: "Test 1", max_marks: 10, sort_order: 1 },
            { id: 22, kind: "test", title: "Test 2", max_marks: 10, sort_order: 2 },
            { id: 23, kind: "test", title: "Test 3", max_marks: 10, sort_order: 3 },
          ],
          rowCount: 4,
        };
      }
      if (sql.includes("JOIN wiserfiles_group_sessions s ON s.id = m.session_id")) {
        return { rows: [{ session_id: 23, score: 90 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    const scores = await getStudentScores("group-a", "202705214");

    expect(scores.test3Capped).toBeNull();
  });
});

describe("encodeClassItemId / decodeClassItemId", () => {
  it("round-trips every kind and order", () => {
    for (const kind of ["practical", "test", "exam"] as const) {
      for (const order of [1, 2, 3, 4, 12]) {
        const id = encodeClassItemId(kind, order);
        expect(decodeClassItemId(id)).toEqual({ kind, order });
      }
    }
  });

  it("keeps ids distinct across kinds", () => {
    expect(encodeClassItemId("practical", 1)).not.toBe(encodeClassItemId("test", 1));
    expect(encodeClassItemId("test", 1)).not.toBe(encodeClassItemId("exam", 1));
  });
});

describe("resolveClassMarks", () => {
  it("maps each student's mark to their own group's session", () => {
    const groupByStudent = new Map([
      ["S001", "group-a"],
      ["S002", "group-b"],
    ]);
    const sessionByKey = new Map([
      ["group-a:practical:1", 11],
      ["group-a:test:1", 12],
      ["group-b:practical:1", 21],
      ["group-b:test:1", 22],
    ]);
    const marks = [
      { itemId: encodeClassItemId("practical", 1), studentId: "S001", score: 8 },
      { itemId: encodeClassItemId("practical", 1), studentId: "S002", score: 9 },
      { itemId: encodeClassItemId("test", 1), studentId: "S001", score: 7 },
    ];
    expect(resolveClassMarks(marks, groupByStudent, sessionByKey)).toEqual([
      { sessionId: 11, studentId: "S001", score: 8 },
      { sessionId: 21, studentId: "S002", score: 9 },
      { sessionId: 12, studentId: "S001", score: 7 },
    ]);
  });

  it("drops marks for unknown students or missing sessions", () => {
    const groupByStudent = new Map([["S001", "group-a"]]);
    const sessionByKey = new Map([["group-a:practical:1", 11]]);
    const marks = [
      { itemId: encodeClassItemId("practical", 1), studentId: "S001", score: 5 },
      { itemId: encodeClassItemId("practical", 1), studentId: "S999", score: 5 },
      { itemId: encodeClassItemId("exam", 1), studentId: "S001", score: 5 },
    ];
    expect(resolveClassMarks(marks, groupByStudent, sessionByKey)).toEqual([
      { sessionId: 11, studentId: "S001", score: 5 },
    ]);
  });
});

describe("getAssessment / getAssessmentForClass student de-duplication", () => {
  it("renders a per-group student once even when duplicate membership rows exist", async () => {
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("session_count, test_count, exam_count FROM wiserfiles_groups")) {
        return { rows: [{ session_count: 1, test_count: 1, exam_count: 1 }], rowCount: 1 };
      }
      if (sql.includes("SELECT id, kind FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical" },
            { id: 21, kind: "test" },
            { id: 31, kind: "exam" },
          ],
          rowCount: 3,
        };
      }
      if (sql.includes("FROM wiserfiles_group_members")) {
        return {
          rows: [
            { user_id: "u1", name: "Thembinkosi", surname: "Mncina", student_id: "202707515", programme: "BSc" },
            { user_id: "u2", name: "Thembinkosi", surname: "Mncina", student_id: "202707515", programme: "BSc" },
          ],
          rowCount: 2,
        };
      }
      if (sql.includes("SELECT id, kind, title, max_marks FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical", title: "Practical 1", max_marks: 10 },
            { id: 21, kind: "test", title: "Test 1", max_marks: 10 },
            { id: 31, kind: "exam", title: "Exam 1", max_marks: 10 },
          ],
          rowCount: 3,
        };
      }
      if (sql.includes("JOIN wiserfiles_group_sessions s ON s.id = m.session_id")) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [], rowCount: 0 };
    });

    const data = await getAssessment("group-b");

    expect(data.students).toHaveLength(1);
    expect(data.students[0]).toMatchObject({ studentId: "202707515", userId: "u1" });
  });

  it("renders a whole-class student once even when duplicate membership rows exist", async () => {
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("SELECT id FROM wiserfiles_groups WHERE course_id")) {
        return { rows: [{ id: "group-b" }], rowCount: 1 };
      }
      if (sql.includes("session_count, test_count, exam_count FROM wiserfiles_groups")) {
        return { rows: [{ session_count: 1, test_count: 1, exam_count: 1 }], rowCount: 1 };
      }
      if (sql.includes("SELECT id, kind FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical" },
            { id: 21, kind: "test" },
            { id: 31, kind: "exam" },
          ],
          rowCount: 3,
        };
      }
      if (sql.includes("FROM wiserfiles_group_members m")) {
        return {
          rows: [
            { user_id: "u1", name: "Thembinkosi", surname: "Mncina", student_id: "202707515", programme: "BSc", group_id: "group-b", group_name: "Group B" },
            { user_id: "u2", name: "Thembinkosi", surname: "Mncina", student_id: "202707515", programme: "BSc", group_id: "group-b", group_name: "Group B" },
          ],
          rowCount: 2,
        };
      }
      if (sql.includes("MAX(s.title) AS title")) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes("SELECT s.group_id, s.kind, s.sort_order, s.id")) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes("SELECT student_id, session_id, score FROM wiserfiles_assessment_marks")) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [], rowCount: 0 };
    });

    const data = await getAssessmentForClass(1);

    expect(data.students).toHaveLength(1);
    expect(data.students[0]).toMatchObject({ studentId: "202707515", group: "Group B" });
  });

  it("keeps distinct accounts with an empty student number separate", async () => {
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("session_count, test_count, exam_count FROM wiserfiles_groups")) {
        return { rows: [{ session_count: 1, test_count: 1, exam_count: 1 }], rowCount: 1 };
      }
      if (sql.includes("SELECT id, kind FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical" },
            { id: 21, kind: "test" },
            { id: 31, kind: "exam" },
          ],
          rowCount: 3,
        };
      }
      if (sql.includes("FROM wiserfiles_group_members")) {
        return {
          rows: [
            { user_id: "u1", name: "A", surname: "One", student_id: "", programme: "" },
            { user_id: "u2", name: "B", surname: "Two", student_id: "", programme: "" },
          ],
          rowCount: 2,
        };
      }
      if (sql.includes("SELECT id, kind, title, max_marks FROM wiserfiles_group_sessions")) {
        return {
          rows: [
            { id: 11, kind: "practical", title: "Practical 1", max_marks: 10 },
            { id: 21, kind: "test", title: "Test 1", max_marks: 10 },
            { id: 31, kind: "exam", title: "Exam 1", max_marks: 10 },
          ],
          rowCount: 3,
        };
      }
      if (sql.includes("JOIN wiserfiles_group_sessions s ON s.id = m.session_id")) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [], rowCount: 0 };
    });

    const data = await getAssessment("group-b");

    expect(data.students).toHaveLength(2);
  });
});
