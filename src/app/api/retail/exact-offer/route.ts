import {
  getExactEbayOffer,
  RetailUnavailable,
} from "@/features/retail/ebay-provider";
import { exactOfferRequestSchema } from "@/features/retail/retail-contracts";
import {
  isSameOriginRequest,
  productApiError,
  readJsonRequest,
} from "@/lib/api/guard";
import { guardPublicRetail } from "@/lib/api/public-retail-guard";

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!isSameOriginRequest(request))
    return Response.json(
      { error: "Same-origin request required." },
      { status: 403, headers },
    );
  let input;
  try {
    input = await readJsonRequest(request, exactOfferRequestSchema);
  } catch (error) {
    return productApiError(error, "Enter a supported retailer listing.");
  }
  const blocked = await guardPublicRetail();
  if (blocked) return blocked;
  try {
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(10_000),
    ]);
    return Response.json(await getExactEbayOffer(input, signal), { headers });
  } catch (error) {
    return Response.json(
      { error: "The retailer check is unavailable." },
      {
        status:
          error instanceof RetailUnavailable && error.kind === "rate_limit"
            ? 429
            : 503,
        headers,
      },
    );
  }
}
