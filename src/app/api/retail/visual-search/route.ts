import { currentUser } from "@/lib/supabase/current-user";
import {
  isSameOriginRequest,
  readJsonRequest,
  productApiError,
} from "@/lib/api/guard";
import { guardPublicRetail } from "@/lib/api/public-retail-guard";
import {
  visualSearchRequestSchema,
  searchVisualOffers,
  visualSearchFailure,
} from "@/features/parts-lens/visual-search";
export const runtime = "nodejs";
export const maxDuration = 30;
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
  let input;
  try {
    input = await readJsonRequest(request, visualSearchRequestSchema, 182_000);
  } catch (error) {
    return productApiError(error, "Invalid visual search request.");
  }
  const blocked = await guardPublicRetail();
  if (blocked) return blocked;
  try {
    return json(await searchVisualOffers(input.image));
  } catch (error) {
    const failure = visualSearchFailure(error);
    return json({ code: failure.code }, failure.status);
  }
}
