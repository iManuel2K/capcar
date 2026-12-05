import { buildSchema, buildItemSchema } from "./build-schema";
import { BUILD_STORAGE_KEY, readBuildState } from "./build-storage";
import {
  inspirationDraftSchema,
  type InspirationDraft,
} from "@/features/retail/clipper-research";
import { readVehicles } from "@/features/vehicles/vehicle-storage";

// Owner confirms using their current synced local garage, then the existing
// GarageAccountBoundary uploads the change. Do not write cloud snapshots here.
export function createInspirationBuild(
  draft: InspirationDraft,
  sourceId: string,
  storage: Pick<Storage, "getItem" | "setItem">,
) {
  const plan = inspirationDraftSchema.parse(draft);
  if (
    !readVehicles(storage).some(
      (v) => v.id === plan.vehicleId && !v.demoProject,
    )
  )
    throw Error("Choose a real vehicle in your synchronized garage.");
  const state = readBuildState(storage);
  const existing = state.builds.find((b) => b.id === sourceId);
  if (existing) {
    if (existing.vehicleId !== plan.vehicleId)
      throw Error("This draft has already been imported elsewhere.");
    return existing;
  }
  const now = new Date().toISOString();
  const build = buildSchema.parse({
    id: sourceId,
    vehicleId: plan.vehicleId,
    name: plan.title,
    goal: "Appearance",
    description:
      "Inspiration from selected visible parts. Confirm exact part numbers, compatibility and approval before purchasing.",
    budget: plan.budget,
    status: "planning",
    createdAt: now,
  });
  const items = plan.parts.map((part) =>
    buildItemSchema.parse({
      id: crypto.randomUUID(),
      buildId: build.id,
      title: part.title,
      stage: part.stage,
      priority: "later",
      kind: "modification",
      status: "planned",
      estimatedCost: 0,
      estimatedCostKnown: false,
      createdAt: now,
      note: (
        `Unverified visual suggestion. ${part.partNumber ? "Candidate " + part.partNumber + ". " : ""}` +
        part.checks.join(" · ") +
        " · " +
        part.evidence
      ).slice(0, 300),
    }),
  );
  storage.setItem(
    BUILD_STORAGE_KEY,
    JSON.stringify({
      builds: [build, ...state.builds],
      items: [...state.items, ...items],
    }),
  );
  return build;
}
