/* global hoverSitePattern, hoverEncodeImage, hoverPublicImageUrl */
// Injected only on explicitly enabled, top-level public HTTPS sites.
// No whole-page scans, background fetches, screenshot or clipboard reads.
(() => {
  if (
    window.top !== window ||
    chrome.extension?.inIncognitoContext === true ||
    !hoverSitePattern(location.href) ||
    globalThis.__capcarImageHoverV1
  )
    return;
  const controller = new AbortController();
  const host = document.createElement("div");
  host.setAttribute("data-capcar-image-hover", "");
  // One overlay, detached from listing layout; isolated styles inside shadow.
  const styles = {
    position: "fixed",
    "z-index": "2147483646",
    display: "none",
    "pointer-events": "none",
    margin: "0",
    padding: "0",
    border: "0",
    width: "144px",
    height: "44px",
  };
  for (const [key, value] of Object.entries(styles))
    host.style.setProperty(key, value, "important");
  const shadow = host.attachShadow({ mode: "closed" });
  const css = `
    :host{all:initial}
    button{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:7px;width:100%;min-height:44px;padding:0 10px;border-radius:8px;background:#251a12;color:#ffe2bc;border:1px solid #d9a36f;box-shadow:0 2px 10px #0005;font:600 13px/1.2 system-ui,sans-serif;white-space:nowrap;pointer-events:auto;cursor:pointer}
    button:hover{background:#39281b;color:#fff5e7}
    button:focus-visible{outline:3px solid #ffe0ba;outline-offset:2px}
    button:disabled{opacity:.9;cursor:wait}
    svg{width:18px;height:18px;flex:none;display:block}
  `;
  // A constructable sheet avoids interference from strict host-page style CSP.
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement("style");
    style.textContent = css;
    shadow.append(style);
  }
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", "Open this image in CapCar Parts Lens");
  button.title = "Find this part · Google Lens, eBay or AI";
  const ns = "http://www.w3.org/2000/svg",
    icon = document.createElementNS(ns, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "currentColor");
  icon.setAttribute("stroke-width", "1.8");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute(
    "d",
    "M4 9V5a1 1 0 0 1 1-1h4m6 0h4a1 1 0 0 1 1 1v4m0 6v4a1 1 0 0 1-1 1h-4m-6 0H5a1 1 0 0 1-1-1v-4",
  );
  icon.append(path);
  const circle = document.createElementNS(ns, "circle");
  circle.setAttribute("cx", "12");
  circle.setAttribute("cy", "12");
  circle.setAttribute("r", "3.5");
  icon.append(circle);
  const label = document.createElement("span");
  label.textContent = "CapCar Lens";
  button.append(icon, label);
  shadow.append(button);
  (document.body || document.documentElement).append(host);
  let selected = null,
    selectedSrc = "",
    busy = false;
  function hide() {
    if (busy) return;
    selected = null;
    selectedSrc = "";
    host.style.setProperty("display", "none", "important");
  }
  function show(img) {
    if (
      busy ||
      !(img instanceof HTMLImageElement) ||
      !img.isConnected ||
      !img.complete ||
      img.naturalWidth < 160 ||
      img.naturalHeight < 120
    ) {
      hide();
      return;
    }
    const r = img.getBoundingClientRect(),
      left = Math.max(0, r.left),
      top = Math.max(0, r.top),
      right = Math.min(innerWidth, r.right),
      bottom = Math.min(innerHeight, r.bottom);
    if (right - left < 160 || bottom - top < 120) {
      hide();
      return;
    }
    // Prefer the bottom-right corner, but use a different corner when
    // Buffer or another site/extension action occupies that corner.
    // Check the badge area, not merely its anchor: don't cover controls.
    const points = [
      [right - 152, bottom - 52],
      [left + 8, bottom - 52],
      [right - 152, top + 8],
      [left + 8, top + 8],
    ];
    const available = points.find(([x, y]) =>
      [
        [8, 8],
        [136, 8],
        [72, 22],
        [8, 36],
        [136, 36],
      ].every(([dx, dy]) => {
        const hit = document.elementFromPoint(x + dx, y + dy);
        return hit === img || hit === host || img.contains(hit);
      }),
    );
    if (!available) {
      hide();
      return;
    }
    selected = img;
    selectedSrc = img.currentSrc || img.src;
    host.style.setProperty("left", available[0] + "px", "important");
    host.style.setProperty("top", available[1] + "px", "important");
    host.style.setProperty("display", "block", "important");
    label.textContent = "CapCar Lens";
  }
  function hovered(event) {
    if (busy || !event.isTrusted) return;
    const path = event.composedPath();
    if (path.includes(host)) return;
    const img = path.find((node) => node instanceof HTMLImageElement);
    if (
      img === selected &&
      img?.isConnected &&
      (img.currentSrc || img.src) === selectedSrc
    )
      return;
    if (img) show(img);
    else hide();
  }
  function focused(event) {
    if (event.composedPath().includes(host)) return;
    const target = event.target;
    if (target instanceof HTMLImageElement) show(target);
    else if (target instanceof Element && target.matches("a,button")) {
      const images = target.querySelectorAll("img");
      if (images.length === 1) show(images[0]);
      else hide();
    } else hide();
  }
  function stop() {
    controller.abort();
    chrome.runtime.onMessage.removeListener(disable);
    host.remove();
    delete globalThis.__capcarImageHoverV1;
  }
  function disable(message) {
    if (message?.type === "image-hover-disable") stop();
  }
  globalThis.__capcarImageHoverV1 = { stop };
  chrome.runtime.onMessage.addListener(disable);
  document.addEventListener("pointermove", hovered, {
    capture: true,
    passive: true,
    signal: controller.signal,
  });
  document.addEventListener("pointerover", hovered, {
    capture: true,
    passive: true,
    signal: controller.signal,
  });
  document.addEventListener(
    "pointerout",
    (event) => {
      if (!event.relatedTarget) hide();
    },
    { capture: true, passive: true, signal: controller.signal },
  );
  document.addEventListener("focusin", focused, {
    capture: true,
    signal: controller.signal,
  });
  document.addEventListener("scroll", hide, {
    capture: true,
    passive: true,
    signal: controller.signal,
  });
  window.addEventListener("resize", hide, {
    passive: true,
    signal: controller.signal,
  });
  window.addEventListener("blur", hide, { signal: controller.signal });
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") hide();
    },
    { signal: controller.signal },
  );
  button.addEventListener(
    "click",
    async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (
        !event.isTrusted ||
        busy ||
        !selected?.isConnected ||
        !selected.complete
      )
        return;
      const img = selected;
      if ((img.currentSrc || img.src) !== selectedSrc) {
        show(img);
        return;
      }
      busy = true;
      button.disabled = true;
      label.textContent = "Opening…";
      try {
        let payload;
        try {
          payload = { image: hoverEncodeImage(img) };
        } catch {
          // Canvas may be tainted by cross-origin image pixels. Stage only the
          // already selected source; the private Lens page requests its exact
          // optional host if necessary and fetches without credentials.
          const url = hoverPublicImageUrl(img.currentSrc || img.src);
          if (!url) throw Error("Image unavailable");
          payload = { url };
        }
        const outcome = await chrome.runtime.sendMessage({
          type: "image-hover-stage",
          ...payload,
        });
        if (outcome?.status === "disabled") {
          stop();
          return;
        }
        if (outcome?.status !== "opened") throw Error("Handoff unavailable");
        label.textContent = "Opened";
      } catch {
        label.textContent = "Capture instead";
        button.title =
          "Image could not be loaded. Use the CapCar toolbar to capture or paste it.";
      } finally {
        busy = false;
        button.disabled = false;
      }
    },
    { signal: controller.signal },
  );
})();
