import { beforeEach, describe, expect, it, vi } from "vitest";

const dbQueryMock = vi.hoisted(() => vi.fn());
const ensureMigratedMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  db: { query: dbQueryMock },
  ensureMigrated: ensureMigratedMock,
  ASSISTANT_GROUP_STAFF_BACKFILL: "ASSISTANT_GROUP_STAFF_BACKFILL",
}));

import { deleteGroupMember, updateGroupMember, ensureAssistantGroupStaffBackfill, listGroups } from "./groups-store";

function memberRow(studentId = "123456") {
  return { rows: [{ student_id: studentId }], rowCount: 1 };
}

function empty() {
  return { rows: [], rowCount: 0 };
}

beforeEach(() => {
  vi.clearAllMocks();
  ensureMigratedMock.mockResolvedValue(undefined);
});

describe("listGroups", () => {
  function seedGroupsDb() {
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("SELECT id FROM wiserfiles_courses WHERE code = 'CSC111'")) {
        return { rows: [{ id: 1 }], rowCount: 1 };
      }
      if (sql.startsWith("INSERT INTO wiserfiles_groups")) {
        return { rows: [], rowCount: 1 };
      }
      if (sql === "ASSISTANT_GROUP_STAFF_BACKFILL") {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes("SELECT id, name, schedule, capacity") && sql.includes("FROM wiserfiles_groups")) {
        return {
          rows: [
            { id: "group-a", name: "Group A", schedule: "Friday", capacity: 50, session_count: 4, test_count: 1, exam_count: 1, course_id: 1 },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes("COUNT(*)::int") && sql.includes("GROUP BY group_id")) {
        return { rows: [{ group_id: "group-a", n: 3 }], rowCount: 1 };
      }
      if (sql.includes("SELECT group_id FROM wiserfiles_group_members WHERE user_id")) {
        // The caller is a member of group-a regardless of the course filter.
        return { rows: [{ group_id: "group-a" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
  }

  it("keeps `joined` true for a member even when a courseId filter is applied", async () => {
    seedGroupsDb();

    const groups = await listGroups("student1", 1);

    expect(groups).toHaveLength(1);
    expect(groups[0].id).toBe("group-a");
    expect(groups[0].joined).toBe(true);
    expect(groups[0].courseId).toBe(1);
    // The membership query must be scoped to the caller, not to the course.
    const membershipCalls = dbQueryMock.mock.calls.filter((c) =>
      String(c[0]).includes("SELECT group_id FROM wiserfiles_group_members WHERE user_id")
    );
    expect(membershipCalls).toHaveLength(1);
    expect(membershipCalls[0][1]).toEqual(["student1"]);
  });

  it("also returns membership state when no courseId is passed", async () => {
    seedGroupsDb();

    const groups = await listGroups("student1", null);

    expect(groups).toHaveLength(1);
    expect(groups[0].joined).toBe(true);
  });

  it("returns `joined: false` for a caller with no membership rows", async () => {
    seedGroupsDb();
    dbQueryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("SELECT group_id FROM wiserfiles_group_members WHERE user_id")) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes("SELECT id, name, schedule, capacity") && sql.includes("FROM wiserfiles_groups")) {
        return {
          rows: [{ id: "group-a", name: "Group A", schedule: "Friday", capacity: 50, session_count: 4, test_count: 1, exam_count: 1, course_id: 1 }],
          rowCount: 1,
        };
      }
      if (sql.includes("COUNT(*)::int") && sql.includes("GROUP BY group_id")) {
        return { rows: [{ group_id: "group-a", n: 3 }], rowCount: 1 };
      }
      if (sql.includes("SELECT id FROM wiserfiles_courses WHERE code = 'CSC111'")) {
        return { rows: [{ id: 1 }], rowCount: 1 };
      }
      if (sql.startsWith("INSERT INTO wiserfiles_groups")) {
        return { rows: [], rowCount: 1 };
      }
      if (sql === "ASSISTANT_GROUP_STAFF_BACKFILL") {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [], rowCount: 0 };
    });

    const groups = await listGroups("student1", 1);

    expect(groups[0].joined).toBe(false);
  });
});

describe("ensureAssistantGroupStaffBackfill", () => {
  it("runs the idempotent assistant→group-staff backfill", async () => {
    await ensureAssistantGroupStaffBackfill();

    expect(ensureMigratedMock).toHaveBeenCalled();
    expect(dbQueryMock).toHaveBeenCalledWith("ASSISTANT_GROUP_STAFF_BACKFILL");
  });
});

describe("updateGroupMember", () => {
  it("updates a member's details and returns ok", async () => {
    dbQueryMock
      .mockResolvedValueOnce(memberRow("123456")) // existing member lookup
      .mockResolvedValueOnce(empty()) // student-id uniqueness check
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE member

    const result = await updateGroupMember("group-a", "u1", {
      name: " Thandi ",
      surname: " Dlamini ",
      programme: " BSc IT ",
      studentId: " 654321 ",
    });

    expect(result).toEqual({ ok: true });
    expect(dbQueryMock).toHaveBeenCalledTimes(4); // includes the marks migration (id changed)
    const updateCall = dbQueryMock.mock.calls[2];
    expect(updateCall[0]).toContain("UPDATE wiserfiles_group_members");
    expect(updateCall[1]).toEqual(["u1", "group-a", "Thandi", "Dlamini", "BSc IT", "654321"]);
  });

  it("migrates this group's marks when the student number changes", async () => {
    dbQueryMock
      .mockResolvedValueOnce(memberRow("123456"))
      .mockResolvedValueOnce(empty())
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 2 });

    await updateGroupMember("group-a", "u1", {
      name: "Thandi",
      surname: "Dlamini",
      programme: "BSc IT",
      studentId: "654321",
    });

    const migrateCall = dbQueryMock.mock.calls[3];
    expect(migrateCall[0]).toContain("UPDATE wiserfiles_assessment_marks");
    expect(migrateCall[1]).toEqual(["group-a", "123456", "654321"]);
  });

  it("skips the marks migration when the student number is unchanged", async () => {
    dbQueryMock
      .mockResolvedValueOnce(memberRow("123456"))
      .mockResolvedValueOnce(empty())
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const result = await updateGroupMember("group-a", "u1", {
      name: "Thandi",
      surname: "Dlamini",
      programme: "BSc IT",
      studentId: "123456",
    });

    expect(result).toEqual({ ok: true });
    expect(dbQueryMock).toHaveBeenCalledTimes(3);
  });

  it("rejects an empty name", async () => {
    const result = await updateGroupMember("group-a", "u1", {
      name: "   ",
      surname: "Dlamini",
      programme: "BSc IT",
      studentId: "654321",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/Name and surname/);
    expect(dbQueryMock).not.toHaveBeenCalled();
  });

  it("rejects an empty surname", async () => {
    const result = await updateGroupMember("group-a", "u1", {
      name: "Thandi",
      surname: "",
      programme: "BSc IT",
      studentId: "654321",
    });

    expect(result.ok).toBe(false);
    expect(dbQueryMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid programme", async () => {
    const result = await updateGroupMember("group-a", "u1", {
      name: "Thandi",
      surname: "Dlamini",
      programme: "Underwater Basket Weaving",
      studentId: "654321",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/programme/i);
    expect(dbQueryMock).not.toHaveBeenCalled();
  });

  it("rejects a malformed student id", async () => {
    const result = await updateGroupMember("group-a", "u1", {
      name: "Thandi",
      surname: "Dlamini",
      programme: "BSc IT",
      studentId: "12ab56",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/Student ID/);
    expect(dbQueryMock).not.toHaveBeenCalled();
  });

  it("rejects a student id that is not 6 or 9 digits", async () => {
    const result = await updateGroupMember("group-a", "u1", {
      name: "Thandi",
      surname: "Dlamini",
      programme: "BSc IT",
      studentId: "12345",
    });

    expect(result.ok).toBe(false);
    expect(dbQueryMock).not.toHaveBeenCalled();
  });

  it("rejects a student id already registered to another account", async () => {
    dbQueryMock
      .mockResolvedValueOnce(memberRow("123456"))
      .mockResolvedValueOnce({ rows: [{ user_id: "other" }], rowCount: 1 });

    const result = await updateGroupMember("group-a", "u1", {
      name: "Thandi",
      surname: "Dlamini",
      programme: "BSc IT",
      studentId: "654321",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/already registered/);
    expect(dbQueryMock).toHaveBeenCalledTimes(2);
  });

  it("reports notFound when the member is not in the group", async () => {
    dbQueryMock.mockResolvedValueOnce(empty());

    const result = await updateGroupMember("group-a", "missing-user", {
      name: "Thandi",
      surname: "Dlamini",
      programme: "BSc IT",
      studentId: "654321",
    });

    expect(result).toEqual({ ok: false, notFound: true, error: "Student not found in this group." });
    expect(dbQueryMock).toHaveBeenCalledTimes(1);
  });
});

describe("deleteGroupMember", () => {
  it("deletes the membership, this group's marks, and the switch log", async () => {
    dbQueryMock
      .mockResolvedValueOnce(memberRow("123456")) // existing member lookup
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // DELETE membership
      .mockResolvedValueOnce({ rows: [], rowCount: 2 }) // DELETE marks
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // DELETE switch log

    const result = await deleteGroupMember("group-a", "u1");

    expect(result).toEqual({ ok: true });
    expect(dbQueryMock).toHaveBeenCalledTimes(4);

    const memberDelete = dbQueryMock.mock.calls[1];
    expect(memberDelete[0]).toContain("DELETE FROM wiserfiles_group_members");
    expect(memberDelete[1]).toEqual(["u1", "group-a"]);

    const marksDelete = dbQueryMock.mock.calls[2];
    expect(marksDelete[0]).toContain("DELETE FROM wiserfiles_assessment_marks");
    expect(marksDelete[0]).toContain("wiserfiles_group_sessions");
    expect(marksDelete[1]).toEqual(["123456", "group-a"]);

    const switchDelete = dbQueryMock.mock.calls[3];
    expect(switchDelete[0]).toContain("DELETE FROM wiserfiles_group_switch_log");
    expect(switchDelete[1]).toEqual(["u1", "123456"]);
  });

  it("reports notFound when the member is not in the group", async () => {
    dbQueryMock.mockResolvedValueOnce(empty());

    const result = await deleteGroupMember("group-a", "missing-user");

    expect(result).toEqual({ ok: false, notFound: true, error: "Student not found in this group." });
    expect(dbQueryMock).toHaveBeenCalledTimes(1);
  });
});
