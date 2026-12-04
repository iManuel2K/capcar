import {
  authenticateClipper,
  clipperJson,
} from "@/features/retail/clipper-server";
import { readJsonRequest, productApiError } from "@/lib/api/guard";
import { guardPublicRetail } from "@/lib/api/public-retail-guard";
import {
  visualSearchRequestSchema,
  searchVisualOffers,
  visualSearchFailure,
} from "@/features/parts-lens/visual-search";
export const runtime = "nodejs";
export const maxDuration = 30;
export async function POST(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  let input;
  try {
    input = await readJsonRequest(request, visualSearchRequestSchema, 182_000);
  } catch (error) {
    return productApiError(error, "Invalid visual search request.");
  }
  const blocked = await guardPublicRetail();
  if (blocked) return blocked;
  try {
    return clipperJson(await searchVisualOffers(input.image));
  } catch (error) {
    const failure = visualSearchFailure(error);
    return clipperJson(
      {
        error:
          failure.code === "quota"
            ? "eBay search limit reached. Try again later."
            : "eBay visual search is unavailable. Use Google Lens or the keyword search instead.",
      },
      failure.status,
    );
  }
}
