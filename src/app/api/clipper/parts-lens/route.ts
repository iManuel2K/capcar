import {
  extensionLensSchema,
  lensRequestSchema,
} from "@/features/parts-lens/contracts";
import { scanParts, validLensFrames } from "@/features/parts-lens/service";
import {
  getAiConnection,
  getAiConnectionSetup,
} from "@/features/connections/ai-connection";
import {
  authenticateClipper,
  clipperJson,
  clipperScopes,
} from "@/features/retail/clipper-server";
import { clipperGarage } from "@/features/retail/clipper-workspace";
import { DrivingReviewError } from "@/features/driving-review/review-service";
import { readJsonRequest, productApiError } from "@/lib/api/guard";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  let payload;
  try {
    payload = await readJsonRequest(request, extensionLensSchema, 740_000);
    if (!validLensFrames(payload.frames))
      return clipperJson({ error: "Invalid images." }, 400);
  } catch (error) {
    return productApiError(error, "Invalid Parts Lens request.");
  }
  try {
    const scopes = await clipperScopes(auth.admin, auth.userId, auth.hash);
    if (!scopes.aiAccess)
      return clipperJson(
        { error: "Enable AI access with a new CapCar connection code." },
        403,
      );
    const { vehicleId, ...rest } = payload;
    let vehicle;
    if (vehicleId) {
      if (!scopes.garageAccess)
        return clipperJson({ error: "Garage access not granted." }, 403);
      const selected = (
        await clipperGarage(auth.admin, auth.userId)
      ).vehicles.find((v) => v.id === vehicleId);
      if (!selected) return clipperJson({ error: "Vehicle not found." }, 404);
      const { id: _, ...identity } = selected;
      void _;
      vehicle = identity;
    }
    if (!getAiConnectionSetup().configured)
      return clipperJson({ error: "AI connections unavailable." }, 503);
    const connection = await getAiConnection(auth.admin, auth.userId);
    if (!connection)
      return clipperJson(
        { error: "Connect an AI provider in CapCar Account → Connections." },
        409,
      );
    const { data, error } = await auth.admin.rpc("consume_clipper_ai", {
      p_user: auth.userId,
      p_hash: auth.hash,
    });
    if (error || !data)
      return clipperJson(
        { error: "AI allowance reached (one per minute, ten per day)." },
        429,
      );
    const input = lensRequestSchema.parse({ ...rest, vehicle });
    return clipperJson({
      review: await scanParts(input, connection, request.signal),
      provider: connection.provider,
    });
  } catch (error) {
    return clipperJson(
      {
        error:
          error instanceof DrivingReviewError && error.code === "quota"
            ? "AI provider credit or rate limit reached."
            : "Parts Lens could not complete the scan. No result substituted.",
      },
      error instanceof DrivingReviewError ? error.status : 503,
    );
  }
}
