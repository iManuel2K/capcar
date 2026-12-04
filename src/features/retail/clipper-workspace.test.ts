import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clipperGarage, clipperCost, listingChecks } from "./clipper-workspace";
import { makeCloudClip } from "./clipper-account-contract";
it("returns only eligible synced vehicles and planned build summaries, no VIN or photos", async () => {
  const v = {
    id: "v1",
    make: "BMW",
    model: "318i",
    platform: "E90",
    productionYear: 2011,
    engineCode: "N43",
    bodyStyle: "Sedan",
    transmission: "Manual",
    mileage: 150000,
    vin: "WBAVB13506KX12345",
    createdAt: "2026-12-04T00:00:00.000Z",
  };
  const at = v.createdAt;
  const b = {
    id: "b1",
    vehicleId: "v1",
    name: "My build",
    goal: "OEM+ daily",
    description: "A sensible build",
    budget: 1000,
    status: "planning",
    createdAt: at,
  };
  const i = {
    id: "i1",
    buildId: "b1",
    title: "Wheels",
    stage: "handling",
    priority: "now",
    estimatedCost: 200,
    status: "planned",
    createdAt: at,
  };
  const payload = {
    version: 1,
    capturedAt: at,
    data: {
      "capcar.vehicles.v1": JSON.stringify([v]),
      "capcar.builds.v1": JSON.stringify({
        builds: [b],
        items: [i, { ...i, id: "installed", status: "installed" }],
      }),
      secret: "private-other-data",
    },
  };
  const eq = vi.fn(() => ({
    maybeSingle: async () => ({ data: { payload }, error: null }),
  }));
  const db = {
    from: () => ({ select: () => ({ eq }) }),
  } as unknown as SupabaseClient;
  const result = await clipperGarage(db, "owner");
  expect(eq).toHaveBeenCalledWith("user_id", "owner");
  expect(result.vehicles).toHaveLength(1);
  expect(result.builds[0].items).toEqual([
    { id: "i1", title: "Wheels", estimatedCost: 200, estimatedCostKnown: true },
  ]);
  expect(JSON.stringify(result)).not.toMatch(
    /VIN|vin|150000|private-other-data|WBAVB/,
  );
});
it("distinguishes known subtotal and entered total", () => {
  expect(clipperCost({ price: 100, shipping: null }, null)).toEqual({
    known: 100,
    complete: false,
  });
  expect(clipperCost({ price: 100, shipping: 10 }, 12)).toEqual({
    known: 122,
    complete: true,
  });
  const entry = makeCloudClip(
    {
      url: "https://example.com/offer",
      price: "10",
      currency: "EUR",
      shipping: "",
      title: "Used part",
    },
    "2026-12-04T00:00:00.000Z",
  )!;
  expect(listingChecks({ entry, extra_costs: null }, "")).toEqual(
    expect.arrayContaining([
      expect.stringContaining("part number missing"),
      expect.stringContaining("Shipping cost unknown"),
    ]),
  );
});
