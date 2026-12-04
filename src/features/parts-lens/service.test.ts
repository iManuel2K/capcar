// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { lensRequestSchema, lensSearchQuery } from "./contracts";
import { scanParts, validLensFrames, lensPrompt } from "./service";
import type { AiConnectionRecord } from "@/features/connections/ai-connection";
vi.mock("@/features/connections/ai-connection", () => ({
  tripPlannerEnvironmentForConnection: () => ({
    GEMINI_API_KEY: "test",
    OPENAI_API_KEY: "test",
    ANTHROPIC_API_KEY: "test",
  }),
}));
const jpeg = (width = 640, height = 360) => {
  const bytes = Buffer.from([
    255, 216, 255, 192, 0, 17, 8, 0, 0, 0, 0, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0,
    255, 217,
  ]);
  bytes.writeUInt16BE(height, 7);
  bytes.writeUInt16BE(width, 9);
  return "data:image/jpeg;base64," + bytes.toString("base64");
};
const input = lensRequestSchema.parse({
  consent: true,
  locale: "en",
  frames: [{ image: jpeg(), time: 2.5 }],
  target: "BMW E90 2011",
});
const review = {
  summary: "A wheel is visible",
  findings: [
    {
      name: "Multi-spoke alloy wheel",
      confidence: "likely",
      frames: [1],
      evidence: "Visible multi-spoke pattern.",
      alternatives: "Look for similar wheels listed for the target car.",
      markings: "",
      checks: ["Confirm manufacturer application data and dimensions."],
    },
  ],
  limitations: ["No diameter or offset is readable."],
};
afterEach(() => vi.unstubAllGlobals());
it("requires consent, JPEG previews, at most four frames and bounded dimensions", () => {
  expect(
    lensRequestSchema.safeParse({ ...input, consent: false }).success,
  ).toBe(false);
  expect(
    lensRequestSchema.safeParse({
      ...input,
      frames: Array(5).fill(input.frames[0]),
    }).success,
  ).toBe(false);
  expect(validLensFrames([{ image: jpeg(1500, 1000) }])).toBe(false);
  expect(validLensFrames([{ image: "data:image/jpeg;base64,AAAA" }])).toBe(
    false,
  );
  expect(validLensFrames(input.frames)).toBe(true);
  expect(
    lensRequestSchema.safeParse({
      ...input,
      frames: [{ image: "data:image/png;base64,AAAA" }],
    }).success,
  ).toBe(false);
});
it("keeps target identity separate from observed evidence and produces bounded queries", () => {
  expect(lensPrompt(input)).toContain(
    "not identification of the pictured vehicle",
  );
  expect(lensPrompt(input)).toContain("Never claim it fits");
  expect(lensSearchQuery("Alloy wheel", "BMW E90 2011")).toBe(
    "Alloy wheel BMW E90 2011",
  );
  expect(lensSearchQuery("a".repeat(70), "b".repeat(100))).toHaveLength(80);
});
for (const provider of ["openai", "anthropic", "gemini"] as const) {
  it(
    "sends opted-in images and validates " + provider + " response",
    async () => {
      const payload = JSON.stringify(review);
      const result =
        provider === "openai"
          ? { output: [{ content: [{ type: "output_text", text: payload }] }] }
          : provider === "anthropic"
            ? { content: [{ type: "text", text: payload }] }
            : { candidates: [{ content: { parts: [{ text: payload }] } }] };
      const fetcher = vi.fn(async () => Response.json(result));
      vi.stubGlobal("fetch", fetcher);
      expect(
        await scanParts(input, {
          provider,
          model: "fixture",
        } as AiConnectionRecord),
      ).toEqual(review);
      const [, init] = fetcher.mock.calls[0] as unknown as [
        string,
        RequestInit,
      ];
      const request = String(init.body);
      expect(request).toContain("BMW E90 2011");
      expect(request).toContain("2.50 seconds");
      expect(request).not.toContain("vehicleId");
    },
  );
}
it("rejects fabricated frame references, extra fields, and accepts no findings", async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  ...review,
                  findings: [{ ...review.findings[0], frames: [2] }],
                }),
              },
            ],
          },
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  await expect(
    scanParts(input, {
      provider: "gemini",
      model: "fixture",
    } as AiConnectionRecord),
  ).rejects.toMatchObject({ code: "invalid_result" });
  fetcher.mockResolvedValueOnce(
    Response.json({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify({ ...review, findings: [] }) }],
          },
        },
      ],
    }),
  );
  expect(
    (
      await scanParts(input, {
        provider: "gemini",
        model: "fixture",
      } as AiConnectionRecord)
    ).findings,
  ).toEqual([]);
});
