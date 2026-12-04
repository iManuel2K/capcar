import {
  authenticateClipper,
  clipperJson,
  readCloudClips,
} from "@/features/retail/clipper-server";
export async function GET(request: Request) {
  const auth = await authenticateClipper(request);
  if (!auth.ok) return auth.response;
  try {
    const since = Date.now() - 7 * 86400000;
    const alerts = (await readCloudClips(auth.admin, auth.userId))
      .filter(
        (c) => c.alert_at && Date.parse(c.alert_at) > since && c.alert_kind,
      )
      .sort((a, b) => Date.parse(b.alert_at!) - Date.parse(a.alert_at!))
      .slice(0, 20)
      .flatMap((c) => {
        const observed = c.entry.history.find(
          (point) => Date.parse(point.at) === Date.parse(c.alert_at!),
        );
        return observed
          ? [
              {
                key: c.offer_key,
                at: c.alert_at,
                kind: c.alert_kind,
                title: c.entry.title,
                price: observed.price,
                currency: c.entry.currency,
              },
            ]
          : [];
      });
    return clipperJson({ alerts });
  } catch {
    return clipperJson({ error: "Alerts unavailable." }, 503);
  }
}
