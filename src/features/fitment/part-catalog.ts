import { z } from "zod";
import { printedPartNumberSchema } from "@/features/parts-lens/contracts";
import { safeRetailUrl } from "@/features/retail/retail-contracts";
import { requestExternalProvider } from "@/features/providers/external-json-provider";

export const catalogQuerySchema = z
  .object({
    partNumber: printedPartNumberSchema,
    manufacturer: z.string().trim().max(60).default(""),
  })
  .strict();
const partRecordSchema = z
  .object({
    matchedNumber: printedPartNumberSchema,
    matchedManufacturer: z.string().trim().min(1).max(60),
    number: printedPartNumberSchema,
    manufacturer: z.string().trim().min(1).max(60),
    relation: z.enum([
      "original-equipment",
      "supersession",
      "aftermarket-reference",
    ]),
    title: z.string().trim().min(1).max(120),
    sourceUrl: z.string().max(2048).refine(safeRetailUrl),
    note: z.string().max(200).default(""),
  })
  .strict();
const responseSchema = z.object({
  records: z.array(partRecordSchema).max(30),
  checkedAt: z.iso.datetime().optional(),
});
type Query = z.infer<typeof catalogQuerySchema>;
export type CatalogRecord = z.infer<typeof partRecordSchema>;
const normalized = (s: string) => s.trim().toUpperCase().replace(/[ .-]/g, "");

export function filterCatalogRecords(request: Query, value: unknown) {
  const parsed = responseSchema.parse(value);
  const seen = new Set<string>();
  return parsed.records.filter((record) => {
    if (normalized(record.matchedNumber) !== normalized(request.partNumber))
      return false;
    if (
      request.manufacturer &&
      normalized(record.matchedManufacturer) !==
        normalized(request.manufacturer)
    )
      return false;
    const key = [
      normalized(record.matchedManufacturer),
      normalized(record.manufacturer),
      normalized(record.number),
      record.relation,
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function lookupPartCatalog(
  request: Query,
  environment: Record<string, string | undefined> = process.env,
) {
  const endpoint = environment.CAPCAR_PART_CATALOG_ENDPOINT?.trim();
  const apiKey = environment.CAPCAR_PART_CATALOG_API_KEY?.trim();
  const provider = environment.CAPCAR_PART_CATALOG_NAME?.trim();
  if (!provider || !endpoint || !apiKey || !safeRetailUrl(endpoint))
    return {
      status: "unconfigured" as const,
      records: [],
      provider: null,
      checkedAt: null,
    };
  try {
    const value = await requestExternalProvider<Query, unknown>(
      { endpoint, apiKey },
      request,
    );
    const records = filterCatalogRecords(request, value);
    return {
      status: "available" as const,
      records,
      provider: provider.slice(0, 80),
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return {
      status: "unavailable" as const,
      records: [],
      provider: provider.slice(0, 80),
      checkedAt: null,
    };
  }
}
