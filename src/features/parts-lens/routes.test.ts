// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  user: vi.fn(),
  guard: vi.fn(),
  scopes: vi.fn(),
  garage: vi.fn(),
  rpc: vi.fn(),
  connection: vi.fn(),
  scan: vi.fn(),
  valid: vi.fn(),
}));
vi.mock("@/features/retail/clipper-server", () => ({
  authenticateClipper: m.auth,
  clipperScopes: m.scopes,
  clipperJson: (data: unknown, status = 200) => Response.json(data, { status }),
}));
vi.mock("@/features/retail/clipper-workspace", () => ({
  clipperGarage: m.garage,
}));
vi.mock("@/lib/supabase/current-user", () => ({ currentUser: m.user }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/api/guard", async (original) => ({
  ...(await original<typeof import("@/lib/api/guard")>()),
  guardProductApi: m.guard,
}));
vi.mock("@/features/connections/ai-connection", () => ({
  getAiConnection: m.connection,
  getAiConnectionSetup: () => ({ configured: true }),
}));
vi.mock("./service", () => ({ scanParts: m.scan, validLensFrames: m.valid }));
import { POST as web } from "@/app/api/ai/parts-lens/route";
import { POST as extension } from "@/app/api/clipper/parts-lens/route";
const input = {
  consent: true,
  locale: "en",
  frames: [{ image: "data:image/jpeg;base64,AAAA" }],
  target: "BMW E90",
};
const req = (body: unknown, owner = "owner", origin = "https://capcar.dev") =>
  new Request("https://capcar.dev/api/ai/parts-lens", {
    method: "POST",
    headers: {
      origin,
      "x-capcar-owner": owner,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({
    ok: true,
    admin: { rpc: m.rpc },
    userId: "owner",
    hash: "hash",
  });
  m.user.mockResolvedValue({ id: "owner" });
  m.guard.mockResolvedValue({ ok: true });
  m.valid.mockReturnValue(true);
  m.scopes.mockResolvedValue({ aiAccess: false, garageAccess: false });
  m.connection.mockResolvedValue({ provider: "gemini" });
  m.rpc.mockResolvedValue({ data: true });
  m.scan.mockResolvedValue({
    summary: "fixture",
    findings: [],
    limitations: ["unknown"],
  });
  m.garage.mockResolvedValue({ vehicles: [] });
});
it("website rejects missing account, origin, owner mismatch, consent and invalid images", async () => {
  expect((await web(req(input, "owner", "https://example.com"))).status).toBe(
    403,
  );
  expect((await web(req(input, "other"))).status).toBe(409);
  m.user.mockResolvedValueOnce(null);
  expect((await web(req(input))).status).toBe(401);
  expect((await web(req({ ...input, consent: false }))).status).toBe(400);
  m.valid.mockReturnValueOnce(false);
  expect((await web(req(input))).status).toBe(400);
  expect(m.scan).not.toHaveBeenCalled();
});
it("website shares media quota and sends only validated consented payload", async () => {
  expect((await web(req(input))).status).toBe(200);
  expect(m.guard).toHaveBeenCalledWith("driving-review", {
    limit: 5,
    windowSeconds: 300,
  });
  expect(m.scan).toHaveBeenCalledTimes(1);
});
it("extension requires AI scope and garage permission for selected car", async () => {
  expect((await extension(req(input))).status).toBe(403);
  m.scopes.mockResolvedValue({ aiAccess: true, garageAccess: false });
  expect((await extension(req({ ...input, vehicleId: "other" }))).status).toBe(
    403,
  );
  m.scopes.mockResolvedValue({ aiAccess: true, garageAccess: true });
  expect((await extension(req({ ...input, vehicleId: "other" }))).status).toBe(
    404,
  );
  expect(m.scan).not.toHaveBeenCalled();
});
it("extension honors quota and supports manual target without garage scope", async () => {
  m.scopes.mockResolvedValue({ aiAccess: true, garageAccess: false });
  m.rpc.mockResolvedValueOnce({ data: false });
  expect((await extension(req(input))).status).toBe(429);
  expect(m.scan).not.toHaveBeenCalled();
  expect((await extension(req(input))).status).toBe(200);
  expect(m.scan).toHaveBeenCalledTimes(1);
  expect(m.garage).not.toHaveBeenCalled();
});
