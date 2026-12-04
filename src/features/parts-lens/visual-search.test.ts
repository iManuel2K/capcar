// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  user: vi.fn(),
  budget: vi.fn(),
  ebay: vi.fn(),
}));
vi.mock("@/features/retail/clipper-server", () => ({
  authenticateClipper: m.auth,
  clipperJson: (data: unknown, status = 200) => Response.json(data, { status }),
}));
vi.mock("@/lib/supabase/current-user", () => ({ currentUser: m.user }));
vi.mock("@/lib/api/public-retail-guard", () => ({
  guardPublicRetail: m.budget,
}));
vi.mock("@/features/retail/ebay-provider", async (original) => ({
  ...(await original<typeof import("@/features/retail/ebay-provider")>()),
  searchEbayImage: m.ebay,
}));
import { POST as web } from "@/app/api/retail/visual-search/route";
import { POST as clipper } from "@/app/api/clipper/visual-search/route";
import { RetailUnavailable } from "@/features/retail/ebay-provider";
import { visualSearchRequestSchema } from "./visual-search";
import { visualSearchResponseSchema } from "./visual-search-contracts";
const jpeg = (width = 640, height = 360) => {
  const bytes = Buffer.from([
    255, 216, 255, 192, 0, 17, 8, 0, 0, 0, 0, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0,
    255, 217,
  ]);
  bytes.writeUInt16BE(height, 7);
  bytes.writeUInt16BE(width, 9);
  return "data:image/jpeg;base64," + bytes.toString("base64");
};
const payload = { image: jpeg(), consent: true };
const request = (
  body: unknown,
  owner = "owner",
  origin = "https://capcar.dev",
) =>
  new Request("https://capcar.dev/api/retail/visual-search", {
    method: "POST",
    headers: {
      origin,
      "x-capcar-owner": owner,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
const offer = {
  id: "fixture",
  title: "Wheel",
  price: 100,
  currency: "EUR",
  shipping: null,
  url: "https://www.ebay.de/itm/123",
  affiliate: false,
};
beforeEach(() => {
  vi.clearAllMocks();
  m.user.mockResolvedValue({ id: "owner" });
  m.auth.mockResolvedValue({ ok: true, userId: "owner" });
  m.budget.mockResolvedValue(null);
  m.ebay.mockResolvedValue({
    checkedAt: "2026-12-04T12:00:00.000Z",
    items: [offer],
  });
});
it("requires explicit separate consent and bounded single JPEG", () => {
  expect(visualSearchRequestSchema.safeParse(payload).success).toBe(true);
  for (const input of [
    { ...payload, consent: false },
    { ...payload, image: jpeg(961) },
    { ...payload, image: "data:image/jpeg;base64,AAAA" },
    { ...payload, vehicleId: "secret" },
  ])
    expect(visualSearchRequestSchema.safeParse(input).success).toBe(false);
});
it("web rejects cross-origin, wrong account, unauthenticated and malformed inputs before provider call", async () => {
  expect(
    (await web(request(payload, "owner", "https://example.com"))).status,
  ).toBe(403);
  expect((await web(request(payload, "other"))).status).toBe(409);
  m.user.mockResolvedValueOnce(null);
  expect((await web(request(payload))).status).toBe(401);
  expect((await web(request({ ...payload, consent: false }))).status).toBe(400);
  expect(m.ebay).not.toHaveBeenCalled();
});
it("both routes share retail budget, do not call eBay when blocked", async () => {
  m.budget.mockResolvedValue(
    Response.json({ error: "limited" }, { status: 429 }),
  );
  expect((await web(request(payload))).status).toBe(429);
  expect((await clipper(request(payload))).status).toBe(429);
  expect(m.ebay).not.toHaveBeenCalled();
});
it("extension auth is mandatory and invalid images cannot contact eBay", async () => {
  m.auth.mockResolvedValueOnce({
    ok: false,
    response: Response.json({}, { status: 401 }),
  });
  expect((await clipper(request(payload))).status).toBe(401);
  expect(
    (await clipper(request({ ...payload, image: jpeg(2000) }))).status,
  ).toBe(400);
  expect(m.ebay).not.toHaveBeenCalled();
});
it("returns actual visual results and transmits only raw image bytes, not owner or garage data", async () => {
  for (const handler of [web, clipper]) {
    const response = await handler(request(payload));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      source: "ebay",
      items: [offer],
    });
  }
  expect(m.ebay.mock.calls).toEqual([
    [payload.image.split(",")[1]],
    [payload.image.split(",")[1]],
  ]);
});
it("reports unavailable/limit instead of substituting AI or keyword results", async () => {
  m.ebay
    .mockRejectedValueOnce(new RetailUnavailable("denied", "authorization"))
    .mockRejectedValueOnce(new RetailUnavailable("quota", "rate_limit"));
  expect((await web(request(payload))).status).toBe(503);
  expect((await clipper(request(payload))).status).toBe(429);
});
it("rejects unsafe response URLs", () => {
  expect(
    visualSearchResponseSchema.safeParse({
      source: "ebay",
      checkedAt: "2026-12-04T12:00:00.000Z",
      items: [{ ...offer, url: "https://evil.example/" }],
    }).success,
  ).toBe(false);
});
