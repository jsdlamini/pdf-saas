// Continuous Assessment (CA) computation, shared by the client assessment
// sheet (app/components/course-groups-panel.tsx, app/research-studio/page.tsx)
// and the server-side student scores endpoint (lib/assess-store.ts).
//
// Formula (captain's refined wording, implemented literally):
//
//   Test 3 capped = min(Test 3, TEST3_CAP)
//
//   CA = TEST_WEIGHT * (average of the best 2 of
//            [Test 1, Test 2, Test 3 capped])
//      + PRACTICAL_WEIGHT * (average of all practical scores)
//
// Missing (null) marks count as 0 for both the capped value and the averages.
// If fewer than two tests are present, the available test scores are averaged
// (missing tests still count as 0).

export const TEST_WEIGHT = 0.6;
export const PRACTICAL_WEIGHT = 0.4;
export const TEST3_CAP = 50;

/** The "Test 3 capped" column value: Test 3 held to a ceiling of TEST3_CAP.
 *  A missing Test 3 counts as 0, so it caps to 0. */
export function capTest3(score: number | null): number {
  return Math.min(score ?? 0, TEST3_CAP);
}

export function computeContinuousAssessment(
  tests: (number | null)[],
  practicals: (number | null)[]
): number {
  // Missing marks are treated as 0. Test 3 (index 2) is capped before the
  // best-2-of-3 selection.
  const testScores = tests.map((s, i) => (i === 2 ? capTest3(s) : (s ?? 0)));
  const practicalScores = practicals.map((s) => s ?? 0);

  const bestTwo = [...testScores].sort((a, b) => b - a).slice(0, 2);
  const bestTwoAverage =
    bestTwo.length === 0 ? 0 : bestTwo.reduce((sum, s) => sum + s, 0) / bestTwo.length;

  const practicalAverage =
    practicalScores.length === 0
      ? 0
      : practicalScores.reduce((sum, s) => sum + s, 0) / practicalScores.length;

  return TEST_WEIGHT * bestTwoAverage + PRACTICAL_WEIGHT * practicalAverage;
}

/** Display form: rounded to one decimal place, trailing ".0" stripped. */
export function formatCa(value: number): string {
  return String(Number(value.toFixed(1)));
}
