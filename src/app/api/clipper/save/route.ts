import {
  authenticateClipper,
  clipperHash,
  clipperJson,
} from "@/features/retail/clipper-server";
import {
  clipperDraftSchema,
  makeCloudClip,
} from "@/features/retail/clipper-account-contract";
import { readJsonRequest, productApiError } from "@/lib/api/guard";

export async function POST(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  let draft;
  try {
    draft = await readJsonRequest(request, clipperDraftSchema, 8192);
  } catch (error) {
    return productApiError(error, "Check the listing details and price.");
  }
  try {
    const at = new Date().toISOString();
    const entry = makeCloudClip(draft, at);
    if (!entry)
      return clipperJson(
        { error: "Enter a valid public listing, title, price and currency." },
        400,
      );
    const key = clipperHash(
      JSON.stringify([
        entry.id,
        entry.currency,
        entry.input.market,
        entry.input.destination,
      ]),
    );
    const { error } = await auth.admin
      .from("offer_clipper_offers")
      .upsert(
        { user_id: auth.userId, offer_key: key, entry, saved_at: at },
        { onConflict: "user_id,offer_key" },
      );
    if (error)
      return clipperJson(
        {
          error:
            error.code === "23514"
              ? "Your account has 100 saved offers. Remove an offer first."
              : "Could not save the offer.",
        },
        error.code === "23514" ? 409 : 503,
      );
    return clipperJson({ saved: true, key, savedAt: at });
  } catch {
    return clipperJson({ error: "Could not save the offer." }, 503);
  }
}
