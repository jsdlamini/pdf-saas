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

  it("trims the stored studentId before the exact numeric match", () => {
    const padded = [
      { userId: "u1", name: "Thandi", surname: "Dlamini", studentId: " 654321 ", programme: "BSc IT" },
    ];
    expect(filterAssessStudents(padded, "654321")).toEqual(padded);
  });

  it("matches a numeric query with leading zeros exactly", () => {
    const leading = [
      { userId: "u1", name: "Anele", surname: "Maseko", studentId: "0202706884", programme: "BSc IT" },
      { userId: "u2", name: "Anele", surname: "Maseko", studentId: "202706884", programme: "BSc IT" },
    ];
    // "0202706884" must not match "202706884", and vice versa.
    expect(filterAssessStudents(leading, "0202706884")).toEqual([leading[0]]);
    expect(filterAssessStudents(leading, "202706884")).toEqual([leading[1]]);
  });

  it("never substring-matches a numeric query against name/surname/programme", () => {
    // "2027" is a partial id and must not match anyone, even though no
    // student has it as an exact id.
    expect(filterAssessStudents(students, "2027")).toEqual([]);
  });

  it("treats a non-numeric student id as a name search, not an id search", () => {
    const alphaId = [
      { userId: "u1", name: "Zane", surname: "Khumalo", studentId: "AB123", programme: "BSc IT" },
    ];
    // "AB123" is not all digits, so it is a name/surname/programme search and
    // cannot match the student id.
    expect(filterAssessStudents(alphaId, "AB123")).toEqual([]);
    // The name still matches.
    expect(filterAssessStudents(alphaId, "zane")).toEqual(alphaId);
  });
});
