import { z } from "zod";
import {
  safeEbayUrl,
  safeRetailImageUrl,
  safeRetailUrl,
  retailRequestSchema,
  type RetailItem,
  type RetailRequest,
} from "./retail-contracts";
export type BoardOffer = Omit<RetailItem, "provider"> & {
  provider?: RetailItem["provider"] | "kleinanzeigen";
};

function parseKleinanzeigenUrl(value: string) {
  if (value.length > 2048) return null;
  try {
    const url = new URL(value);
    const id = /^\/s-anzeige\/[^/]+\/(\d+)-\d+-\d+\/?$/.exec(url.pathname)?.[1];
    if (
      url.protocol !== "https:" ||
      !["www.kleinanzeigen.de", "kleinanzeigen.de"].includes(url.hostname) ||
      url.port ||
      url.username ||
      url.password ||
      !id
    )
      return null;
    return {
      id,
      href: "https://www.kleinanzeigen.de" + url.pathname.replace(/\/$/, ""),
    };
  } catch {
    return null;
  }
}

const manualAmount = z
  .string()
  .trim()
  .regex(/^\d{1,7}([.,]\d{1,2})?$/)
  .transform((value) => Number(value.replace(",", ".")))
  .pipe(z.number().nonnegative().max(1_000_000));

const kleinanzeigenFields = z.object({
  url: z
    .string()
    .trim()
    .transform((value, context) => {
      const listing = parseKleinanzeigenUrl(value);
      if (listing) return listing;
      context.addIssue({
        code: "custom",
        message: "Invalid Kleinanzeigen listing link.",
      });
      return z.NEVER;
    }),
  title: z.string().trim().min(1).max(200),
  price: manualAmount,
  shipping: z.union([z.literal("").transform(() => null), manualAmount]),
});

export function parseKleinanzeigenOffer(
  values: z.input<typeof kleinanzeigenFields>,
) {
  const result = kleinanzeigenFields.safeParse(values);
  if (!result.success) return null;
  const { url, title, price, shipping } = result.data;
  return {
    id: "kleinanzeigen:" + url.id,
    title,
    price,
    shipping,
    currency: "EUR",
    country: "DE",
    condition: "",
    url: url.href,
    affiliate: false,
    retailer: "Kleinanzeigen",
    provider: "kleinanzeigen",
  } satisfies BoardOffer;
}

export const boardEntry = z
  .object({
    id: z.string().min(1).max(200),
    title: z.string().min(1).max(500),
    price: z.number().finite().nonnegative(),
    currency: z.enum(["EUR", "USD", "GBP"]),
    shipping: z.number().finite().nonnegative().nullable(),
    country: z.string().nullable(),
    condition: z.string(),
    url: z.string(),
    retailer: z.string().max(80).optional(),
    provider: z.enum(["ebay", "partner", "kleinanzeigen"]).optional(),
    providerItemId: z.string().max(220).optional(),
    imageUrl: z.string().max(2048).refine(safeRetailImageUrl).optional(),
    affiliate: z.boolean(),
    input: retailRequestSchema,
    checkedAt: z.iso.datetime(),
    target: z.number().finite().positive().max(1e6).nullable(),
    history: z
      .array(
        z.object({
          price: z.number().finite().nonnegative(),
          at: z.iso.datetime(),
        }),
      )
      .max(30),
  })
  .superRefine((entry, context) => {
    const valid =
      entry.provider === "kleinanzeigen"
        ? Boolean(parseKleinanzeigenUrl(entry.url)) &&
          entry.currency === "EUR" &&
          entry.input.market === "DE"
        : entry.provider === "partner"
          ? safeRetailUrl(entry.url)
          : safeEbayUrl(entry.url);
    if (!valid)
      context.addIssue({ code: "custom", message: "Invalid merchant link." });
  });
export const boardSchema = z.array(boardEntry).max(12);
export type BoardEntry = z.infer<typeof boardEntry>;
export function boardKey(item: Pick<BoardEntry, "id" | "currency" | "input">) {
  return `${item.id}:${item.currency}:${item.input.market}:${item.input.destination}`;
}
export function observePrice(
  saved: BoardEntry,
  item: BoardOffer,
  at: string,
): BoardEntry {
  if (
    saved.id !== item.id ||
    saved.currency !== item.currency ||
    at <= saved.checkedAt
  )
    return saved;
  const history = [...saved.history];
  if (history.at(-1)?.price !== item.price)
    history.push({ price: item.price, at });
  return boardEntry.parse({
    ...saved,
    ...item,
    checkedAt: at,
    history: history.slice(-30),
  });
}
export function addToBoard(
  entries: BoardEntry[],
  item: BoardOffer,
  input: RetailRequest,
  at: string,
) {
  const entry = boardEntry.parse({
    ...item,
    input,
    checkedAt: at,
    target: null,
    history: [{ price: item.price, at }],
  });
  const existing = entries.findIndex(
    (value) => boardKey(value) === boardKey(entry),
  );
  if (existing >= 0)
    return entries.map((value, i) =>
      i === existing ? observePrice(value, item, at) : value,
    );
  if (entries.length >= 12) throw new Error("Board full");
  return [...entries, entry];
}
