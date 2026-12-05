import {
  authenticateClipper,
  clipperJson,
} from "@/features/retail/clipper-server";
import {
  catalogQuerySchema,
  lookupPartCatalog,
} from "@/features/fitment/part-catalog";
import {
  guardProductApi,
  isSameOriginRequest,
  productApiError,
  readJsonRequest,
} from "@/lib/api/guard";
import { guardPublicRetail } from "@/lib/api/public-retail-guard";

export async function POST(request: Request) {
  if (request.headers.has("Authorization")) {
    const auth = await authenticateClipper(request);
    if (!auth.ok) return auth.response;
  } else {
    if (!isSameOriginRequest(request))
      return clipperJson({ error: "Same-origin request required." }, 403);
    const guard = await guardProductApi("community-write", { limit: 20 });
    if (!guard.ok) return guard.response;
    if (!guard.userId) return clipperJson({ error: "Sign in first." }, 401);
    const owner = request.headers.get("x-capcar-owner");
    if (owner && owner !== guard.userId)
      return clipperJson({ error: "Account changed. Reload the page." }, 409);
  }
  let query;
  try {
    query = await readJsonRequest(request, catalogQuerySchema, 1024);
  } catch (e) {
    return productApiError(
      e,
      "Enter a legible manufacturer part number, not a VIN.",
    );
  }
  const limited = await guardPublicRetail();
  if (limited)
    return clipperJson(
      { error: "Shared lookup limit reached. Try later." },
      429,
    );
  return clipperJson(await lookupPartCatalog(query));
}
