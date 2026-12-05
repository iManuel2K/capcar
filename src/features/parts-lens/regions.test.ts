import { expect, test } from "vitest";
import { lensFindingSchema, printedPartNumberSchema } from "./contracts";
const finding = {
  name: "Alloy wheel",
  confidence: "likely",
  frames: [1],
  evidence: "Visible spokes",
  alternatives: "Look for a similar split-spoke wheel",
  markings: "",
  checks: ["Check bolt pattern"],
};
test("supports a legible transcribed number and a region within a cited frame", () => {
  expect(
    lensFindingSchema.safeParse({
      ...finding,
      printedPartNumber: "36117842178",
      region: { frame: 1, x: 0.2, y: 0.2, width: 0.3, height: 0.3 },
    }).success,
  ).toBe(true);
  expect(
    lensFindingSchema.safeParse({
      ...finding,
      region: { frame: 2, x: 0.2, y: 0.2, width: 0.3, height: 0.3 },
    }).success,
  ).toBe(false);
  expect(
    lensFindingSchema.safeParse({
      ...finding,
      region: { frame: 1, x: 0.8, y: 0.2, width: 0.3, height: 0.3 },
    }).success,
  ).toBe(false);
  expect(printedPartNumberSchema.safeParse("WBA 12345678901234").success).toBe(
    false,
  );
});
