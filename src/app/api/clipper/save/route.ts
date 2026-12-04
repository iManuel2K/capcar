import {
  authenticateClipper,
  clipperHash,
  clipperJson,
} from "@/features/retail/clipper-server";
import {
  clipperDraftSchema,
  makeCloudClip,
} from "@/features/retail/clipper-account-contract";
import { manualAmount } from "@/features/retail/parts-board";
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
    const extra = draft.extraCosts?.trim()
      ? manualAmount.safeParse(draft.extraCosts)
      : null;
    if (extra && !extra.success)
      return clipperJson(
        { error: "Enter valid additional charges or leave unknown." },
        400,
      );
    const { error } = await auth.admin.rpc("save_clipper_observation", {
      p_user: auth.userId,
      p_key: key,
      p_entry: entry,
      p_at: at,
      p_extra: extra?.success ? extra.data : null,
    });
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
