import { beforeEach, describe, expect, it, vi } from "vitest";

const requireDashboardAccessMock = vi.hoisted(() => vi.fn());
const getAssessmentWindowsMock = vi.hoisted(() => vi.fn());
const setAssessmentWindowsMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/dashboard-access", () => ({
  requireDashboardAccess: requireDashboardAccessMock,
}));

vi.mock("@/lib/assessment-windows", () => ({
  getAssessmentWindows: getAssessmentWindowsMock,
  setAssessmentWindows: setAssessmentWindowsMock,
}));

import { GET, POST } from "./route";

const WINDOWS = [
  { kind: "test", order: 1, startDate: "2025-06-01", endDate: "2025-06-07", enforced: true },
];

beforeEach(() => {
  vi.clearAllMocks();
  requireDashboardAccessMock.mockResolvedValue({
    error: null,
    status: 200,
    userId: "admin1",
    email: "admin@example.com",
    role: "admin",
  });
  getAssessmentWindowsMock.mockResolvedValue(WINDOWS);
  setAssessmentWindowsMock.mockResolvedValue(undefined);
});

function postRequest(body: unknown) {
  return new Request("http://localhost:3000/api/assessment-windows", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("assessment windows GET", () => {
  it("returns the windows for an admin", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.windows).toEqual(WINDOWS);
  });

  it("rejects non-admins with 403", async () => {
    requireDashboardAccessMock.mockResolvedValue({ error: "Admin access required.", status: 403 });

    const res = await GET();
    expect(res.status).toBe(403);
    expect(getAssessmentWindowsMock).not.toHaveBeenCalled();
  });
});

describe("assessment windows POST", () => {
  it("persists the windows for an admin", async () => {
    const res = await POST(postRequest({ windows: WINDOWS }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(setAssessmentWindowsMock).toHaveBeenCalledWith(WINDOWS);
  });

  it("rejects a payload without a windows array with 400", async () => {
    const res = await POST(postRequest({}));
    expect(res.status).toBe(400);
    expect(setAssessmentWindowsMock).not.toHaveBeenCalled();
  });

  it("rejects non-admins with 403", async () => {
    requireDashboardAccessMock.mockResolvedValue({ error: "Admin access required.", status: 403 });

    const res = await POST(postRequest({ windows: WINDOWS }));
    expect(res.status).toBe(403);
    expect(setAssessmentWindowsMock).not.toHaveBeenCalled();
  });
});
