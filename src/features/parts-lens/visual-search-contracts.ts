import { z } from "zod";
import {
  safeEbayUrl,
  safeRetailImageUrl,
} from "@/features/retail/retail-contracts";
export const visualOfferSchema = z.object({
  id: z.string(),
  title: z.string(),
  price: z.number().finite().nonnegative(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  shipping: z.number().finite().nonnegative().nullable(),
  url: z.string().refine(safeEbayUrl),
  imageUrl: z.string().refine(safeRetailImageUrl).optional(),
  affiliate: z.boolean(),
});
export const visualSearchResponseSchema = z.object({
  source: z.literal("ebay"),
  checkedAt: z.string().datetime(),
  items: z.array(visualOfferSchema).max(12),
});
export type VisualSearchResponse = z.infer<typeof visualSearchResponseSchema>;
