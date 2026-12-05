import {
  clipperWatchSecret,
  signClipperWatch,
  watchableRetailEntry,
} from "@/features/retail/clipper-watch-ticket";
import {
  authenticateClipper,
  clipperJson,
  readCloudClips,
  clipperScopes,
} from "@/features/retail/clipper-server";
import {
  clipperCompareSchema,
  matchingClips,
} from "@/features/retail/clipper-account-contract";
import { clipperGarage } from "@/features/retail/clipper-workspace";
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
  let vehicle;
  try {
    if (input.vehicleId) {
      if (
        !(await clipperScopes(auth.admin, auth.userId, auth.hash)).garageAccess
      )
        return clipperJson({ error: "Garage access not granted." }, 403);
      const selected = (
        await clipperGarage(auth.admin, auth.userId)
      ).vehicles.find((v) => v.id === input.vehicleId);
      if (!selected) return clipperJson({ error: "Vehicle not found." }, 404);
      const { id: _, ...identity } = selected;
      void _;
      vehicle = identity;
    }
    saved = matchingClips(
      await readCloudClips(auth.admin, auth.userId),
      input.query,
    ).map((clip) => ({ ...clip, build_target: null }));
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
        ...(vehicle ? { vehicle } : {}),
      }),
    );
    return clipperJson({
      saved,
      live: result.items
        .filter((item) => safeRetailUrl(item.url))
        .slice(0, 12)
        .map((item) => {
          const secret =
            result.freshness === "stale" ? undefined : clipperWatchSecret();
          const entry =
            secret && watchableRetailEntry(item, input.query, result.checkedAt);
          return secret && entry
            ? {
                ...item,
                watchTicket: signClipperWatch(auth.userId, entry, secret),
              }
            : item;
        }),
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
