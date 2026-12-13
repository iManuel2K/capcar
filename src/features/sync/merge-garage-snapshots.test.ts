import { describe, expect, it } from "vitest";
import { VEHICLE_STORAGE_KEY } from "@/features/vehicles/vehicle-storage";
import type { LocalSnapshot } from "./local-snapshot";
import { mergeGarageSnapshots } from "./merge-garage-snapshots";

function snapshot(vehicles: object[]): LocalSnapshot {
  return {
    version: 1,
    capturedAt: "2026-12-13T10:00:00.000Z",
    data: { [VEHICLE_STORAGE_KEY]: JSON.stringify(vehicles) },
  };
}

const original = { id: "my-car", nickname: "Daily", mileage: 100000 };

describe("merging garage edits", () => {
  it("keeps edits to different fields of the same record and independently added records", () => {
    const result = mergeGarageSnapshots(
      snapshot([original]),
      snapshot([{ ...original, mileage: 100321 }, { id: "local-car" }]),
      snapshot([{ ...original, nickname: "Weekend" }, { id: "cloud-car" }]),
    );
    expect(JSON.parse(result.snapshot.data[VEHICLE_STORAGE_KEY])).toEqual([
      { id: "my-car", nickname: "Weekend", mileage: 100321 },
      { id: "cloud-car" },
      { id: "local-car" },
    ]);
    expect(result.conflict).toBe(false);
  });

  it("keeps the edit being synced when both devices changed the same field", () => {
    const result = mergeGarageSnapshots(
      snapshot([original]),
      snapshot([{ ...original, nickname: "Local edit" }]),
      snapshot([{ ...original, nickname: "Cloud edit", mileage: 100111 }]),
    );
    expect(JSON.parse(result.snapshot.data[VEHICLE_STORAGE_KEY])).toEqual([
      { id: "my-car", nickname: "Local edit", mileage: 100111 },
    ]);
    expect(result.conflict).toBe(true);
  });

  it("does not restore a record removed on another device", () => {
    const result = mergeGarageSnapshots(
      snapshot([original]),
      snapshot([{ ...original, mileage: 100321 }]),
      snapshot([]),
    );
    expect(JSON.parse(result.snapshot.data[VEHICLE_STORAGE_KEY])).toEqual([]);
    expect(result.conflict).toBe(true);
  });
});
