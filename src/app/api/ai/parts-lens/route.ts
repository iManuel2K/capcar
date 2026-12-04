import { lensRequestSchema } from "@/features/parts-lens/contracts";
import { scanParts, validLensFrames } from "@/features/parts-lens/service";
import {
  getAiConnection,
  getAiConnectionSetup,
} from "@/features/connections/ai-connection";
import { DrivingReviewError } from "@/features/driving-review/review-service";
import { currentUser } from "@/lib/supabase/current-user";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  guardProductApi,
  isSameOriginRequest,
  readJsonRequest,
  productApiError,
} from "@/lib/api/guard";
export const runtime = "nodejs";
export const maxDuration = 60;
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return json({ code: "origin" }, 403);
  const user = await currentUser();
  if (!user) return json({ code: "account" }, 401);
  if (request.headers.get("x-capcar-owner") !== user.id)
    return json({ code: "account" }, 409);
  const guard = await guardProductApi("driving-review", {
    limit: 5,
    windowSeconds: 300,
  });
  if (!guard.ok) return guard.response;
  let input;
  try {
    input = await readJsonRequest(request, lensRequestSchema, 740_000);
    if (!validLensFrames(input.frames)) return json({ code: "invalid" }, 400);
  } catch (error) {
    return productApiError(error, "Invalid Parts Lens request.");
  }
  if (!getAiConnectionSetup().configured)
    return json({ code: "unavailable" }, 503);
  try {
    const connection = await getAiConnection(createAdminClient(), user.id);
    if (!connection) return json({ code: "connection" }, 409);
    return json({
      review: await scanParts(input, connection, request.signal),
      provider: connection.provider,
    });
  } catch (error) {
    return error instanceof DrivingReviewError
      ? json({ code: error.code }, error.status)
      : json({ code: "unavailable" }, 503);
  }
}
