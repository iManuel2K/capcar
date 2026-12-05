import { test, expect } from "vitest";
import { createInspirationBuild } from "./from-inspiration";
import { readBuildState } from "./build-storage";
import { VEHICLE_STORAGE_KEY } from "@/features/vehicles/vehicle-storage";
const id = "33333333-3333-4333-8333-333333333333";
const vehicle = {
  id: "my-car",
  make: "BMW",
  model: "318i",
  productionYear: 2011,
  platform: "E90",
  bodyStyle: "Sedan",
  engineCode: "N43B20",
  transmission: "Manual",
  mileage: 150000,
  color: "Black",
  nickname: "My car",
  createdAt: "2026-12-05T12:00:00.000Z",
};
const plan = {
  title: "Wheel inspiration",
  vehicleId: "my-car",
  budget: 500,
  parts: [
    {
      title: "Split-spoke wheel",
      evidence: "Visible spokes",
      confidence: "possible" as const,
      checks: ["Confirm bolt pattern"],
      stage: "appearance" as const,
    },
  ],
};
test("one atomic valid garage build, idempotent on repeat, unpriced and planned", () => {
  const data = new Map<string, string>([
    [VEHICLE_STORAGE_KEY, JSON.stringify([vehicle])],
  ]);
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
  const build = createInspirationBuild(plan, id, storage);
  expect(build).toMatchObject({
    id,
    vehicleId: "my-car",
    budget: 500,
    status: "planning",
  });
  createInspirationBuild(plan, id, storage);
  const state = readBuildState(storage);
  expect(state.builds).toHaveLength(1);
  expect(state.items).toHaveLength(1);
  expect(state.items[0]).toMatchObject({
    title: "Split-spoke wheel",
    estimatedCostKnown: false,
    status: "planned",
  });
  expect(() =>
    createInspirationBuild(
      { ...plan, vehicleId: "not-mine" },
      "other",
      storage,
    ),
  ).toThrow();
});
