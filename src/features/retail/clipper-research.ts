import { z } from "zod";
import { printedPartNumberSchema } from "@/features/parts-lens/contracts";

const text = (length: number) => z.string().trim().min(1).max(length);
export const inspirationPartSchema = z
  .object({
    title: text(100),
    evidence: text(250),
    confidence: z.enum(["likely", "possible", "unclear"]),
    partNumber: printedPartNumberSchema.optional(),
    checks: z.array(text(150)).min(1).max(3),
    stage: z.enum(["foundation", "handling", "appearance", "performance"]),
  })
  .strict();
export const inspirationDraftSchema = z
  .object({
    title: z.string().trim().min(3).max(60),
    vehicleId: text(120),
    parts: z.array(inspirationPartSchema).min(1).max(5),
    budget: z.number().int().min(0).max(1000000),
  })
  .strict();
const payload = {
  wishlist: z.object({ title: text(120) }).strict(),
  history: z
    .object({ action: text(60), query: z.string().trim().max(100) })
    .strict(),
  inspiration: inspirationDraftSchema,
};
const uuid = z.uuid();
export const researchEntrySchema = z.discriminatedUnion("kind", [
  z
    .object({
      id: uuid,
      kind: z.literal("wishlist"),
      payload: payload.wishlist,
    })
    .strict(),
  z
    .object({ id: uuid, kind: z.literal("history"), payload: payload.history })
    .strict(),
  z
    .object({
      id: uuid,
      kind: z.literal("inspiration"),
      payload: payload.inspiration,
    })
    .strict(),
]);
export const researchRowSchema = z.discriminatedUnion("kind", [
  z.object({
    id: uuid,
    kind: z.literal("wishlist"),
    payload: payload.wishlist,
    created_at: z.iso.datetime({ offset: true }),
  }),
  z.object({
    id: uuid,
    kind: z.literal("history"),
    payload: payload.history,
    created_at: z.iso.datetime({ offset: true }),
  }),
  z.object({
    id: uuid,
    kind: z.literal("inspiration"),
    payload: payload.inspiration,
    created_at: z.iso.datetime({ offset: true }),
  }),
]);
export const researchActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("save"),
      entries: z.array(researchEntrySchema).min(1).max(30),
    })
    .strict(),
  z.object({ action: z.literal("remove"), id: uuid }).strict(),
  z.object({ action: z.literal("clearHistory") }).strict(),
]);
export type ResearchRow = z.infer<typeof researchRowSchema>;
export type InspirationDraft = z.infer<typeof inspirationDraftSchema>;
