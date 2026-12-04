import {
  authenticateClipper,
  clipperJson,
  readCloudClips,
} from "@/features/retail/clipper-server";
import {
  clipperCompareSchema,
  matchingClips,
} from "@/features/retail/clipper-account-contract";
import { readJsonRequest, productApiError } from "@/lib/api/guard";
import { guardPublicRetail } from "@/lib/api/public-retail-guard";
import { searchRetailers } from "@/features/retail/multi-retailer-provider";
import {
  retailRequestSchema,
  safeRetailUrl,
} from "@/features/retail/retail-contracts";

export async function POST(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  let input;
  try {
    input = await readJsonRequest(request, clipperCompareSchema, 1024);
  } catch (error) {
    return productApiError(error, "Enter a search phrase.");
  }
  let saved;
  try {
    saved = matchingClips(
      await readCloudClips(auth.admin, auth.userId),
      input.query,
    );
  } catch {
    return clipperJson({ error: "Saved offers are unavailable." }, 503);
  }
  // Do not bypass the existing shared provider budget.
  const blocked = await guardPublicRetail();
  if (blocked)
    return clipperJson({
      saved,
      live: [],
      providers: [],
      liveStatus: "unavailable",
      checkedAt: null,
    });
  try {
    const result = await searchRetailers(
      retailRequestSchema.parse({
        query: input.query,
        market: "DE",
        destination: "DE",
        sort: "priceAsc",
      }),
    );
    return clipperJson({
      saved,
      live: result.items.filter((item) => safeRetailUrl(item.url)).slice(0, 12),
      providers: result.providers ?? [],
      liveStatus: result.freshness === "stale" ? "stale" : "live",
      checkedAt: result.checkedAt,
    });
  } catch {
    return clipperJson({
      saved,
      live: [],
      providers: [],
      liveStatus: "unavailable",
      checkedAt: null,
    });
  }
}
