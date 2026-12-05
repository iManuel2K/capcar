import { currentUser } from "@/lib/supabase/current-user";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  guardProductApi,
  isSameOriginRequest,
  productApiError,
  readJsonRequest,
} from "@/lib/api/guard";
import { clipperAccountActionSchema } from "@/features/retail/clipper-account-contract";
import {
  clipperJson,
  createClipperCredential,
  readCloudClips,
} from "@/features/retail/clipper-server";

export async function GET() {
  const user = await currentUser();
  if (!user)
    return clipperJson({ error: "Sign in to view account offers." }, 401);
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("offer_clipper_connections")
      .select("expires_at,garage_access,ai_access,research_access")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    return clipperJson({
      connected: Boolean(data && Date.parse(data.expires_at) > Date.now()),
      expiresAt: data?.expires_at ?? null,
      garageAccess: data?.garage_access === true,
      aiAccess: data?.ai_access === true,
      researchAccess: data?.research_access === true,
      offers: await readCloudClips(admin, user.id),
    });
  } catch {
    return clipperJson({ error: "Account offers unavailable." }, 503);
  }
}
export async function POST(request: Request) {
  if (!isSameOriginRequest(request))
    return clipperJson({ error: "Same-origin request required." }, 403);
  let action;
  try {
    action = await readJsonRequest(request, clipperAccountActionSchema, 1024);
  } catch (error) {
    return productApiError(error, "Invalid connection action.");
  }
  const guard = await guardProductApi("community-write", { limit: 20 });
  if (!guard.ok) return guard.response;
  if (!guard.userId) return clipperJson({ error: "Sign in first." }, 401);
  try {
    const admin = createAdminClient();
    const userId = guard.userId;
    if (action.action === "issue" || action.action === "pair") {
      const credential =
        action.action === "issue"
          ? createClipperCredential()
          : {
              token: null,
              hash: action.hash,
              expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
            };
      const { error } = await admin.from("offer_clipper_connections").upsert(
        {
          user_id: userId,
          token_hash: credential.hash,
          expires_at: credential.expiresAt,
          window_start: new Date().toISOString(),
          request_count: 0,
          garage_access: action.garageAccess === true,
          ai_access: action.aiAccess === true,
          research_access: action.researchAccess === true,
        },
        { onConflict: "user_id" },
      );
      if (error) throw error;
      return clipperJson({
        ...(credential.token ? { token: credential.token } : { paired: true }),
        expiresAt: credential.expiresAt,
      });
    }
    if (action.action === "revoke") {
      const { error } = await admin
        .from("offer_clipper_connections")
        .delete()
        .eq("user_id", userId);
      if (error) throw error;
      return clipperJson({ revoked: true });
    }
    if (action.action === "stopWatch") {
      const clip = (await readCloudClips(admin, userId)).find(
        (c) => c.offer_key === action.key,
      );
      if (!clip) return clipperJson({ error: "Offer not found." }, 404);
      const { error } = await admin.rpc("configure_clipper_watch", {
        p_user: userId,
        p_key: action.key,
        p_target: clip.entry.target,
        p_enabled: false,
      });
      if (error) throw error;
      return clipperJson({ stopped: true });
    }
    if (action.action === "clearBuild") {
      const { error } = await admin
        .from("offer_clipper_offers")
        .update({ build_target: null })
        .eq("user_id", userId)
        .eq("offer_key", action.key);
      if (error) throw error;
      return clipperJson({ cleared: true });
    }
    const { error } = await admin
      .from("offer_clipper_offers")
      .delete()
      .eq("user_id", userId)
      .eq("offer_key", action.key);
    if (error) throw error;
    return clipperJson({ removed: true });
  } catch {
    return clipperJson({ error: "Could not update your account." }, 503);
  }
}
