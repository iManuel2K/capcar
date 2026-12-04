import {
  authenticateClipper,
  clipperJson,
  clipperScopes,
  readCloudClips,
} from "@/features/retail/clipper-server";
import { clipperGarage } from "@/features/retail/clipper-workspace";
export async function GET(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  try {
    const scopes = await clipperScopes(auth.admin, auth.userId, auth.hash);
    const offers = await readCloudClips(auth.admin, auth.userId);
    return clipperJson({
      scopes,
      offers: scopes.garageAccess
        ? offers
        : offers.map((clip) => ({ ...clip, build_target: null })),
      garage: scopes.garageAccess
        ? await clipperGarage(auth.admin, auth.userId)
        : null,
    });
  } catch {
    return clipperJson({ error: "Workspace unavailable." }, 503);
  }
}
