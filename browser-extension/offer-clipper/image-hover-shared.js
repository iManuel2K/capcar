// Shared by trusted extension pages, the worker and the opted-in content script.
// No network calls. Host checks are deliberately conservative; user-selected
// image URLs are fetched only in the local extension, never by CapCar servers.
/* eslint-disable @typescript-eslint/no-unused-vars -- classic script helpers */
// Wildcard access is optional and requested only from the all-sites toggle.
// Classic content scripts can be re-injected (per-site plus global).
// Function declarations are safe to evaluate again in the same world.
function hoverAllPattern() {
  return "https://*/*";
}
function hoverAllId() {
  return "capcar-image-hover-all-sites";
}
function hoverPublicImageUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname;
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.href.length > 4096 ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(
        host,
      ) ||
      /^\d+(?:\.\d+){3}$/.test(host) ||
      /(?:^|\.)(?:localhost|local|internal|lan|home|onion|home\.arpa)$/.test(
        host,
      )
    )
      return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}
function hoverOrigin(value) {
  const safe = hoverPublicImageUrl(value);
  return safe ? new URL(safe).origin + "/*" : null;
}
function hoverSitePattern(value) {
  const pattern = hoverOrigin(value);
  if (!pattern) return null;
  const host = new URL(pattern).hostname;
  // Do not overlay the CapCar garage or Google's own upload/results controls.
  if (
    host === "capcar.dev" ||
    host.endsWith(".capcar.dev") ||
    host === "google.com" ||
    host.endsWith(".google.com")
  )
    return null;
  return pattern;
}
function hoverScriptId(pattern) {
  return "capcar-image-hover-" + new URL(pattern).hostname.replaceAll(".", "_");
}
function hoverValidJpeg(value) {
  return (
    typeof value === "string" &&
    value.length > 24 &&
    value.length <= 180000 &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  );
}
function hoverEncodeImage(img) {
  const w = img.naturalWidth || img.videoWidth,
    h = img.naturalHeight || img.videoHeight;
  if (!w || !h || w * h > 40_000_000) throw Error("Image size unsupported.");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 960 / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Could not prepare image.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.85, 0.7, 0.5, 0.3, 0.12]) {
    const image = canvas.toDataURL("image/jpeg", quality);
    if (hoverValidJpeg(image)) return image;
  }
  throw Error("Image too detailed.");
}
