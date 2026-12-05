import { createHash } from "node:crypto";
import { z } from "zod";
import {
  evaluateRetailVehicleMatch,
  exactOfferRequestSchema,
  exactOfferResponseSchema,
  retailRequestSchema,
  safeEbayUrl,
  safeRetailImageUrl,
  type RetailRequest,
  type RetailResponse,
} from "./retail-contracts";

const money = z.object({
  value: z.string().regex(/^\d+(\.\d{1,4})?$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
const responseSchema = z.object({
  total: z.number().optional(),
  next: z.string().optional(),
  itemSummaries: z
    .array(
      z.object({
        itemId: z.string(),
        title: z.string(),
        price: money,
        itemWebUrl: z.string(),
        image: z.object({ imageUrl: z.string().optional() }).nullish(),
        itemAffiliateWebUrl: z.string().optional(),
        condition: z.string().optional(),
        itemLocation: z.object({ country: z.string().optional() }).optional(),
        shippingOptions: z
          .array(
            z.object({
              shippingCost: money.optional(),
              minEstimatedDeliveryDate: z.iso
                .datetime({ offset: true })
                .optional()
                .catch(undefined),
              maxEstimatedDeliveryDate: z.iso
                .datetime({ offset: true })
                .optional()
                .catch(undefined),
            }),
          )
          .optional(),
      }),
    )
    .max(200)
    .default([]),
});
export class RetailUnavailable extends Error {
  constructor(
    message: string,
    public kind:
      | "configuration"
      | "authorization"
      | "rate_limit"
      | "timeout"
      | "unavailable" = "unavailable",
    public retryAfterSeconds?: number,
  ) {
    super(message);
  }
}
type TokenEntry = { value: string; expiresAt: number; key: string };
let applicationToken: TokenEntry | undefined;
let pendingToken: { key: string; promise: Promise<string> } | undefined;

async function requestApplicationToken(
  clientId: string,
  clientSecret: string,
  request: typeof fetch,
  signal: AbortSignal,
) {
  const key = createHash("sha256")
    .update(`${clientId}:${clientSecret}`)
    .digest("hex");
  if (applicationToken?.key === key && applicationToken.expiresAt > Date.now())
    return applicationToken.value;
  if (pendingToken?.key === key) return pendingToken.promise;
  const promise = mintApplicationToken(
    clientId,
    clientSecret,
    key,
    request,
    signal,
  );
  pendingToken = { key, promise };
  try {
    return await promise;
  } finally {
    if (pendingToken?.promise === promise) pendingToken = undefined;
  }
}

async function mintApplicationToken(
  clientId: string,
  clientSecret: string,
  key: string,
  request: typeof fetch,
  signal: AbortSignal,
) {
  let response: Response;
  try {
    response = await request("https://api.ebay.com/identity/v1/oauth2/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        scope: "https://api.ebay.com/oauth/api_scope",
      }),
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
      redirect: "error",
    });
  } catch (error) {
    throw new RetailUnavailable(
      isTimeoutError(error)
        ? "eBay authorization took too long. Try again shortly."
        : "eBay authorization could not be reached. Try again shortly.",
      isTimeoutError(error) ? "timeout" : "unavailable",
    );
  }
  if (!response.ok)
    throw new RetailUnavailable(
      response.status === 400 || response.status === 401
        ? "eBay rejected CapCar's production App ID or Cert ID."
        : "eBay authorization is temporarily unavailable.",
      response.status === 400 || response.status === 401
        ? "authorization"
        : response.status === 429
          ? "rate_limit"
          : "unavailable",
      response.status === 429
        ? parseRetryAfter(response.headers.get("retry-after"))
        : undefined,
    );
  const parsed = z
    .object({
      access_token: z.string().min(1),
      expires_in: z.number().positive(),
    })
    .safeParse(await response.json().catch(() => null));
  if (!parsed.success)
    throw new RetailUnavailable(
      "eBay returned an unreadable authorization response.",
    );
  applicationToken = {
    value: parsed.data.access_token,
    key,
    expiresAt: Date.now() + Math.max(0, parsed.data.expires_in - 120) * 1_000,
  };
  return applicationToken.value;
}
export async function searchEbay(
  input: RetailRequest,
  env: Record<string, string | undefined> = process.env,
  request: typeof fetch = fetch,
): Promise<RetailResponse> {
  return browseEbay(input, env, request);
}

/** Image relevance is returned by eBay itself; no AI keyword substitution. */
export async function searchEbayImage(
  image: string,
  env: Record<string, string | undefined> = process.env,
  request: typeof fetch = fetch,
): Promise<RetailResponse> {
  return browseEbay(
    retailRequestSchema.parse({
      query: "automotive parts",
      market: "DE",
      destination: "DE",
      sort: "bestMatch",
    }),
    env,
    request,
    image,
  );
}

