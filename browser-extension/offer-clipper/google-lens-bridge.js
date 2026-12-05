// Only on CapCar Marketplace. Read one local preview on a real button click;
// no clipboard, account, form fields, page scraping, or background uploads.
(() => {
  if (location.origin !== "https://capcar.dev" || window.top !== window) return;

  const marker = "data-capcar-google-lens-bridge";
  document.documentElement.setAttribute(marker, "1");
  const pending = new WeakSet();

  async function handoff(event) {
    if (
      !["/marketplace", "/marketplace/"].includes(location.pathname) ||
      !event.isTrusted ||
      !(event.target instanceof Element)
    )
      return;
    const button = event.target.closest("button[data-capcar-google-lens]");
    if (!button || button.matches(":disabled") || pending.has(button)) return;
    const id = button.getAttribute("data-capcar-google-lens");
    const panel = button.closest("[data-capcar-lens-panel]");
    const image = panel
      ?.querySelector("img[data-capcar-lens-preview]")
      ?.getAttribute("src");
    const notify = (status) =>
      window.postMessage(
        { type: "capcar-google-lens-status", id, status },
        location.origin,
      );
    if (
      !id ||
      !image ||
      image.length > 180000 ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
    ) {
      notify("unavailable");
      return;
    }
    pending.add(button);
    try {
      const result = await chrome.runtime.sendMessage({
        type: "google-lens-stage-from-site",
        image,
      });
      notify(result?.status === "opened" ? "opened" : "unavailable");
    } catch {
      notify("unavailable");
      // Extension was likely reloaded. CapCar can now show the update fallback.
      document.documentElement.removeAttribute(marker);
    } finally {
      pending.delete(button);
    }
  }
  document.addEventListener("click", (event) => void handoff(event), true);
})();
