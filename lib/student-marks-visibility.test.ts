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
  isSessionVisible,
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
    expect(isCaVisible({ hiddenKinds: [], hiddenSessions: [], hiddenCa: false })).toBe(true);
    expect(isCaVisible({ hiddenKinds: [], hiddenSessions: [], hiddenCa: true })).toBe(false);
  });
});

describe("defaults", () => {
  it("are safe: nothing hidden by default", () => {
    expect(DEFAULT_STUDENT_MARKS_VISIBILITY.hiddenKinds).toEqual([]);
    expect(DEFAULT_STUDENT_MARKS_VISIBILITY.hiddenSessions).toEqual([]);
    expect(DEFAULT_STUDENT_MARKS_VISIBILITY.hiddenCa).toBe(false);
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
