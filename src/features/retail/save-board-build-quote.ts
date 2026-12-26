import {
  quoteFromRetail,
  updateWorkbench,
} from "@/features/builds/build-workbench";
import { quoteSchema } from "@/features/builds/build-workbench-schema";
import { togglePriceWatch } from "@/features/builds/price-watch";
import { boardEntry, type BoardEntry } from "./parts-board";

export function saveBoardBuildQuote(
  entry: BoardEntry,
  vehicleId: string,
  buildId: string,
  itemId: string,
  watch: boolean,
  storage: Pick<Storage, "getItem" | "setItem">,
  extraCosts?: number | null,
) {
  const offer = boardEntry.parse(entry);
  return updateWorkbench(
    vehicleId,
    buildId,
    itemId,
    storage,
    (current, item) => {
      if (item.status !== "planned" || current.purchase)
        throw new Error("Choose a planned build item.");

      const provider =
        offer.provider === "partner" || offer.provider === "ebay"
          ? offer.provider
          : offer.provider === undefined && offer.observation !== "manual"
            ? "ebay"
            : undefined;
      const existing = current.quotes.find(
        (quote) =>
          quote.currency === offer.currency &&
          quote.destination === offer.input.destination &&
          (provider
            ? quote.provider === provider &&
              quote.providerItemId === (offer.providerItemId ?? offer.id)
            : quote.origin === "owner-quote" && quote.url === offer.url),
      );
      const quote =
        existing ??
        (provider
          ? quoteFromRetail(
              {
                ...offer,
                title:
                  offer.title.length >= 2
                    ? offer.title
                    : `${offer.title} listing`,
                condition: offer.condition || "Unknown",
                provider,
              },
              offer.checkedAt,
              offer.input.destination,
              offer.input.market,
            )
          : quoteSchema.parse({
              id: crypto.randomUUID(),
              retailer: offer.retailer || "Retailer",
              title:
                offer.title.length >= 2
                  ? offer.title
                  : `${offer.title} listing`,
              partNumber: "",
              url: offer.url,
              origin: "owner-quote",
              affiliate: offer.affiliate,
              market: offer.input.market,
              price: offer.price,
              shipping: offer.shipping,
              extraCharges: null,
              currency: offer.currency,
              condition: offer.condition || "Unknown",
              destination: offer.input.destination,
              sellerHistory: "",
              warranty: "",
              returns: "",
              delivery: "",
              observedAt: offer.checkedAt,
            }));
      const next = existing
        ? current
        : {
            ...current,
            quotes: [
              ...current.quotes,
              extraCosts == null
                ? quote
                : quoteSchema.parse({ ...quote, extraCharges: extraCosts }),
            ],
          };
      // These watches use the existing delivered-total basis, unlike the item-only board target.
      return watch &&
        provider &&
        !next.watches.some((item) => item.quoteId === quote.id)
        ? togglePriceWatch(next, quote, undefined)
        : next;
    },
  );
}
