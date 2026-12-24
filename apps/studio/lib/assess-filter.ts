// Shared assessment-sheet search. Used by the per-group (A–F) and whole-class
// assess dialogs so both behave identically.
//
// - A numeric term is a student ID: it must match `studentId` exactly, so a
//   partial or wrong-length number never over-matches.
// - A non-numeric term is generic multi-field search: substring match across
//   name, surname, and programme (never the student id).

export type AssessStudentLike = {
  name: string;
  surname: string;
  studentId: string;
  programme: string;
};

export function filterAssessStudents<T extends AssessStudentLike>(
  students: T[],
  query: string
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return students;

  // Numeric → student-ID exact match.
  if (/^\d+$/.test(q)) {
    return students.filter((st) => st.studentId.trim().toLowerCase() === q);
  }

  // Non-numeric → generic substring match over name/surname/programme.
  return students.filter((st) =>
    `${st.name} ${st.surname} ${st.programme}`.toLowerCase().includes(q)
  );
}
