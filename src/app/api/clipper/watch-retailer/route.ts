import { z } from "zod";
import {
  authenticateClipper,
  clipperHash,
  clipperJson,
  readCloudClips,
} from "@/features/retail/clipper-server";
import {
  clipperWatchSecret,
  readClipperWatch,
} from "@/features/retail/clipper-watch-ticket";
import { productApiError, readJsonRequest } from "@/lib/api/guard";

export async function POST(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  let input;
  try {
    input = await readJsonRequest(
      request,
      z
        .object({
          ticket: z.string().max(9600),
          targetPrice: z.number().finite().positive().max(1e6).optional(),
        })
        .strict(),
      10000,
    );
  } catch (error) {
    return productApiError(
      error,
      "Select a current authorized retailer result.",
    );
  }
  const secret = clipperWatchSecret();
  if (!secret)
    return clipperJson({ error: "Retailer watches are not configured." }, 503);
  const entry = readClipperWatch(input.ticket, auth.userId, secret);
  if (!entry)
    return clipperJson(
      {
        error:
          "This offer selection expired. Search again to start its price watch.",
      },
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
  try {
    const old = (await readCloudClips(auth.admin, auth.userId)).find(
      (clip) => clip.offer_key === key,
    );
    if (old?.watch_enabled && input.targetPrice === undefined)
      return clipperJson({ key, enabled: true });
    const saved = await auth.admin.rpc("save_clipper_observation", {
      p_user: auth.userId,
      p_key: key,
      p_entry: entry,
      p_at: entry.checkedAt,
      p_extra: old?.extra_costs ?? null,
    });
    if (saved.error?.code === "23514")
      return clipperJson(
        { error: "Your account has 100 saved offers. Remove one first." },
        409,
      );
    if (saved.error) throw saved.error;
    const configured = await auth.admin.rpc("configure_clipper_watch", {
      p_user: auth.userId,
      p_key: key,
      p_target: input.targetPrice ?? old?.entry.target ?? null,
      p_enabled: true,
    });
    if (configured.error?.code === "23514")
      return clipperJson(
        {
          error: "Offer saved, but the limit of 10 active watches was reached.",
        },
        409,
      );
    if (configured.error || !configured.data) throw configured.error;
    return clipperJson({ key, enabled: true });
  } catch {
    return clipperJson({ error: "Could not enable this price watch." }, 503);
  }
}
