import { beforeEach, describe, expect, it, vi } from "vitest";

const dbQueryMock = vi.hoisted(() => vi.fn());
const ensureMigratedMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  db: { query: dbQueryMock },
  ensureMigrated: ensureMigratedMock,
}));

import {
  DEFAULT_STUDENT_MARKS_VISIBILITY,
  STUDENT_MARKS_VISIBILITY_KEY,
  getStudentMarksVisibility,
  isCaVisible,
  isExamVisible,
  isSessionVisible,
  isTest3CappedVisible,
  listAssessmentSessions,
  type StudentMarksVisibility,
} from "./student-marks-visibility";

beforeEach(() => {
  vi.clearAllMocks();
  ensureMigratedMock.mockResolvedValue(undefined);
});

describe("isSessionVisible", () => {
  const config: StudentMarksVisibility = {
    hiddenKinds: ["practical"],
    hiddenSessions: [{ kind: "test", order: 2 }],
    hiddenCa: false,
    hiddenTest3Capped: false,
    hiddenExam: true,
  };

  it("hides a whole hidden kind", () => {
    expect(isSessionVisible("practical", 1, config)).toBe(false);
  });

  it("hides a single hidden session", () => {
    expect(isSessionVisible("test", 2, config)).toBe(false);
  });

  it("keeps everything else visible", () => {
    expect(isSessionVisible("test", 1, config)).toBe(true);
    expect(isSessionVisible("test", 3, config)).toBe(true);
  });
});

describe("isCaVisible", () => {
  it("shows the CA column unless hiddenCa is set", () => {
    expect(isCaVisible({ hiddenKinds: [], hiddenSessions: [], hiddenCa: false, hiddenTest3Capped: false, hiddenExam: true })).toBe(true);
    expect(isCaVisible({ hiddenKinds: [], hiddenSessions: [], hiddenCa: true, hiddenTest3Capped: false, hiddenExam: true })).toBe(false);
  });
});

describe("isTest3CappedVisible", () => {
  it("shows Test 3 capped unless hiddenTest3Capped is set", () => {
    expect(isTest3CappedVisible({ hiddenKinds: [], hiddenSessions: [], hiddenCa: false, hiddenTest3Capped: false, hiddenExam: true })).toBe(true);
    expect(isTest3CappedVisible({ hiddenKinds: [], hiddenSessions: [], hiddenCa: false, hiddenTest3Capped: true, hiddenExam: true })).toBe(false);
  });
});

describe("isExamVisible", () => {
  it("hides the exam unless the admin explicitly enables it", () => {
    expect(isExamVisible({ hiddenKinds: [], hiddenSessions: [], hiddenCa: false, hiddenTest3Capped: false, hiddenExam: true })).toBe(false);
    expect(isExamVisible({ hiddenKinds: [], hiddenSessions: [], hiddenCa: false, hiddenTest3Capped: false, hiddenExam: false })).toBe(true);
  });
});

describe("defaults", () => {
  it("are safe: practicals/tests/Test 3 capped/CA visible, exam hidden by default", () => {
    expect(DEFAULT_STUDENT_MARKS_VISIBILITY.hiddenKinds).toEqual([]);
    expect(DEFAULT_STUDENT_MARKS_VISIBILITY.hiddenSessions).toEqual([]);
    expect(DEFAULT_STUDENT_MARKS_VISIBILITY.hiddenCa).toBe(false);
    expect(DEFAULT_STUDENT_MARKS_VISIBILITY.hiddenTest3Capped).toBe(false);
    expect(DEFAULT_STUDENT_MARKS_VISIBILITY.hiddenExam).toBe(true);
  });
});

describe("getStudentMarksVisibility", () => {
  it("returns defaults when no setting is stored", async () => {
    dbQueryMock.mockResolvedValue({ rows: [], rowCount: 0 });
    expect(await getStudentMarksVisibility()).toEqual(DEFAULT_STUDENT_MARKS_VISIBILITY);
    expect(dbQueryMock).toHaveBeenCalledWith(
      expect.stringContaining("SELECT value FROM wiserfiles_settings WHERE key = $1"),
      [STUDENT_MARKS_VISIBILITY_KEY]
    );
  });

  it("parses a stored config and drops malformed entries", async () => {
    dbQueryMock.mockResolvedValue({
      rows: [
        {
          value: JSON.stringify({
            hiddenKinds: ["test", "bogus"],
            hiddenSessions: [{ kind: "practical", order: 3 }, null, { kind: "test", order: "x" }],
          }),
        },
      ],
      rowCount: 1,
    });
    expect(await getStudentMarksVisibility()).toEqual({
      hiddenKinds: ["test"],
      hiddenSessions: [{ kind: "practical", order: 3 }],
      hiddenCa: false,
      hiddenTest3Capped: false,
      hiddenExam: true,
    });
  });

  it("parses hiddenCa and defaults it to false when absent", async () => {
    dbQueryMock.mockResolvedValue({
      rows: [
        {
          value: JSON.stringify({ hiddenKinds: [], hiddenSessions: [], hiddenCa: true }),
        },
      ],
      rowCount: 1,
    });
    expect((await getStudentMarksVisibility()).hiddenCa).toBe(true);

    dbQueryMock.mockResolvedValue({
      rows: [{ value: JSON.stringify({ hiddenKinds: [], hiddenSessions: [] }) }],
      rowCount: 1,
    });
    expect((await getStudentMarksVisibility()).hiddenCa).toBe(false);
  });

  it("parses the Test 3 capped and exam flags, defaulting exam to hidden", async () => {
    dbQueryMock.mockResolvedValue({
      rows: [
        {
          value: JSON.stringify({
            hiddenKinds: [],
            hiddenSessions: [],
            hiddenTest3Capped: true,
            hiddenExam: false,
          }),
        },
      ],
      rowCount: 1,
    });
    const parsed = await getStudentMarksVisibility();
    expect(parsed.hiddenTest3Capped).toBe(true);
    expect(parsed.hiddenExam).toBe(false);

    // Absent exam flag stays hidden (safe default).
    dbQueryMock.mockResolvedValue({
      rows: [{ value: JSON.stringify({ hiddenKinds: [], hiddenSessions: [] }) }],
      rowCount: 1,
    });
    expect((await getStudentMarksVisibility()).hiddenExam).toBe(true);
    expect((await getStudentMarksVisibility()).hiddenTest3Capped).toBe(false);
  });

  it("falls back to defaults on invalid JSON", async () => {
    dbQueryMock.mockResolvedValue({ rows: [{ value: "not-json" }], rowCount: 1 });
    expect(await getStudentMarksVisibility()).toEqual(DEFAULT_STUDENT_MARKS_VISIBILITY);
  });
});

describe("listAssessmentSessions", () => {
  it("returns distinct practical/test sessions across groups", async () => {
    dbQueryMock.mockResolvedValue({
      rows: [
        { kind: "practical", sort_order: 1, title: "Practical 1" },
        { kind: "test", sort_order: 2, title: "Test 2" },
      ],
      rowCount: 2,
    });
    expect(await listAssessmentSessions()).toEqual({
      practicals: [{ order: 1, title: "Practical 1" }],
      tests: [{ order: 2, title: "Test 2" }],
    });
  });
});
