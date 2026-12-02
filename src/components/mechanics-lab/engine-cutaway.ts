import { crankCenter, engineGeometry, engineState } from "./four-stroke";

export const diagramWidth = 520;
export const diagramHeight = 406;

const chamberTint = {
  intake: "#7cc8ff",
  compression: "#79b6ff",
  power: "#ffb06e",
  exhaust: "#cdb9e4",
};

export function drawEngine(context: CanvasRenderingContext2D, angle: number) {
  const { stroke, progress, intakeLift, exhaustLift, spark } =
    engineState(angle);
  const { pin, piston } = engineGeometry(angle);
  const crown = piston.y - 33;

  const box = (
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
  ) => {
    context.fillStyle = color;
    context.fillRect(x, y, width, height);
  };

  function line(points: [number, number][], color: string, width: number) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.beginPath();
    for (const [x, y] of points) context.lineTo(x, y);
    context.stroke();
  }

  function disc(x: number, y: number, radius: number, color: string) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  context.clearRect(0, 0, diagramWidth, diagramHeight);
  context.lineCap = "round";
  context.lineJoin = "round";

  // Head and cross-section of the intake and exhaust ports.
  box(158, 53, 204, 79, "#40566f");
  box(170, 65, 180, 62, "#25364a");
  for (const port of [
    [
      [84, 76],
      [159, 76],
      [217, 115],
    ],
    [
      [303, 115],
      [361, 76],
      [436, 76],
    ],
  ] as [number, number][][]) {
    line(port, "#50657e", 27);
    line(port, "#101b2a", 19);
  }
  box(176, 128, 13, 158, "#6a8099");
  box(331, 128, 13, 158, "#6a8099");
  box(189, 128, 142, 158, "#101a29");

  context.globalAlpha = stroke === "power" ? 0.42 - progress * 0.25 : 0.19;
  box(189, 127, 142, crown - 127, chamberTint[stroke]);
  context.globalAlpha = 1;

  function valve(x: number, lift: number) {
    line(
      [
        [x, 82 + lift],
        [x, 124 + lift],
      ],
      "#9aafc7",
      5,
    );
    line(
      [
        [x - 11, 126 + lift],
        [x + 11, 126 + lift],
      ],
      "#d8e6f4",
      5,
    );
  }
  valve(217, intakeLift);
  valve(303, exhaustLift);
  line(
    [
      [260, 74],
      [260, 111],
    ],
    "#9aafc7",
    8,
  );
  line(
    [
      [260, 111],
      [260, 126],
    ],
    "#e1ebf9",
    4,
  );

  function arrow(points: [number, number][], color: string) {
    line(points, color, 3.5);
    const [x, y] = points[points.length - 1];
    const [previousX, previousY] = points[points.length - 2];
    const direction = Math.atan2(y - previousY, x - previousX);
    line(
      [
        [
          x - 10 * Math.cos(direction - 0.58),
          y - 10 * Math.sin(direction - 0.58),
        ],
        [x, y],
        [
          x - 10 * Math.cos(direction + 0.58),
          y - 10 * Math.sin(direction + 0.58),
        ],
      ],
      color,
      3.5,
    );
  }

  if (stroke === "intake")
    arrow(
      [
        [92, 76],
        [158, 76],
        [198, 102],
      ],
      chamberTint.intake,
    );
  if (stroke === "exhaust")
    arrow(
      [
        [323, 101],
        [362, 76],
        [428, 76],
      ],
      chamberTint.exhaust,
    );
  if (spark) {
    disc(260, 137, 8, "#ffb06e");
    line(
      [
        [257, 129],
        [264, 135],
        [258, 143],
      ],
      "#fff4d9",
      3,
    );
  }

  // The rod joins the piston wrist pin to the rotating crank pin.
  disc(crankCenter.x, crankCenter.y, 52, "#253750");
  disc(crankCenter.x, crankCenter.y, 47, "#354c64");
  disc(crankCenter.x, crankCenter.y, 5, "#a2b6ce");
  line(
    [
      [crankCenter.x, crankCenter.y],
      [pin.x, pin.y],
    ],
    "#829ab3",
    15,
  );
  line(
    [
      [piston.x, piston.y],
      [pin.x, pin.y],
    ],
    "#152333",
    16,
  );
  line(
    [
      [piston.x, piston.y],
      [pin.x, pin.y],
    ],
    "#9fb6cd",
    10,
  );
  disc(pin.x, pin.y, 10, "#ceddec");
  disc(pin.x, pin.y, 4, "#526980");

  box(192, crown, 136, 43, "#8da6bf");
  box(192, crown, 136, 12, "#d4e5f6");
  box(192, crown + 15, 136, 3, "#314860");
  box(192, crown + 21, 136, 3, "#314860");
  disc(piston.x, piston.y, 7, "#344c64");
  disc(piston.x, piston.y, 3, "#d4e5f6");
}
