import { z } from "zod";

import { requestExternalProvider } from "@/features/providers/external-json-provider";
import {
  evaluateRetailVehicleMatch,
  retailApplicabilitySchema,
  safeRetailUrl,
  type RetailRequest,
  type RetailResponse,
} from "@/features/retail/retail-contracts";

const responseSchema = z.object({
  checkedAt: z.iso.datetime().optional(),
  hasMore: z.boolean().default(false),
  warning: z.string().max(500).default("Confirm fitment and checkout totals."),
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(220),
        title: z.string().min(2).max(500),
        price: z.number().finite().nonnegative(),
        currency: z.enum(["EUR", "GBP", "USD"]),
        shipping: z.number().finite().nonnegative().nullable(),
        country: z.string().max(3).nullable(),
        condition: z.string().min(1).max(80),
        delivery: z
          .object({
            earliest: z.iso.datetime({ offset: true }).optional(),
            latest: z.iso.datetime({ offset: true }).optional(),
          })
          .optional()
          .catch(undefined),
        url: z.string().refine(safeRetailUrl),
        fitment: retailApplicabilitySchema.optional(),
      }),
    )
    .max(50),
});

export function getPartnerRetailConnection(
  environment: Record<string, string | undefined> = process.env,
) {
  const name = environment.CAPCAR_RETAIL_PARTNER_NAME?.trim();
  const endpoint = environment.CAPCAR_RETAIL_PARTNER_ENDPOINT?.trim();
  const apiKey = environment.CAPCAR_RETAIL_PARTNER_API_KEY?.trim();
  if (!name && !endpoint && !apiKey) return undefined;
  if (!name || !endpoint || !apiKey)
    throw new Error("The partner retailer adapter is only partly configured.");
  if (!safeRetailUrl(endpoint))
    throw new Error(
      "The partner retailer endpoint must be a public HTTPS URL.",
    );
  return { name: name.slice(0, 80), endpoint, apiKey };
}

const partnerFeedsSchema = z
  .array(
    z.object({
      id: z.string().regex(/^[a-z0-9-]{1,24}$/),
      name: z.string().trim().min(2).max(80),
      endpoint: z.string().refine(safeRetailUrl),
      apiKey: z.string().trim().min(1),
    }),
  )
  .max(3)
  .refine((feeds) => new Set(feeds.map(({ id }) => id)).size === feeds.length);

export async function searchPartnerRetailer(
  input: RetailRequest,
  environment: Record<string, string | undefined> = process.env,
): Promise<RetailResponse | undefined> {
  const legacy = getPartnerRetailConnection(environment);
  const configured = environment.CAPCAR_RETAIL_PARTNER_FEEDS;
  const feeds = configured
    ? partnerFeedsSchema.parse(JSON.parse(configured))
    : [];
  const connections = [...(legacy ? [{ ...legacy, id: "" }] : []), ...feeds];
  if (!connections.length) return undefined;
  const attempts = await Promise.allSettled(
    connections.map(async (connection) => {
      const payload = responseSchema.parse(
        await requestExternalProvider<RetailRequest, unknown>(
          connection,
          input,
        ),
      );
      return {
        ...payload,
        items: payload.items.flatMap((item) => {
          const id = connection.id ? `${connection.id}:${item.id}` : item.id;
          // Leave room for the partner prefix in existing quote storage.
          if (connection.id && id.length > 200) return [];
          return [
            {
              id,
              title: item.title,
              price: item.price,
              currency: item.currency,
              shipping: item.shipping,
              country: item.country,
              condition: item.condition,
              ...(item.delivery ? { delivery: item.delivery } : {}),
              url: item.url,
              affiliate: false as const,
              retailer: connection.name,
              provider: "partner" as const,
              providerItemId: id,
              vehicleMatch: evaluateRetailVehicleMatch(
                input.vehicle,
                item.fitment,
              ),
            },
          ];
        }),
      };
    }),
  );
  const results = attempts.flatMap((attempt) =>
    attempt.status === "fulfilled" ? [attempt.value] : [],
  );
  if (!results.length)
    throw new Error("Connected partner feeds are unavailable.");
  const name =
    connections.length === 1 ? connections[0].name : "Retail partners";
  return {
    source: "partner",
    checkedAt:
      results.length === 1 && results[0].checkedAt
        ? results[0].checkedAt
        : new Date().toISOString(),
    hasMore: results.some((result) => result.hasMore),
    warning: results[0].warning,
    providers: [{ id: "partner", label: name, status: "available" }],
    items: results.flatMap((result) => result.items).slice(0, 60),
  };
}