async function browseEbay(
  input: RetailRequest,
  env: Record<string, string | undefined>,
  request: typeof fetch,
  image?: string,
): Promise<RetailResponse> {
  // One shared deadline includes token minting and the single permitted auth recovery.
  const deadline = AbortSignal.timeout(22_000);
  const clientId = env.CAPCAR_EBAY_CLIENT_ID?.trim();
  const clientSecret = env.CAPCAR_EBAY_CLIENT_SECRET?.trim();
  const staticToken = env.CAPCAR_EBAY_ACCESS_TOKEN?.trim();
  if (!staticToken && !(clientId && clientSecret))
    throw new RetailUnavailable(
      "Live retailer search is not connected yet.",
      "configuration",
    );
  // Renewable application credentials take precedence over an expiring static token.
  let token =
    clientId && clientSecret
      ? await requestApplicationToken(clientId, clientSecret, request, deadline)
      : staticToken!;
  const url = new URL(
    image
      ? "https://api.ebay.com/buy/browse/v1/item_summary/search_by_image"
      : "https://api.ebay.com/buy/browse/v1/item_summary/search",
  );
  if (!image) url.searchParams.set("q", input.query);
  url.searchParams.set("limit", "20");
  url.searchParams.set("offset", String(input.page * 20));
  const filters = [
    `deliveryCountry:${input.destination}`,
    "buyingOptions:{FIXED_PRICE}",
  ];
  const conditionIds = { new: "1000", used: "3000", parts: "7000" };
  if (input.condition !== "all")
    filters.push(`conditionIds:{${conditionIds[input.condition]}}`);
  if (input.minPrice !== undefined || input.maxPrice !== undefined) {
    const currency =
      input.market === "GB" ? "GBP" : input.market === "US" ? "USD" : "EUR";
    filters.push(
      `price:[${input.minPrice ?? ""}..${input.maxPrice ?? ""}]`,
      `priceCurrency:${currency}`,
    );
  }
  url.searchParams.set("filter", filters.join(","));
  const sorts = {
    priceAsc: "price",
    priceDesc: "-price",
    newest: "newlyListed",
  };
  if (input.sort !== "bestMatch")
    url.searchParams.set("sort", sorts[input.sort]);
  const campaign = env.CAPCAR_EBAY_CAMPAIGN_ID?.trim();
  if (campaign && !/^\d{1,30}$/.test(campaign))
    throw new RetailUnavailable(
      "Affiliate configuration is invalid.",
      "configuration",
    );
  let response: Response;
  try {
    const browse = () =>
      request(url, {
        ...(image ? { method: "POST", body: JSON.stringify({ image }) } : {}),
        headers: {
          Authorization: `Bearer ${token}`,
          ...(image
            ? { "Content-Type": "application/json", Accept: "application/json" }
            : {}),
          "X-EBAY-C-MARKETPLACE-ID": `EBAY_${input.market}`,
          ...(campaign
            ? { "X-EBAY-C-ENDUSERCTX": `affiliateCampaignId=${campaign}` }
            : {}),
        },
        cache: "no-store",
        signal: AbortSignal.any([deadline, AbortSignal.timeout(12_000)]),
        redirect: "error",
      });
    response = await browse();
    if (
      response.status === 401 &&
      clientId &&
      clientSecret &&
      !deadline.aborted
    ) {
      // Do not evict a newer token refreshed by another concurrent search.
      if (applicationToken?.value === token) applicationToken = undefined;
      token = await requestApplicationToken(
        clientId,
        clientSecret,
        request,
        deadline,
      );
      response = await browse();
    }
  } catch (error) {
    if (error instanceof RetailUnavailable) throw error;
    throw new RetailUnavailable(
      isTimeoutError(error) || deadline.aborted
        ? "eBay search took too long. Try again shortly."
        : "eBay search could not be reached. Try again shortly.",
      isTimeoutError(error) || deadline.aborted ? "timeout" : "unavailable",
    );
  }
  if (!response.ok) {
    const retryAfterSeconds = parseRetryAfter(
      response.headers.get("retry-after"),
    );
    throw new RetailUnavailable(
      response.status === 401 || response.status === 403
        ? "eBay rejected CapCar's Browse API access. Check that the production keyset has Buy API access."
        : response.status === 429
          ? "eBay's current request allowance has been reached. Try again later."
          : "eBay could not complete this search. Try again shortly.",
      response.status === 401 || response.status === 403
        ? "authorization"
        : response.status === 429
          ? "rate_limit"
          : "unavailable",
      response.status === 429 ? retryAfterSeconds : undefined,
    );
  }
  const parsedPayload = responseSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!parsedPayload.success)
    throw new RetailUnavailable(
      "eBay returned listings CapCar could not read.",
    );
  const payload = parsedPayload.data;
  return {
    source: "ebay",
    checkedAt: new Date().toISOString(),
    hasMore: Boolean(payload.next) && input.page < 9,
    warning:
      "Retailer results are not fitment verification. Shipping may change with your address; taxes and import charges may be additional. Confirm availability and the final total at the retailer. No currency conversion is applied.",
    items: payload.itemSummaries.flatMap((item) => {
      const affiliate = Boolean(
        campaign &&
        item.itemAffiliateWebUrl &&
        safeEbayUrl(item.itemAffiliateWebUrl),
      );
      const target = affiliate ? item.itemAffiliateWebUrl! : item.itemWebUrl;
      if (!safeEbayUrl(target)) return [];
      const selectedShipping = item.shippingOptions?.[0];
      const shipping = selectedShipping?.shippingCost;
      const earliest = selectedShipping?.minEstimatedDeliveryDate;
      const latest = selectedShipping?.maxEstimatedDeliveryDate;
      const imageUrl = item.image?.imageUrl;
      return [
        {
          id: item.itemId,
          title: item.title,
          price: Number(item.price.value),
          currency: item.price.currency,
          shipping:
            shipping?.currency === item.price.currency
              ? Number(shipping.value)
              : null,
          country: item.itemLocation?.country ?? null,
          condition: item.condition ?? "Not specified",
          ...(earliest || latest ? { delivery: { earliest, latest } } : {}),
          url: target,
          ...(imageUrl &&
          imageUrl.length <= 2048 &&
          safeRetailImageUrl(imageUrl)
            ? { imageUrl }
            : {}),
          affiliate,
          retailer: "eBay",
          provider: "ebay",
          providerItemId: item.itemId,
          vehicleMatch: evaluateRetailVehicleMatch(input.vehicle),
        },
      ];
    }),
  };
}

