import {
  authenticateClipper,
  clipperJson,
  clipperScopes,
} from "@/features/retail/clipper-server";
import {
  researchActionSchema,
  researchRowSchema,
} from "@/features/retail/clipper-research";
import { clipperGarage } from "@/features/retail/clipper-workspace";
import { currentUser } from "@/lib/supabase/current-user";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  guardProductApi,
  isSameOriginRequest,
  productApiError,
  readJsonRequest,
} from "@/lib/api/guard";

async function access(request: Request, write: boolean) {
  if (request.headers.has("Authorization")) return authenticateClipper(request);
  if (write) {
    if (!isSameOriginRequest(request))
      return {
        ok: false as const,
        response: clipperJson({ error: "Same-origin request required." }, 403),
      };
    const guard = await guardProductApi("community-write", { limit: 30 });
    if (!guard.ok) return guard;
    if (!guard.userId)
      return {
        ok: false as const,
        response: clipperJson({ error: "Sign in first." }, 401),
      };
    return {
      ok: true as const,
      admin: createAdminClient(),
      userId: guard.userId,
      hash: null,
    };
  }
  const user = await currentUser();
  if (!user)
    return {
      ok: false as const,
      response: clipperJson({ error: "Sign in first." }, 401),
    };
  return {
    ok: true as const,
    admin: createAdminClient(),
    userId: user.id,
    hash: null,
  };
}

export async function GET(request: Request) {
  try {
    const auth = await access(request, false);
    if (!auth.ok) return auth.response;
    const owner = request.headers.get("x-capcar-owner");
    if (owner && owner !== auth.userId)
      return clipperJson({ error: "Account changed. Reload the page." }, 409);
    const scopes = auth.hash
      ? await clipperScopes(auth.admin, auth.userId, auth.hash)
      : null;
    if (scopes && !scopes.researchAccess)
      return clipperJson(
        {
          error:
            "Allow private research access when reconnecting your CapCar account.",
        },
        403,
      );
    const garageAccess = !scopes || scopes.garageAccess;
    let query = auth.admin
      .from("offer_clipper_research")
      .select("id,kind,payload,created_at")
      .eq("user_id", auth.userId);
    if (!garageAccess) query = query.neq("kind", "inspiration");
    const { data, error } = await query
      .order("created_at", { ascending: false })
      .limit(170);
    if (error) throw error;
    return clipperJson({
      items: (data ?? []).map((row) => researchRowSchema.parse(row)),
    });
  } catch {
    return clipperJson({ error: "Research library is unavailable." }, 503);
  }
}
export async function POST(request: Request) {
  let action;
  try {
    action = await readJsonRequest(request, researchActionSchema, 64000);
  } catch (e) {
    return productApiError(e, "Invalid research data.");
  }
  try {
    const auth = await access(request, true);
    if (!auth.ok) return auth.response;
    const owner = request.headers.get("x-capcar-owner");
    if (owner && owner !== auth.userId)
      return clipperJson({ error: "Account changed. Reload the page." }, 409);
    const scopes = auth.hash
      ? await clipperScopes(auth.admin, auth.userId, auth.hash)
      : null;
    if (scopes && !scopes.researchAccess)
      return clipperJson(
        {
          error:
            "Allow private research access when reconnecting your CapCar account.",
        },
        403,
      );
    const garageAccess = !scopes || scopes.garageAccess;
    if (action.action === "save") {
      const plans = action.entries.filter((e) => e.kind === "inspiration");
      if (plans.length) {
        if (!garageAccess)
          return clipperJson({ error: "Garage permission required." }, 403);
        const garage = await clipperGarage(auth.admin, auth.userId);
        if (
          plans.some(
            (p) => !garage.vehicles.some((v) => v.id === p.payload.vehicleId),
          )
        )
          return clipperJson(
            { error: "Choose a synchronized vehicle in your garage." },
            400,
          );
      }
      const { error } = await auth.admin.from("offer_clipper_research").upsert(
        action.entries.map((e) => ({ ...e, user_id: auth.userId })),
        { onConflict: "user_id,id", ignoreDuplicates: true },
      );
      if (error?.code === "23514")
        return clipperJson(
          { error: "Collection full. Remove an older research item." },
          409,
        );
      if (error) throw error;
    } else {
      let query = auth.admin
        .from("offer_clipper_research")
        .delete()
        .eq("user_id", auth.userId);
      if (action.action === "remove") query = query.eq("id", action.id);
      else query = query.eq("kind", "history");
      if (!garageAccess) query = query.neq("kind", "inspiration");
      const { error } = await query;
      if (error) throw error;
    }
    return clipperJson({ saved: true });
  } catch {
    return clipperJson(
      { error: "Could not update your private research library." },
      503,
    );
  }
}
