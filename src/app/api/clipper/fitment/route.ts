import { z } from "zod";
import {
  authenticateClipper,
  clipperJson,
  clipperScopes,
} from "@/features/retail/clipper-server";
import { clipperGarage } from "@/features/retail/clipper-workspace";
import { resolveConnectedFitment } from "@/features/fitment/fitment-provider";
import { readJsonRequest, productApiError } from "@/lib/api/guard";
const schema = z
  .object({
    vehicleId: z.string().min(1).max(120),
    partNumber: z.string().trim().min(2).max(80),
  })
  .strict();
export async function POST(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  let input;
  try {
    input = await readJsonRequest(request, schema, 1024);
  } catch (e) {
    return productApiError(e, "Enter an exact part number.");
  }
  try {
    if (!(await clipperScopes(auth.admin, auth.userId, auth.hash)).garageAccess)
      return clipperJson(
        { error: "Grant garage access with a new connection code." },
        403,
      );
    const vehicle = (
      await clipperGarage(auth.admin, auth.userId)
    ).vehicles.find((v) => v.id === input.vehicleId);
    if (!vehicle) return clipperJson({ error: "Vehicle not found." }, 404);
    if (
      [
        vehicle.platform,
        vehicle.engineCode,
        vehicle.bodyStyle,
        vehicle.transmission,
      ].some((v) => /unknown|unconfirmed/i.test(v))
    )
      return clipperJson({
        status: "unverified",
        reason: "Vehicle identity is incomplete.",
        records: [],
      });
    try {
      const { id: _, ...identity } = vehicle;
      void _;
      const result = await resolveConnectedFitment({
        vehicle: identity,
        partNumber: input.partNumber,
      });
      const verdicts = [...new Set(result.records.map((r) => r.verdict))];
      return clipperJson({
        status:
          verdicts.length === 1
            ? verdicts[0]
            : verdicts.length > 1
              ? "conflict"
              : "unverified",
        provider: result.provider,
        records: result.records,
        warnings: result.warnings,
      });
    } catch {
      return clipperJson({
        status: "unverified",
        reason:
          "No authorized exact fitment evidence is available. Verify the part with the manufacturer or seller.",
        records: [],
      });
    }
  } catch {
    return clipperJson({ error: "Fitment lookup unavailable." }, 503);
  }
}
