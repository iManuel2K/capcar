// The one-time browser token remains in trusted extension storage.
if (
  location.origin === "https://capcar.dev" &&
  location.pathname.replace(/\/$/, "") === "/marketplace/clipper-connect"
) {
  window.addEventListener("message", async (event) => {
    if (
      event.source !== window ||
      event.origin !== location.origin ||
      event.data?.channel !== "capcar-clipper-pair" ||
      !["prepare", "complete"].includes(event.data.action)
    )
      return;
    const { action, nonce } = event.data;
    const expected = new URLSearchParams(location.hash.slice(1)).get("pair");
    if (
      typeof nonce !== "string" ||
      nonce !== expected ||
      !/^[a-f0-9-]{36}$/i.test(nonce)
    )
      return;
    try {
      const result = await chrome.runtime.sendMessage({
        type: "capcar-pair-" + action,
        nonce,
      });
      window.postMessage(
        {
          channel: "capcar-clipper-pair-reply",
          action,
          nonce,
          ok: result?.ok === true,
          hash: result?.hash,
        },
        location.origin,
      );
    } catch {
      /* website timeout shows manual fallback */
    }
  });
}
