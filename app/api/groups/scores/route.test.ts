import { beforeEach, describe, expect, it, vi } from "vitest";

const authMock = vi.hoisted(() => vi.fn());
const dbQueryMock = vi.hoisted(() => vi.fn());
const getStudentScoresMock = vi.hoisted(() => vi.fn());

vi.mock("@clerk/nextjs/server", () => ({
  auth: authMock,
}));

vi.mock("@/lib/db", () => ({
  db: { query: dbQueryMock },
}));

vi.mock("@/lib/assess-store", () => ({
  getStudentScores: getStudentScoresMock,
}));

import { GET } from "./route";

function getRequest(url: string) {
  return new Request(url);
}

const SCORES_PAYLOAD = {
  practicals: [{ id: 11, title: "Practical 1", maxMarks: 10, score: 8 }],
  tests: [{ id: 21, title: "Test 1", maxMarks: 10, score: 7 }],
};

beforeEach(() => {
  vi.clearAllMocks();
  authMock.mockResolvedValue({ userId: "student1" });
  getStudentScoresMock.mockResolvedValue(SCORES_PAYLOAD);
});

describe("groups scores GET", () => {
  it("returns a course-scoped group member's own marks", async () => {
    // The member row is keyed by (group_id, user_id); course scoping must not
    // change this lookup. The sampled production case is a student who is a
    // member of a course-scoped group (group-a → CSC111) with a Test 1 mark.
    dbQueryMock.mockResolvedValue({
      rows: [{ student_id: "202705214" }],
      rowCount: 1,
    });

    const res = await GET(
      getRequest("http://localhost:3000/api/groups/scores?group=group-a")
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual(SCORES_PAYLOAD);
    expect(dbQueryMock).toHaveBeenCalledWith(
      expect.stringContaining(
        "SELECT student_id FROM wiserfiles_group_members WHERE group_id = $1 AND user_id = $2"
      ),
      ["group-a", "student1"]
    );
    // Marks are keyed by the member's student number, not the Clerk account.
    expect(getStudentScoresMock).toHaveBeenCalledWith("group-a", "202705214");
  });

  it("rejects a non-member with 403", async () => {
    dbQueryMock.mockResolvedValue({ rows: [], rowCount: 0 });

    const res = await GET(
      getRequest("http://localhost:3000/api/groups/scores?group=group-a")
    );

    expect(res.status).toBe(403);
    expect(getStudentScoresMock).not.toHaveBeenCalled();
  });

  it("rejects a missing group param with 400", async () => {
    const res = await GET(
      getRequest("http://localhost:3000/api/groups/scores")
    );

    expect(res.status).toBe(400);
    expect(dbQueryMock).not.toHaveBeenCalled();
  });

  it("rejects signed-out requests with 401", async () => {
    authMock.mockResolvedValue({ userId: null });

    const res = await GET(
      getRequest("http://localhost:3000/api/groups/scores?group=group-a")
    );

    expect(res.status).toBe(401);
    expect(dbQueryMock).not.toHaveBeenCalled();
  });
});