function isTimeoutError(error: unknown) {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

function parseRetryAfter(value: string | null) {
  if (!value) return 60;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.min(3_600, Math.max(60, seconds));
  const date = Date.parse(value);
  if (!Number.isFinite(date)) return 60;
  return Math.min(3_600, Math.max(60, Math.ceil((date - Date.now()) / 1_000)));
}

export async function getEbayListingPhoto(
  itemId: string,
  market: string,
  signal: AbortSignal,
) {
  const clientId = process.env.CAPCAR_EBAY_CLIENT_ID?.trim();
  const clientSecret = process.env.CAPCAR_EBAY_CLIENT_SECRET?.trim();
  const token =
    clientId && clientSecret
      ? await requestApplicationToken(clientId, clientSecret, fetch, signal)
      : process.env.CAPCAR_EBAY_ACCESS_TOKEN?.trim();
  if (!token) return undefined;
  const response = await fetch(
    `https://api.ebay.com/buy/browse/v1/item/${encodeURIComponent(itemId)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "X-EBAY-C-MARKETPLACE-ID": `EBAY_${market}`,
      },
      cache: "no-store",
      redirect: "error",
      signal,
    },
  );
  if (!response.ok) return undefined;
  const item = z
    .object({
      image: z.object({
        imageUrl: z.string().max(2048).refine(safeRetailImageUrl),
      }),
    })
    .safeParse(await response.json());
  return item.success ? item.data.image.imageUrl : undefined;
}

export async function getExactEbayOffer(
  input: z.infer<typeof exactOfferRequestSchema>,
  signal: AbortSignal,
  environment: Record<string, string | undefined> = process.env,
) {
  const clientId = environment.CAPCAR_EBAY_CLIENT_ID?.trim();
  const clientSecret = environment.CAPCAR_EBAY_CLIENT_SECRET?.trim();
  const token =
    clientId && clientSecret
      ? await requestApplicationToken(clientId, clientSecret, fetch, signal)
      : environment.CAPCAR_EBAY_ACCESS_TOKEN?.trim();
  if (!token)
    throw new RetailUnavailable(
      "Live retailer search is not connected.",
      "configuration",
    );

  const response = await fetch(
    `https://api.ebay.com/buy/browse/v1/item/${encodeURIComponent(input.itemId)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "X-EBAY-C-MARKETPLACE-ID": `EBAY_${input.market}`,
        "X-EBAY-C-ENDUSERCTX": `contextualLocation=country%3D${input.destination}`,
      },
      cache: "no-store",
      redirect: "error",
      signal,
    },
  );
  const at = new Date().toISOString();
  if (response.status === 404 || response.status === 410)
    return { status: "notFound" as const, at };
  if (!response.ok)
    throw new RetailUnavailable(
      "The retailer did not complete the exact listing check.",
      response.status === 429 ? "rate_limit" : "unavailable",
    );
  const item = responseSchema.shape.itemSummaries
    .unwrap()
    .element.parse(await response.json());
  if (item.itemId !== input.itemId)
    throw new RetailUnavailable("The provider returned a different listing.");
  const shipping = item.shippingOptions?.[0]?.shippingCost;
  const image = item.image?.imageUrl;
  return exactOfferResponseSchema.parse({
    status: "available",
    at,
    item: {
      id: item.itemId,
      providerItemId: item.itemId,
      title: item.title,
      price: Number(item.price.value),
      currency: item.price.currency,
      shipping:
        shipping?.currency === item.price.currency
          ? Number(shipping.value)
          : null,
      country: item.itemLocation?.country ?? null,
      condition: item.condition ?? "",
      url: item.itemWebUrl,
      affiliate: false,
      retailer: "eBay",
      provider: "ebay",
      imageUrl:
        image && image.length <= 2048 && safeRetailImageUrl(image)
          ? image
          : undefined,
    },
  });
}
