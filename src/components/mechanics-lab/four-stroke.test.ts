import { describe, expect, it } from "vitest";

import {
  crankCenter,
  cycleDegrees,
  engineGeometry,
  engineState,
} from "./four-stroke";

describe("four-stroke cutaway", () => {
  it.each([
    [90, "intake", true, false, true],
    [270, "compression", false, false, false],
    [450, "power", false, false, true],
    [630, "exhaust", false, true, false],
  ])(
    "shows correct valve and piston states at %d°",
    (angle, stroke, intakeOpen, exhaustOpen, movingDown) => {
      expect(engineState(angle)).toMatchObject({
        stroke,
        intakeOpen,
        exhaustOpen,
        movingDown,
      });
    },
  );

  it("keeps the connecting rod length fixed for two crankshaft revolutions", () => {
    for (let angle = 0; angle <= cycleDegrees; angle += 15) {
      const { piston, pin } = engineGeometry(angle);
      expect(piston.x).toBe(crankCenter.x);
      expect(Math.hypot(piston.x - pin.x, piston.y - pin.y)).toBeCloseTo(100);
    }
    expect(engineGeometry(cycleDegrees).piston.y).toBeCloseTo(
      engineGeometry(0).piston.y,
    );
    expect(engineState(cycleDegrees)).toMatchObject({
      stroke: "exhaust",
      intakeOpen: false,
      exhaustOpen: false,
    });
  });
});
