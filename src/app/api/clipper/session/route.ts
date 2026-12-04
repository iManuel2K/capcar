import {
  authenticateClipper,
  clipperJson,
} from "@/features/retail/clipper-server";

export async function GET(request: Request) {
  const auth = await authenticateClipper(request);
  return auth.ok
    ? clipperJson({ connected: true, expiresAt: auth.expiresAt })
    : auth.response;
}

export async function DELETE(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  try {
    const { error } = await auth.admin
      .from("offer_clipper_connections")
      .delete()
      .eq("user_id", auth.userId)
      .eq("token_hash", auth.hash);
    if (error) throw error;
    return clipperJson({ revoked: true });
  } catch {
    return clipperJson({ error: "Could not revoke connection." }, 503);
  }
}
