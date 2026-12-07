import { beforeEach, describe, expect, it, vi } from "vitest";

const dbQueryMock = vi.hoisted(() => vi.fn());
const ensureMigratedMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  db: { query: dbQueryMock },
  ensureMigrated: ensureMigratedMock,
}));

import {
  ASSESSMENT_ITEMS,
  ASSESSMENT_WINDOWS_KEY,
  dateInAssessmentTimezone,
  getAssessmentWindows,
  isAssessmentLocked,
  isAssessmentLockedFor,
  setAssessmentWindows,
  type AssessmentWindow,
} from "./assessment-windows";

beforeEach(() => {
  vi.clearAllMocks();
  ensureMigratedMock.mockResolvedValue(undefined);
  dbQueryMock.mockResolvedValue({ rows: [], rowCount: 0 });
});

function utc(y: number, mo: number, d: number, h: number, mi: number): Date {
  return new Date(Date.UTC(y, mo - 1, d, h, mi));
}

describe("dateInAssessmentTimezone", () => {
  it("maps UTC instants onto the CAT (UTC+2) calendar date", () => {
    // 2025-05-01 22:30 UTC == 2025-05-02 00:30 in Africa/Mbabane.
    expect(dateInAssessmentTimezone(utc(2025, 5, 1, 22, 30))).toBe("2025-05-02");
    // 2025-05-01 21:30 UTC == 2025-05-01 23:30 in Africa/Mbabane.
    expect(dateInAssessmentTimezone(utc(2025, 5, 1, 21, 30))).toBe("2025-05-01");
  });
});

describe("isAssessmentLocked", () => {
  const now = utc(2025, 5, 15, 10, 0); // 2025-05-15 in CAT

  it("never locks a non-enforced window", () => {
    expect(
      isAssessmentLocked({ startDate: "2025-01-01", endDate: "2025-01-02", enforced: false }, now)
    ).toBe(false);
  });

  it("locks before the start date", () => {
    expect(
      isAssessmentLocked({ startDate: "2025-05-16", endDate: null, enforced: true }, now)
    ).toBe(true);
  });

  it("locks after the end date", () => {
    expect(
      isAssessmentLocked({ startDate: null, endDate: "2025-05-14", enforced: true }, now)
    ).toBe(true);
  });

  it("stays open inside the window (both edges inclusive)", () => {
    expect(
      isAssessmentLocked({ startDate: "2025-05-15", endDate: "2025-05-15", enforced: true }, now)
    ).toBe(false);
    expect(
      isAssessmentLocked({ startDate: "2025-05-01", endDate: "2025-05-31", enforced: true }, now)
    ).toBe(false);
  });

  it("stays open when enforced but no dates are set", () => {
    expect(
      isAssessmentLocked({ startDate: null, endDate: null, enforced: true }, now)
    ).toBe(false);
  });
});

describe("isAssessmentLockedFor", () => {
  const windows: AssessmentWindow[] = [
    { kind: "test", order: 2, startDate: "2025-01-01", endDate: "2025-01-02", enforced: true },
    { kind: "practical", order: 1, startDate: "2025-01-01", endDate: null, enforced: false },
  ];

  it("locks a matching enforced window outside its range", () => {
    expect(isAssessmentLockedFor(windows, "test", 2, utc(2025, 5, 1, 0, 0))).toBe(true);
  });

  it("does not lock a column with no configured window", () => {
    expect(isAssessmentLockedFor(windows, "exam", 1, utc(2025, 5, 1, 0, 0))).toBe(false);
  });

  it("does not lock a non-enforced configured window", () => {
    expect(isAssessmentLockedFor(windows, "practical", 1, utc(2025, 5, 1, 0, 0))).toBe(false);
  });
});

describe("getAssessmentWindows", () => {
  it("returns the default (not enforced) windows when nothing is stored", async () => {
    dbQueryMock.mockResolvedValue({ rows: [], rowCount: 0 });

    const windows = await getAssessmentWindows();

    expect(windows).toHaveLength(ASSESSMENT_ITEMS.length);
    expect(windows.every((w) => !w.enforced && w.startDate === null && w.endDate === null)).toBe(true);
    expect(windows.map((w) => `${w.kind}:${w.order}`)).toEqual(
      ASSESSMENT_ITEMS.map((a) => `${a.kind}:${a.order}`)
    );
  });

  it("parses stored windows and merges missing entries with defaults", async () => {
    dbQueryMock.mockResolvedValue({
      rows: [
        {
          value: JSON.stringify([
            { kind: "test", order: 3, startDate: "2025-06-01", endDate: "2025-06-07", enforced: true },
          ]),
        },
      ],
      rowCount: 1,
    });

    const windows = await getAssessmentWindows();

    const test3 = windows.find((w) => w.kind === "test" && w.order === 3);
    expect(test3).toEqual({
      kind: "test",
      order: 3,
      startDate: "2025-06-01",
      endDate: "2025-06-07",
      enforced: true,
    });
    const practical1 = windows.find((w) => w.kind === "practical" && w.order === 1);
    expect(practical1).toEqual({
      kind: "practical",
      order: 1,
      startDate: null,
      endDate: null,
      enforced: false,
    });
  });

  it("drops malformed stored values back to defaults", async () => {
    dbQueryMock.mockResolvedValue({
      rows: [{ value: JSON.stringify([{ kind: "nope", order: 99, enforced: true }]) }],
      rowCount: 1,
    });

    const windows = await getAssessmentWindows();
    expect(windows.every((w) => !w.enforced)).toBe(true);
  });
});

describe("setAssessmentWindows", () => {
  it("persists a sanitized full window list under the settings key", async () => {
    await setAssessmentWindows([
      { kind: "test", order: 1, startDate: "2025-06-01", endDate: "2025-06-07", enforced: true },
    ]);

    expect(dbQueryMock).toHaveBeenCalledTimes(1);
    const [sql, params] = dbQueryMock.mock.calls[0];
    expect(String(sql)).toContain("wiserfiles_settings");
    expect(params[0]).toBe(ASSESSMENT_WINDOWS_KEY);

    const persisted = JSON.parse(params[1]) as AssessmentWindow[];
    expect(persisted).toHaveLength(ASSESSMENT_ITEMS.length);
    const test1 = persisted.find((w) => w.kind === "test" && w.order === 1);
    expect(test1).toEqual({
      kind: "test",
      order: 1,
      startDate: "2025-06-01",
      endDate: "2025-06-07",
      enforced: true,
    });
    // Unmentioned assessments are stored as not enforced.
    const exam = persisted.find((w) => w.kind === "exam");
    expect(exam).toEqual({ kind: "exam", order: 1, startDate: null, endDate: null, enforced: false });
  });
});
