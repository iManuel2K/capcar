import { test, expect, beforeEach, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  scopes: vi.fn(),
  from: vi.fn(),
  garage: vi.fn(),
  guard: vi.fn(),
  user: vi.fn(),
}));
vi.mock("./clipper-server", () => ({
  authenticateClipper: async () => ({
    ok: true,
    userId: "owner",
    hash: "token",
    admin: { from: mocks.from },
  }),
  clipperJson: (value: unknown, status = 200) =>
    Response.json(value, { status }),
  clipperScopes: mocks.scopes,
}));
vi.mock("./clipper-workspace", () => ({ clipperGarage: mocks.garage }));
vi.mock("@/lib/supabase/current-user", () => ({ currentUser: mocks.user }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: mocks.from }),
}));
vi.mock("@/lib/api/guard", async (original) => ({
  ...(await original<typeof import("@/lib/api/guard")>()),
  guardProductApi: mocks.guard,
}));
import { GET, POST } from "@/app/api/clipper/research/route";
const id = "33333333-3333-4333-8333-333333333333";
const entry = { id, kind: "wishlist", payload: { title: "BMW wheels" } };
const url = "https://capcar.dev/api/clipper/research";
const req = (body?: unknown, extra: Record<string, string> = {}) =>
  new Request(url, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer test",
      "Content-Type": "application/json",
      ...extra,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.scopes.mockResolvedValue({ researchAccess: true, garageAccess: false });
  mocks.garage.mockResolvedValue({ vehicles: [{ id: "my-car" }] });
});
test("old offer-only token cannot access private research", async () => {
  mocks.scopes.mockResolvedValue({ researchAccess: false, garageAccess: true });
  expect((await GET(req())).status).toBe(403);
  expect((await POST(req({ action: "save", entries: [entry] }))).status).toBe(
    403,
  );
  expect(mocks.from).not.toHaveBeenCalled();
});
test("scope denies inspiration draft with unowned vehicle or no garage permission", async () => {
  const plan = {
    id,
    kind: "inspiration",
    payload: {
      title: "Wheel project",
      vehicleId: "not-mine",
      budget: 0,
      parts: [
        {
          title: "wheel",
          confidence: "possible",
          evidence: "Visible rim",
          checks: ["Verify exact identity"],
          stage: "appearance",
        },
      ],
    },
  };
  expect((await POST(req({ action: "save", entries: [plan] }))).status).toBe(
    403,
  );
  mocks.scopes.mockResolvedValue({ researchAccess: true, garageAccess: true });
  expect((await POST(req({ action: "save", entries: [plan] }))).status).toBe(
    400,
  );
  expect(mocks.from).not.toHaveBeenCalled();
});
test("owner is derived from auth; invalid keys and owner mismatches are refused", async () => {
  const upsert = vi.fn(async () => ({ error: null }));
  mocks.from.mockReturnValue({ upsert });
  expect((await POST(req({ action: "save", entries: [entry] }))).status).toBe(
    200,
  );
  expect(upsert).toHaveBeenCalledWith([{ ...entry, user_id: "owner" }], {
    onConflict: "user_id,id",
    ignoreDuplicates: true,
  });
  expect(
    (
      await POST(
        req({ action: "save", entries: [{ ...entry, user_id: "other" }] }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await POST(
        req(
          { action: "save", entries: [entry] },
          { "x-capcar-owner": "other" },
        ),
      )
    ).status,
  ).toBe(409);
});
