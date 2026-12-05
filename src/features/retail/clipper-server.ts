import { createHash, randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  clipperTokenPattern,
  cloudClipsSchema,
} from "./clipper-account-contract";

export function clipperHash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export function createClipperCredential() {
  const token = "cc_" + randomBytes(32).toString("base64url");
  return {
    token,
    hash: clipperHash(token),
    expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
  };
}
export function clipperJson(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
export async function authenticateClipper(request: Request) {
  const header = request.headers.get("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  if (!clipperTokenPattern.test(token))
    return {
      ok: false as const,
      response: clipperJson(
        { error: "Connect your CapCar account first." },
        401,
      ),
    };
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("authenticate_offer_clipper", {
      p_token_hash: clipperHash(token),
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.user_id)
      return {
        ok: false as const,
        response: clipperJson(
          { error: "Connection expired or revoked. Connect again." },
          401,
        ),
      };
    if (row.allowed !== true)
      return {
        ok: false as const,
        response: clipperJson(
          { error: "Too many requests. Try again in a minute." },
          429,
        ),
      };
    return {
      ok: true as const,
      admin,
      userId: String(row.user_id),
      expiresAt: String(row.expires_at),
      hash: clipperHash(token),
    };
  } catch {
    return {
      ok: false as const,
      response: clipperJson({ error: "Account connection unavailable." }, 503),
    };
  }
}
export async function readCloudClips(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
) {
  const { data, error } = await admin
    .from("offer_clipper_offers")
    .select(
      "offer_key,entry,saved_at,watch_enabled,next_check_at,watch_status,last_watch_at,alert_at,alert_kind,extra_costs,build_target",
    )
    .eq("user_id", userId)
    .order("saved_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return cloudClipsSchema.parse(data ?? []);
}

export const noClipperScopes = {
  garageAccess: false,
  aiAccess: false,
  researchAccess: false,
};
export async function clipperScopes(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  hash: string,
) {
  const { data, error } = await admin
    .from("offer_clipper_connections")
    .select("garage_access,ai_access,research_access")
    .eq("user_id", userId)
    .eq("token_hash", hash)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  return {
    garageAccess: data?.garage_access === true,
    aiAccess: data?.ai_access === true,
    researchAccess: data?.research_access === true,
  };
}
