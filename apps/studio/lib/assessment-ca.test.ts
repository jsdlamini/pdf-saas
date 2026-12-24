import { describe, expect, it } from "vitest";
import {
  PRACTICAL_WEIGHT,
  TEST3_CAP,
  TEST_WEIGHT,
  capTest3,
  computeContinuousAssessment,
  formatCa,
} from "./assessment-ca";

describe("capTest3", () => {
  it("leaves a Test 3 below the cap unchanged", () => {
    expect(capTest3(30)).toBe(30);
    expect(capTest3(49.9)).toBe(49.9);
  });

  it("caps a Test 3 at TEST3_CAP", () => {
    expect(capTest3(90)).toBe(TEST3_CAP);
    expect(TEST3_CAP).toBe(50);
  });

  it("treats a missing Test 3 as 0", () => {
    expect(capTest3(null)).toBe(0);
  });
});

describe("computeContinuousAssessment", () => {
  it("computes the worked example: 0.6 × best 2 of [T1, T2, capped T3] + 0.4 × practical average", () => {
    // Tests 80, 70, 90 → capped T3 = 50. Best 2 of [80, 70, 50] = 80, 70 → 75.
    // Practicals 50, 60, 70, 80 → average 65.
    // CA = 0.6 × 75 + 0.4 × 65 = 45 + 26 = 71.
    expect(computeContinuousAssessment([80, 70, 90], [50, 60, 70, 80])).toBeCloseTo(71, 5);
  });

  it("caps Test 3 before the best-2 selection", () => {
    // Without the cap, best 2 would be [90, 80] → 85 → 0.6×85 = 51.
    // With the cap, best 2 is [80, 70] → 75 → 0.6×75 = 45.
    expect(computeContinuousAssessment([80, 70, 90], [0])).toBeCloseTo(
      TEST_WEIGHT * 75 + PRACTICAL_WEIGHT * 0,
      5
    );
  });

  it("treats missing marks as 0", () => {
    // Tests [80, null, 60] → [80, 0, min(60,50)=50]; best 2 = [80, 50] → 65.
    // Practicals [50, null, 70, 80] → average (50+0+70+80)/4 = 50.
    // CA = 0.6 × 65 + 0.4 × 50 = 39 + 20 = 59.
    expect(computeContinuousAssessment([80, null, 60], [50, null, 70, 80])).toBeCloseTo(59, 5);
  });

  it("uses available tests when fewer than two are present", () => {
    // Single test 90 → best-2 average = 90; practical average 0.
    expect(computeContinuousAssessment([90], [])).toBeCloseTo(0.6 * 90, 5);
    expect(computeContinuousAssessment([], [])).toBe(0);
  });

  it("does not cap tests other than Test 3", () => {
    // Four tests: only index 2 (Test 3) is capped. T1=80, T2=90, T3=90→50, T4=100.
    // Best 2 of [80, 90, 50, 100] = [100, 90] → 95.
    expect(computeContinuousAssessment([80, 90, 90, 100], [0])).toBeCloseTo(0.6 * 95, 5);
  });
});

describe("formatCa", () => {
  it("rounds to one decimal place and strips trailing .0", () => {
    expect(formatCa(71)).toBe("71");
    expect(formatCa(71.25)).toBe("71.3");
    expect(formatCa(59)).toBe("59");
  });
});
