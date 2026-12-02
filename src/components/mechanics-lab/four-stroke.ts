export const strokes = ["intake", "compression", "power", "exhaust"] as const;
export type Stroke = (typeof strokes)[number];

export const degreesPerStroke = 180;
export const cycleDegrees = degreesPerStroke * strokes.length;

export function engineState(angle: number) {
  const index = Math.min(
    strokes.length - 1,
    Math.floor(angle / degreesPerStroke),
  );
  const stroke = strokes[index];
  const progress = (angle % degreesPerStroke) / degreesPerStroke;
  const valveLift = Math.sin(Math.PI * progress) * 13;
  return {
    index,
    stroke,
    progress,
    intakeOpen: stroke === "intake" && angle < cycleDegrees,
    exhaustOpen: stroke === "exhaust" && angle < cycleDegrees,
    movingDown: index % 2 === 0,
    intakeLift: stroke === "intake" ? valveLift : 0,
    exhaustLift: stroke === "exhaust" ? valveLift : 0,
    spark: angle >= 353 && angle <= 373,
  };
}

const crankRadius = 42;
const rodLength = 100;
export const crankCenter = { x: 260, y: 334 };

// Solve the slider-crank triangle with a fixed rod length and no offset.
export function engineGeometry(angle: number) {
  const radians = (angle * Math.PI) / 180;
  const offsetX = crankRadius * Math.sin(radians);
  const pin = {
    x: crankCenter.x + offsetX,
    y: crankCenter.y - crankRadius * Math.cos(radians),
  };
  return {
    pin,
    piston: {
      x: crankCenter.x,
      y: pin.y - Math.sqrt(rodLength ** 2 - offsetX ** 2),
    },
  };
}
