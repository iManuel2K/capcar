import { z } from "zod";
import {
  authenticateClipper,
  clipperJson,
  readCloudClips,
} from "@/features/retail/clipper-server";
import { clipperKeySchema } from "@/features/retail/clipper-account-contract";
import { clipperCanWatch } from "@/features/retail/clipper-workspace";
import { readJsonRequest, productApiError } from "@/lib/api/guard";
const schema = z
  .object({
    key: clipperKeySchema,
    enabled: z.boolean(),
    target: z.number().finite().positive().max(1e6).nullable(),
  })
  .strict();
export async function POST(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  let input;
  try {
    input = await readJsonRequest(request, schema, 1024);
  } catch (e) {
    return productApiError(e, "Invalid target or watch.");
  }
  try {
    const clip = (await readCloudClips(auth.admin, auth.userId)).find(
      (x) => x.offer_key === input.key,
    );
    if (!clip) return clipperJson({ error: "Offer not found." }, 404);
    if (input.enabled && !clipperCanWatch(clip.entry))
      return clipperJson(
        {
          error:
            "Automatic checks require an exact authorized retailer offer. You can still set a manual target.",
        },
        400,
      );
    const { data, error } = await auth.admin.rpc("configure_clipper_watch", {
      p_user: auth.userId,
      p_key: input.key,
      p_target: input.target,
      p_enabled: input.enabled,
    });
    if (error?.code === "23514")
      return clipperJson(
        { error: "Maximum 10 automatic listing watches per account." },
        409,
      );
    if (error || !data) throw error;
    return clipperJson({ configured: true, enabled: input.enabled });
  } catch {
    return clipperJson({ error: "Watch could not be saved." }, 503);
  }
}
