/* eslint-disable @typescript-eslint/no-unused-vars -- shared classic scripts */
async function capcarResearch(method = "GET", body, expectedToken) {
  const { capcarClipperToken } =
    await chrome.storage.local.get("capcarClipperToken");
  if (
    !capcarClipperToken ||
    (expectedToken && expectedToken !== capcarClipperToken)
  )
    throw Error("Connect to the intended CapCar account first.");
  const response = await fetch("https://capcar.dev/api/clipper/research", {
    method,
    headers: {
      Authorization: "Bearer " + capcarClipperToken,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  const latest = await chrome.storage.local.get("capcarClipperToken");
  if (latest.capcarClipperToken !== capcarClipperToken)
    throw Error("Account changed. Retry in the intended account.");
  if (!response.ok)
    throw Error(result.error || "Research sync is unavailable.");
  return result;
}
async function capcarAccountFingerprint(token) {
  if (!token) return "";
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
async function capcarRememberCloud(action, query) {
  const data = await chrome.storage.local.get([
    "capcarClipperToken",
    "capcarCloudHistoryAccount",
    "capcarHistoryEnabled",
  ]);
  if (
    !data.capcarHistoryEnabled ||
    !data.capcarCloudHistoryAccount ||
    !data.capcarClipperToken
  )
    return;
  if (
    data.capcarCloudHistoryAccount !==
    (await capcarAccountFingerprint(data.capcarClipperToken))
  )
    return;
  await capcarResearch(
    "POST",
    {
      action: "save",
      entries: [
        {
          id: crypto.randomUUID(),
          kind: "history",
          payload: {
            action: String(action).slice(0, 60),
            query: String(query || "").slice(0, 100),
          },
        },
      ],
    },
    data.capcarClipperToken,
  );
}
