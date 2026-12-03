import { describe, expect, it } from "vitest";
import { filterAssessStudents } from "./assess-filter";

const students = [
  { userId: "u1", name: "Thandi", surname: "Dlamini", studentId: "654321", programme: "BSc IT" },
  { userId: "u2", name: "Sipho", surname: "Nkosi", studentId: "200000", programme: "BASS" },
  { userId: "u3", name: "Group 2 Lead", surname: "Mamba", studentId: "123456789", programme: "BSc.GISc" },
];

describe("filterAssessStudents", () => {
  it("returns every student for an empty or whitespace query", () => {
    expect(filterAssessStudents(students, "")).toEqual(students);
    expect(filterAssessStudents(students, "   ")).toEqual(students);
  });

  it("matches a numeric query against the studentId exactly", () => {
    expect(filterAssessStudents(students, "654321")).toEqual([students[0]]);
    expect(filterAssessStudents(students, " 654321 ")).toEqual([students[0]]);
  });

  it("does not substring-match a partial numeric query against studentId", () => {
    expect(filterAssessStudents(students, "654")).toEqual([]);
    expect(filterAssessStudents(students, "2000")).toEqual([]);
  });

  it("does not fall through to name matching for a numeric query", () => {
    // "2" appears in a name ("Group 2 Lead") but must be treated as a
    // student-ID query, where no student has that exact id.
    expect(filterAssessStudents(students, "2")).toEqual([]);
  });

  it("substring-matches name, surname, and programme for non-numeric queries", () => {
    expect(filterAssessStudents(students, "thandi")).toEqual([students[0]]);
    expect(filterAssessStudents(students, "nkosi")).toEqual([students[1]]);
    expect(filterAssessStudents(students, "bsc")).toEqual([students[0], students[2]]);
  });

  it("is case-insensitive for non-numeric queries", () => {
    expect(filterAssessStudents(students, "THANDI")).toEqual([students[0]]);
    expect(filterAssessStudents(students, "BASS")).toEqual([students[1]]);
  });

  it("keeps generic substring matching across the full name", () => {
    // "group 2 lead" spans name words, not a student id.
    expect(filterAssessStudents(students, "group 2 lead")).toEqual([students[2]]);
  });
});
