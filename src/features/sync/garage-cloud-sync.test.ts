import { expect, it, vi } from "vitest";
import { VEHICLE_STORAGE_KEY } from "@/features/vehicles/vehicle-storage";
import type { LocalSnapshot } from "./local-snapshot";
import { syncGarageSnapshot } from "./garage-cloud-sync";

function snapshot(nickname: string, mileage: number): LocalSnapshot {
  return {
    version: 1,
    capturedAt: "2026-12-13T10:00:00.000Z",
    data: {
      [VEHICLE_STORAGE_KEY]: JSON.stringify([{ id: "car", nickname, mileage }]),
    },
  };
}

it("reads and merges the newer row when another device wins the conditional write", async () => {
  const base = snapshot("Daily", 100000);
  const local = snapshot("Daily", 100321);
  const remote = snapshot("Weekend", 100000);
  const initialTime = "2026-12-13T10:00:00.000Z";
  const concurrentTime = "2026-12-13T10:00:01.000Z";
  const queries = vi
    .fn()
    .mockResolvedValueOnce({
      data: { payload: base, updated_at: initialTime },
      error: null,
    })
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({
      data: { payload: remote, updated_at: concurrentTime },
      error: null,
    })
    .mockResolvedValueOnce({ data: { user_id: "owner" }, error: null });
  const chain = {
    select: () => chain,
    eq: vi.fn(() => chain),
    maybeSingle: queries,
    update: vi.fn(() => chain),
  };
  const result = await syncGarageSnapshot({
    client: { from: () => chain } as unknown as Parameters<
      typeof syncGarageSnapshot
    >[0]["client"],
    userId: "owner",
    canWrite: () => true,
    base,
    local,
  });
  expect(chain.eq).toHaveBeenCalledWith("updated_at", initialTime);
  expect(chain.eq).toHaveBeenCalledWith("updated_at", concurrentTime);
  expect(result).toMatchObject({
    snapshot: snapshot("Weekend", 100321),
    conflict: false,
  });
});
