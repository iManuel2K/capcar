import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { boardEntry, type BoardEntry } from "./parts-board";
import {
  ebayOfferIdentity,
  retailRequestSchema,
  safeRetailUrl,
  type RetailItem,
} from "./retail-contracts";
import { sanitizedClipperUrl } from "./clipper-account-contract";

const lifetime = 10 * 60_000;
const payloadSchema = z
  .object({ user: z.string().min(1), expires: z.number(), entry: boardEntry })
  .strict();

function signature(value: string, secret: string) {
  return createHmac("sha256", secret)
    .update("capcar-clipper-watch-v2:")
    .update(value)
    .digest();
}

export function clipperWatchSecret() {
  return (
    process.env.CLIPPER_WATCH_SECRET?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

export function watchableRetailEntry(
  item: RetailItem,
  query: string,
  at: string,
): BoardEntry | null {
  const identity =
    item.provider === "ebay" ? ebayOfferIdentity(item.url) : null;
  if (item.provider !== "partner" && (!identity || item.id !== identity.itemId))
    return null;
  if (
    item.provider === "partner" &&
    (!item.providerItemId || item.id !== item.providerItemId)
  )
    return null;
  const url = sanitizedClipperUrl(item.url);
  if (
    !url ||
    !safeRetailUrl(url) ||
    item.price > 1e6 ||
    (item.shipping ?? 0) > 1e6
  )
    return null;
  const input = retailRequestSchema.safeParse({
    query,
    market: identity?.market ?? "DE",
    destination: "DE",
  });
  if (!input.success) return null;
  const result = boardEntry.safeParse({
    ...item,
    url,
    input: input.data,
    checkedAt: at,
    observation: "provider",
    history: [{ price: item.price, at }],
    target: null,
  });
  return result.success ? result.data : null;
}

export function signClipperWatch(
  user: string,
  entry: BoardEntry,
  secret: string,
  now = Date.now(),
) {
  const body = Buffer.from(
    JSON.stringify({ user, entry, expires: now + lifetime }),
  ).toString("base64url");
  return body + "." + signature(body, secret).toString("base64url");
}

export function readClipperWatch(
  ticket: string,
  user: string,
  secret: string,
  now = Date.now(),
) {
  if (!/^[\w-]{1,9500}\.[\w-]{43}$/.test(ticket)) return null;
  try {
    const [body, digest] = ticket.split(".");
    const actual = Buffer.from(digest, "base64url");
    if (
      actual.length !== 32 ||
      !timingSafeEqual(actual, signature(body, secret))
    )
      return null;
    const parsed = payloadSchema.safeParse(
      JSON.parse(Buffer.from(body, "base64url").toString("utf8")),
    );
    if (
      !parsed.success ||
      parsed.data.user !== user ||
      parsed.data.expires <= now
    )
      return null;
    return parsed.data.entry;
  } catch {
    return null;
  }
}
