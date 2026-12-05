import { createClient } from "@supabase/supabase-js";
import { getPriceWatchEnvironment } from "./environment";
import { cloudClipsSchema } from "../../../../src/features/retail/clipper-account-contract";
import { ebayOfferIdentity } from "../../../../src/features/retail/retail-contracts";
import { getExactEbayOffer } from "../../../../src/features/retail/ebay-provider";
import { searchPartnerRetailer } from "../../../../src/features/retail/partner-retail-provider";
import { observePrice } from "../../../../src/features/retail/parts-board";

// An additional bounded queue per six-hour run. No marketplace page scraping.
export async function runClipperWatches(now = new Date()) {
  const env = getPriceWatchEnvironment();
  const db = createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db
    .from("offer_clipper_offers")
    .select(
      "user_id,offer_key,entry,saved_at,watch_enabled,next_check_at,watch_status,last_watch_at,alert_at,alert_kind,extra_costs,build_target",
    )
    .eq("watch_enabled", true)
    .lte("next_check_at", now.toISOString())
    .order("next_check_at", { ascending: true })
    .limit(8);
  if (error) throw Error("Clipper watch queue unavailable.");
  let checked = 0,
    updated = 0;
  for (const row of data ?? []) {
    const parsed = cloudClipsSchema.element.safeParse(row);
    if (!parsed.success) continue;
    const clip = parsed.data,
      identity = ebayOfferIdentity(clip.entry.url);
    const partner =
      clip.entry.provider === "partner" &&
      clip.entry.observation === "provider" &&
      clip.entry.providerItemId;
    if ((!identity && !partner) || !clip.next_check_at) continue;
    const next = new Date(now.getTime() + 6 * 3600000).toISOString();
    // Claim only this due version; a concurrent reconfiguration invalidates this claim.
    const { data: claim, error: claimError } = await db
      .from("offer_clipper_offers")
      .update({ next_check_at: next })
      .eq("user_id", row.user_id)
      .eq("offer_key", clip.offer_key)
      .eq("watch_enabled", true)
      .eq("next_check_at", clip.next_check_at)
      .select("offer_key")
      .maybeSingle();
    if (claimError || !claim) continue;
    checked++;
    const at = now.toISOString();
    let update: Record<string, unknown> = {
      last_watch_at: at,
      watch_status: "unavailable",
    };
    try {
      const result = partner
        ? await searchPartnerRetailer(clip.entry.input, env.providers).then(
            (response) => {
              const item = response?.items.find(
                (offer) =>
                  offer.provider === "partner" &&
                  offer.providerItemId === partner &&
                  offer.id === clip.entry.id &&
                  offer.currency === clip.entry.currency,
              );
              return item && response
                ? { status: "available" as const, item, at: response.checkedAt }
                : null;
            },
          )
        : identity
          ? await getExactEbayOffer(
              {
                itemId: identity.itemId,
                market: identity.market,
                destination: clip.entry.input.destination,
              },
              AbortSignal.timeout(12000),
              env.providers,
            )
          : null;
      if (result?.status === "notFound") update.watch_status = "missing";
      else if (
        result &&
        result.item.currency === clip.entry.currency &&
        result.item.id === clip.entry.id
      ) {
        const entry = observePrice(clip.entry, result.item, result.at);
        // Keep target and history from the current CAS version. Price alerts are item-only.
        const reached =
          clip.entry.target !== null &&
          clip.entry.price > clip.entry.target &&
          entry.price <= clip.entry.target;
        const drop = entry.price < clip.entry.price;
        update = {
          entry,
          saved_at: result.at,
          last_watch_at: result.at,
          watch_status: "available",
          ...(reached || drop
            ? { alert_at: result.at, alert_kind: reached ? "target" : "drop" }
            : {}),
        };
      }
    } catch {
      /* unavailable is truthful; do not invent a price or mark sold */
    }
    const { data: written, error: writeError } = await db
      .from("offer_clipper_offers")
      .update(update)
      .eq("user_id", row.user_id)
      .eq("offer_key", clip.offer_key)
      .eq("watch_enabled", true)
      .eq("next_check_at", next)
      .eq("saved_at", clip.saved_at)
      .select("offer_key")
      .maybeSingle();
    if (!writeError && written) updated++;
  }
  return { checked, updated };
}
