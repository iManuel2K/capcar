import { z } from "zod";
import { boardEntry, parseManualOffer, type BoardEntry } from "./parts-board";
import {
  ebayOfferIdentity,
  retailRequestSchema,
  safeRetailUrl,
} from "./retail-contracts";

export const clipperTokenPattern = /^cc_[A-Za-z0-9_-]{43}$/;
export const clipperDraftSchema = z
  .object({
    url: z.string().max(2048).refine(safeRetailUrl),
    title: z.string().trim().min(1).max(200),
    price: z.string().max(10),
    currency: z.enum(["EUR", "GBP", "USD"]),
    shipping: z.string().max(10).default(""),
    extraCosts: z.string().max(10).optional(),
  })
  .strict();
export const clipperCompareSchema = z
  .object({
    query: z.string().trim().min(3).max(80),
    vehicleId: z.string().min(1).max(120).optional(),
  })
  .strict();
export const clipperAccountActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("issue"),
      garageAccess: z.boolean().optional(),
      aiAccess: z.boolean().optional(),
      researchAccess: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("pair"),
      hash: z.string().regex(/^[a-f0-9]{64}$/),
      garageAccess: z.boolean().optional(),
      aiAccess: z.boolean().optional(),
      researchAccess: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("clearBuild"),
      key: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .strict(),
  z
    .object({
      action: z.literal("stopWatch"),
      key: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .strict(),
  z.object({ action: z.literal("revoke") }).strict(),
  z
    .object({
      action: z.literal("remove"),
      key: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .strict(),
]);
export const buildTargetSchema = z
  .object({
    vehicleId: z.string().min(1).max(120),
    buildId: z.string().min(1).max(120),
    itemId: z.string().min(1).max(120),
  })
  .strict();
export const clipperKeySchema = z.string().regex(/^[a-f0-9]{64}$/);
export const cloudClipSchema = z.object({
  offer_key: z.string().regex(/^[a-f0-9]{64}$/),
  entry: boardEntry,
  saved_at: z.iso.datetime({ offset: true }),
  watch_enabled: z.boolean().default(false),
  next_check_at: z.string().nullable().optional(),
  watch_status: z
    .enum(["pending", "available", "missing", "unavailable"])
    .nullable()
    .optional(),
  last_watch_at: z.string().nullable().optional(),
  alert_at: z.string().nullable().optional(),
  alert_kind: z.enum(["drop", "target"]).nullable().optional(),
  extra_costs: z.number().nonnegative().nullable().optional(),
  build_target: buildTargetSchema.nullable().optional(),
});
export const cloudClipsSchema = z.array(cloudClipSchema).max(100);
export type CloudClip = z.infer<typeof cloudClipSchema>;

export function sanitizedClipperUrl(raw: string) {
  if (!safeRetailUrl(raw)) return null;
  const url = new URL(raw);
  const variant = url.searchParams.get("var");
  url.search = "";
  url.hash = "";
  if (
    /^(www\.)?ebay\.(de|com|co\.uk|fr|it|es|at|nl|be)$/.test(url.hostname) &&
    variant &&
    /^\d{1,20}$/.test(variant)
  )
    url.searchParams.set("var", variant);
  return url.href;
}
export function makeCloudClip(
  draft: z.infer<typeof clipperDraftSchema>,
  at: string,
): BoardEntry | null {
  const url = sanitizedClipperUrl(draft.url);
  if (!url) return null;
  const offer = parseManualOffer({ ...draft, url });
  if (!offer) return null;
  const input = retailRequestSchema.parse({
    query: offer.title.length >= 3 ? offer.title.slice(0, 100) : "part",
    market: ebayOfferIdentity(url)?.market ?? "DE",
    destination: "DE",
  });
  return boardEntry.parse({
    ...offer,
    input,
    checkedAt: at,
    observation: "manual",
    target: null,
    history: [{ price: offer.price, at }],
  });
}
export function matchingClips(clips: CloudClip[], query: string) {
  const terms = query
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (!terms.length) return [];
  return clips
    .filter(({ entry }) =>
      terms.every((term) => entry.title.toLocaleLowerCase().includes(term)),
    )
    .slice(0, 8);
}
