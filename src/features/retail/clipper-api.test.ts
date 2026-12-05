import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  upsert: vi.fn(),
  eq: vi.fn(),
  delete: vi.fn(),
}));
const user = vi.hoisted(() => ({ current: vi.fn(), guard: vi.fn() }));
const providers = vi.hoisted(() => ({ budget: vi.fn(), search: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db }));
vi.mock("@/lib/supabase/current-user", () => ({ currentUser: user.current }));
vi.mock("@/lib/api/guard", async (original) => ({
  ...(await original<typeof import("@/lib/api/guard")>()),
  guardProductApi: user.guard,
}));
vi.mock("@/lib/api/public-retail-guard", () => ({
  guardPublicRetail: providers.budget,
}));
vi.mock("@/features/retail/multi-retailer-provider", () => ({
  searchRetailers: providers.search,
}));
import {
  GET as session,
  DELETE as disconnect,
} from "@/app/api/clipper/session/route";
import { POST as save } from "@/app/api/clipper/save/route";
import { POST as compare } from "@/app/api/clipper/compare/route";
import {
  POST as account,
  GET as accountGet,
} from "@/app/api/clipper/account/route";
import { clipperHash } from "./clipper-server";

const token = "cc_" + "A".repeat(43);
function req(
  path: string,
  body?: unknown,
  auth = true,
  origin = "https://capcar.dev",
  method?: string,
) {
  return new Request("https://capcar.dev/api/clipper/" + path, {
    method: method ?? (body ? "POST" : "GET"),
    headers: {
      ...(auth ? { Authorization: "Bearer " + token } : {}),
      Origin: origin,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
const draft = {
  url: "https://www.ebay.de/itm/123?var=456&utm_secret=remove",
  title: "BMW wheels",
  price: "99.99",
  currency: "EUR",
  shipping: "0",
};
beforeEach(() => {
  vi.clearAllMocks();
  db.rpc.mockResolvedValue({
    data: [
      {
        user_id: "authenticated-owner",
        allowed: true,
        expires_at: "2026-12-31T00:00:00Z",
      },
    ],
    error: null,
  });
  db.upsert.mockResolvedValue({ error: null });
  db.delete.mockReturnValue({ eq: db.eq });
  db.eq.mockReturnValue({
    eq: db.eq,
    then: (resolve: (value: unknown) => unknown) => resolve({ error: null }),
  });
  db.from.mockReturnValue({
    upsert: db.upsert,
    delete: db.delete,
    select: () => ({
      eq: () => ({
        order: () => ({ limit: async () => ({ data: [], error: null }) }),
      }),
    }),
  });
  user.current.mockResolvedValue(null);
  user.guard.mockResolvedValue({ ok: true, userId: "authenticated-owner" });
  providers.budget.mockResolvedValue(null);
  providers.search.mockResolvedValue({
    items: [],
    providers: [],
    checkedAt: "2026-12-04T00:00:00Z",
    freshness: "live",
  });
});
it("does not query database for malformed or missing token", async () => {
  expect((await session(req("session", undefined, false))).status).toBe(401);
  expect(db.rpc).not.toHaveBeenCalled();
});
it("rejects expired and rate-limited tokens", async () => {
  db.rpc.mockResolvedValueOnce({ data: [], error: null });
  expect((await session(req("session"))).status).toBe(401);
  db.rpc.mockResolvedValueOnce({
    data: [{ user_id: "authenticated-owner", allowed: false }],
    error: null,
  });
  expect((await session(req("session"))).status).toBe(429);
});
it("direct save derives owner from token, strips tracking values, and rejects spoofed identity", async () => {
  expect((await save(req("save", { ...draft, userId: "other" }))).status).toBe(
    400,
  );
  expect(db.upsert).not.toHaveBeenCalled();
  const response = await save(req("save", draft));
  expect(response.status).toBe(200);
  expect(db.rpc).toHaveBeenCalledWith("authenticate_offer_clipper", {
    p_token_hash: clipperHash(token),
  });
  expect(
    db.rpc.mock.calls.find((c) => c[0] === "save_clipper_observation")?.[1],
  ).toMatchObject({
    p_user: "authenticated-owner",
    p_entry: {
      url: "https://www.ebay.de/itm/123?var=456",
      observation: "manual",
      price: 99.99,
    },
  });
});
it("rejects non-public literal and internal host URLs at the authenticated save boundary, and never fetches a listing URL", async () => {
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new Error("Listing URLs must never be fetched"));
  try {
    for (const url of [
      "https://foo.localhost/",
      "https://foo.localhost./",
      "https://0.0.0.0/",
      "https://100.64.12.4/",
      "https://172.16.0.1/",
      "https://metadata.google.internal/",
      "https://127.1/",
      "https://2130706433/",
      "https://[::ffff:192.168.1.2]/",
      "https://www.ebay.de:1234/itm/123",
      "https://router.home.arpa/",
    ]) {
      expect((await save(req("save", { ...draft, url }))).status).toBe(400);
    }
    expect(
      db.rpc.mock.calls.some((c) => c[0] === "save_clipper_observation"),
    ).toBe(false);
    expect(
      (
        await save(
          req("save", {
            ...draft,
            url: "https://shop.example.com/offer",
            price: "1234.50",
          }),
        )
      ).status,
    ).toBe(200);
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    fetcher.mockRestore();
  }
});
it("comparison respects existing public provider quota", async () => {
  providers.budget.mockResolvedValueOnce(new Response(null, { status: 429 }));
  const response = await compare(req("compare", { query: "BMW wheels" }));
  expect(await response.json()).toMatchObject({
    liveStatus: "unavailable",
    live: [],
    saved: [],
  });
  expect(providers.search).not.toHaveBeenCalled();
});
it("connection issuance requires same origin and a verified user", async () => {
  expect(
    (
      await account(
        req("account", { action: "issue" }, false, "https://evil.example"),
      )
    ).status,
  ).toBe(403);
  expect(user.guard).not.toHaveBeenCalled();
  expect((await accountGet()).status).toBe(401);
  const response = await account(req("account", { action: "issue" }, false));
  const body = await response.json();
  expect(body.token).toMatch(/^cc_/);
  expect(db.upsert.mock.calls[0][0]).toMatchObject({
    user_id: "authenticated-owner",
    token_hash: clipperHash(body.token),
  });
  expect(db.upsert.mock.calls[0][0]).not.toHaveProperty("token");
});
it("disconnect deletes only the matching authenticated token", async () => {
  expect(
    (await disconnect(req("session", undefined, true, undefined, "DELETE")))
      .status,
  ).toBe(200);
  expect(db.eq).toHaveBeenCalledWith("user_id", "authenticated-owner");
  expect(db.eq).toHaveBeenCalledWith("token_hash", clipperHash(token));
});
