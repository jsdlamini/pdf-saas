import { beforeEach, describe, expect, it, vi } from "vitest";

const requireDashboardAccessMock = vi.hoisted(() => vi.fn());
const getStudentMarksVisibilityMock = vi.hoisted(() => vi.fn());
const setStudentMarksVisibilityMock = vi.hoisted(() => vi.fn());
const listAssessmentSessionsMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/dashboard-access", () => ({
  requireDashboardAccess: requireDashboardAccessMock,
}));

vi.mock("@/lib/student-marks-visibility", () => ({
  getStudentMarksVisibility: getStudentMarksVisibilityMock,
  setStudentMarksVisibility: setStudentMarksVisibilityMock,
  listAssessmentSessions: listAssessmentSessionsMock,
}));

import { GET, POST } from "./route";

const CONFIG = { hiddenKinds: ["test"], hiddenSessions: [{ kind: "practical", order: 2 }] };

beforeEach(() => {
  vi.clearAllMocks();
  requireDashboardAccessMock.mockResolvedValue({
    error: null,
    status: 200,
    userId: "admin1",
    email: "admin@example.com",
    role: "admin",
  });
  getStudentMarksVisibilityMock.mockResolvedValue(CONFIG);
  setStudentMarksVisibilityMock.mockResolvedValue(undefined);
  listAssessmentSessionsMock.mockResolvedValue({
    practicals: [{ order: 1, title: "Practical 1" }],
    tests: [{ order: 1, title: "Test 1" }],
  });
});

describe("student marks visibility GET", () => {
  it("returns the config and session list for an admin", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.config).toEqual(CONFIG);
    expect(json.practicals).toEqual([{ order: 1, title: "Practical 1" }]);
    expect(json.tests).toEqual([{ order: 1, title: "Test 1" }]);
  });

  it("falls back to default session lists when none exist yet", async () => {
    listAssessmentSessionsMock.mockResolvedValue({ practicals: [], tests: [] });

    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.practicals).toEqual([
      { order: 1, title: "Practical 1" },
      { order: 2, title: "Practical 2" },
      { order: 3, title: "Practical 3" },
      { order: 4, title: "Practical 4" },
    ]);
    expect(json.tests).toEqual([
      { order: 1, title: "Test 1" },
      { order: 2, title: "Test 2" },
      { order: 3, title: "Test 3" },
    ]);
  });

  it("rejects non-admins with 403", async () => {
    requireDashboardAccessMock.mockResolvedValue({ error: "Admin access required.", status: 403 });

    const res = await GET();
    expect(res.status).toBe(403);
    expect(getStudentMarksVisibilityMock).not.toHaveBeenCalled();
  });
});

describe("student marks visibility POST", () => {
  it("persists the config for an admin", async () => {
    const res = await POST(
      new Request("http://localhost:3000/api/student-marks-visibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: CONFIG }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: true });
    expect(setStudentMarksVisibilityMock).toHaveBeenCalledWith(CONFIG);
  });

  it("rejects a payload without a config with 400", async () => {
    const res = await POST(
      new Request("http://localhost:3000/api/student-marks-visibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(res.status).toBe(400);
    expect(setStudentMarksVisibilityMock).not.toHaveBeenCalled();
  });

  it("rejects non-admins with 403", async () => {
    requireDashboardAccessMock.mockResolvedValue({ error: "Admin access required.", status: 403 });

    const res = await POST(
      new Request("http://localhost:3000/api/student-marks-visibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: CONFIG }),
      })
    );
    expect(res.status).toBe(403);
    expect(setStudentMarksVisibilityMock).not.toHaveBeenCalled();
  });
});
