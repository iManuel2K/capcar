export const tutorialIds = [
  "brakes",
  "clutch",
  "cooling",
  "charging",
  "differential",
] as const;

export type TutorialId = (typeof tutorialIds)[number];

export function isTutorialId(value: unknown): value is TutorialId {
  return typeof value === "string" && tutorialIds.some((id) => id === value);
}
