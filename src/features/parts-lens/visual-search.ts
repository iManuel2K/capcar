import { z } from "zod";
import { isBoundedJpeg } from "@/features/driving-review/review-service";
import {
  searchEbayImage,
  RetailUnavailable,
} from "@/features/retail/ebay-provider";
import { type RetailItem } from "@/features/retail/retail-contracts";
import { lensFrameSchema } from "./contracts";
import { visualSearchResponseSchema } from "./visual-search-contracts";

export const visualSearchRequestSchema = z
  .object({
    consent: z.literal(true),
    image: lensFrameSchema.shape.image,
  })
  .strict()
  .refine(({ image }) => isBoundedJpeg(image), {
    message: "Select a valid JPEG preview.",
  });

export async function searchVisualOffers(image: string) {
  const data = await searchEbayImage(image.split(",")[1]);
  return visualSearchResponseSchema.parse({
    source: "ebay",
    checkedAt: data.checkedAt,
    items: data.items.slice(0, 12).map((item: RetailItem) => ({
      id: item.id,
      title: item.title,
      price: item.price,
      currency: item.currency,
      shipping: item.shipping,
      url: item.url,
      imageUrl: item.imageUrl,
      affiliate: item.affiliate,
    })),
  });
}
export function visualSearchFailure(error: unknown) {
  return error instanceof RetailUnavailable && error.kind === "rate_limit"
    ? { code: "quota", status: 429 }
    : { code: "unavailable", status: 503 };
}
