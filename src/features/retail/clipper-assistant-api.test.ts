import { beforeEach, expect, it, vi } from "vitest";
import { makeCloudClip } from "./clipper-account-contract";
const mocks = vi.hoisted(() => ({
  scopes: vi.fn(),
  clips: vi.fn(),
  garage: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  fitment: vi.fn(),
  connection: vi.fn(),
  ask: vi.fn(),
  setup: vi.fn(),
}));
vi.mock("./clipper-server", () => ({
  authenticateClipper: async () => ({
    ok: true,
    admin: { rpc: mocks.rpc, from: mocks.from },
    userId: "owner",
    hash: "hash",
  }),
  clipperJson: (data: unknown, status = 200) => Response.json(data, { status }),
  clipperScopes: mocks.scopes,
  readCloudClips: mocks.clips,
}));
vi.mock("./clipper-workspace", async (original) => ({
  ...(await original<typeof import("./clipper-workspace")>()),
  clipperGarage: mocks.garage,
}));
vi.mock("@/features/fitment/fitment-provider", () => ({
  resolveConnectedFitment: mocks.fitment,
}));
vi.mock("@/features/connections/ai-connection", () => ({
  getAiConnection: mocks.connection,
  getAiConnectionSetup: mocks.setup,
}));
vi.mock("@/features/copilot/connected-copilot", () => ({
  askConnectedCopilot: mocks.ask,
}));
import { GET as workspace } from "@/app/api/clipper/workspace/route";
import { POST as watch } from "@/app/api/clipper/watch/route";
import { POST as fitment } from "@/app/api/clipper/fitment/route";
import { POST as build } from "@/app/api/clipper/build/route";
import { POST as advice } from "@/app/api/clipper/advice/route";
import { GET as alerts } from "@/app/api/clipper/alerts/route";
const key = "a".repeat(64);
const at = "2026-12-04T00:00:00.000Z";
const clip = {
  offer_key: key,
  entry: makeCloudClip(
    {
      url: "https://www.ebay.de/itm/123",
      title: "BMW E90 wheels",
      price: "100",
      currency: "EUR",
      shipping: "10",
    },
    at,
  )!,
  saved_at: at,
  watch_enabled: false,
};
const vehicle = {
  id: "private-vehicle",
  make: "BMW",
  model: "318i",
  platform: "E90",
  productionYear: 2011,
  engineCode: "N43",
  bodyStyle: "Sedan",
  transmission: "Manual",
};
const garage = {
  vehicles: [vehicle],
  builds: [
    {
      id: "b1",
      vehicleId: vehicle.id,
      name: "Project",
      items: [
        {
          id: "i1",
          title: "Wheels",
          estimatedCost: 100,
          estimatedCostKnown: true,
        },
      ],
    },
  ],
};
const request = (body?: unknown) =>
  new Request("https://capcar.dev/api/clipper/test", {
    method: body ? "POST" : "GET",
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.scopes.mockResolvedValue({ garageAccess: false, aiAccess: false });
  mocks.clips.mockResolvedValue([clip]);
  mocks.garage.mockResolvedValue(garage);
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  mocks.setup.mockReturnValue({ configured: true });
  mocks.connection.mockResolvedValue({ id: "configured" });
  mocks.ask.mockResolvedValue({
    answer: "Check the exact part number",
    warnings: [],
  });
  mocks.from.mockReturnValue({
    update: () => ({
      eq: () => ({
        eq: () => ({
          select: () => ({
            maybeSingle: async () => ({
              data: { offer_key: key },
              error: null,
            }),
          }),
        }),
      }),
    }),
  });
});
it("old token cannot read garage or request fitment or queue a build", async () => {
  const response = await workspace(request());
  expect(await response.json()).toMatchObject({
    garage: null,
    scopes: { garageAccess: false },
  });
  expect(mocks.garage).not.toHaveBeenCalled();
  expect(
    (await fitment(request({ vehicleId: vehicle.id, partNumber: "12345" })))
      .status,
  ).toBe(403);
  expect(
    (
      await build(
        request({
          key,
          target: { vehicleId: vehicle.id, buildId: "b1", itemId: "i1" },
        }),
      )
    ).status,
  ).toBe(403);
  expect(mocks.fitment).not.toHaveBeenCalled();
});
it("returns scoped vehicle and unverified status without authorized evidence", async () => {
  mocks.scopes.mockResolvedValue({ garageAccess: true, aiAccess: false });
  mocks.fitment.mockRejectedValue(Error("not configured"));
  const response = await fitment(
    request({ vehicleId: vehicle.id, partNumber: "12345" }),
  );
  expect(await response.json()).toMatchObject({
    status: "unverified",
    records: [],
  });
  expect(mocks.fitment.mock.calls[0][0].vehicle).not.toHaveProperty("id");
  expect(
    (
      await build(
        request({
          key,
          target: { vehicleId: vehicle.id, buildId: "b1", itemId: "not-owned" },
        }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await build(
        request({
          key,
          target: { vehicleId: vehicle.id, buildId: "b1", itemId: "i1" },
        }),
      )
    ).status,
  ).toBe(200);
});
it("validates target and exact retailer eligibility", async () => {
  expect(
    (await watch(request({ key, target: 80, enabled: true }))).status,
  ).toBe(200);
  expect(mocks.rpc).toHaveBeenCalledWith("configure_clipper_watch", {
    p_user: "owner",
    p_key: key,
    p_target: 80,
    p_enabled: true,
  });
  mocks.clips.mockResolvedValue([
    { ...clip, entry: { ...clip.entry, url: "https://example.com/offer" } },
  ]);
  expect(
    (await watch(request({ key, target: 80, enabled: true }))).status,
  ).toBe(400);
  expect(
    (await watch(request({ key, target: 80, enabled: false }))).status,
  ).toBe(200);
});
it("rules are free and cannot use connected AI without opt-in", async () => {
  expect(
    await (await advice(request({ key, partNumber: "", useAi: false }))).json(),
  ).toMatchObject({ source: "rules" });
  expect(
    await (await advice(request({ key, partNumber: "", useAi: true }))).json(),
  ).toMatchObject({ source: "rules" });
  expect(mocks.ask).not.toHaveBeenCalled();
  mocks.scopes.mockResolvedValue({ garageAccess: true, aiAccess: true });
  const result = await advice(
    request({ key, partNumber: "12345", useAi: true, vehicleId: vehicle.id }),
  );
  expect(await result.json()).toMatchObject({ source: "ai" });
  expect(mocks.rpc).toHaveBeenCalledWith("consume_clipper_ai", {
    p_user: "owner",
    p_hash: "hash",
  });
  const context = mocks.ask.mock.calls[0][0];
  expect(context.vehicle.id).toBe("selected-vehicle");
  expect(JSON.stringify(context)).not.toContain(vehicle.id);
  expect(context.research).toBeUndefined();
});

it("keeps queued garage target IDs hidden without consent, and alerts report the observation price", async () => {
  const alertAt = new Date(Date.now() - 3600000).toISOString();
  mocks.clips.mockResolvedValue([
    {
      ...clip,
      build_target: { vehicleId: "v", buildId: "b", itemId: "i" },
      alert_at: alertAt,
      alert_kind: "drop",
      entry: {
        ...clip.entry,
        price: 130,
        history: [{ price: 80, at: alertAt }],
      },
    },
  ]);
  const result = await (await workspace(request())).json();
  expect(result.offers[0].build_target).toBeNull();
  const notice = await (await alerts(request())).json();
  expect(notice.alerts[0]).toMatchObject({ price: 80, kind: "drop" });
});
