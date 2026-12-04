import { z } from "zod";
import {
  authenticateClipper,
  clipperJson,
  clipperScopes,
} from "@/features/retail/clipper-server";
import {
  buildTargetSchema,
  clipperKeySchema,
} from "@/features/retail/clipper-account-contract";
import { clipperGarage } from "@/features/retail/clipper-workspace";
import { readJsonRequest, productApiError } from "@/lib/api/guard";
const schema = z
  .object({ key: clipperKeySchema, target: buildTargetSchema })
  .strict();
export async function POST(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  let input;
  try {
    input = await readJsonRequest(request, schema, 1024);
  } catch (e) {
    return productApiError(e, "Invalid build destination.");
  }
  try {
    if (!(await clipperScopes(auth.admin, auth.userId, auth.hash)).garageAccess)
      return clipperJson(
        { error: "Grant garage access with a new connection code." },
        403,
      );
    const garage = await clipperGarage(auth.admin, auth.userId);
    const t = input.target;
    if (
      !garage.builds.some(
        (b) =>
          b.id === t.buildId &&
          b.vehicleId === t.vehicleId &&
          b.items.some((i) => i.id === t.itemId),
      )
    )
      return clipperJson(
        { error: "Choose an existing planned build item." },
        400,
      );
    const { data, error } = await auth.admin
      .from("offer_clipper_offers")
      .update({ build_target: t })
      .eq("user_id", auth.userId)
      .eq("offer_key", input.key)
      .select("offer_key")
      .maybeSingle();
    if (error) throw error;
    if (!data) return clipperJson({ error: "Offer not found." }, 404);
    return clipperJson({ queued: true });
  } catch {
    return clipperJson({ error: "Could not queue build quote." }, 503);
  }
}
