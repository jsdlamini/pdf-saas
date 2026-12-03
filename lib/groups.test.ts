import { describe, expect, it } from "vitest";
import { DEFAULT_TEST_COUNT, STUDY_GROUPS } from "./groups";

describe("practical-group defaults", () => {
  it("defaults to three tests per group", () => {
    expect(DEFAULT_TEST_COUNT).toBe(3);
  });

  it("seeds every group with three tests", () => {
    for (const g of STUDY_GROUPS) {
      expect(g.testCount).toBe(DEFAULT_TEST_COUNT);
      expect(g.testCount).toBe(3);
    }
  });
});
