(() => {
  const $ = (id) => document.getElementById(id);
  const origin = "https://www.google.com/*";
  let image = "",
    running = false,
    googleTab;
  const status = (text) => {
    $("google-status").textContent = text;
  };
  async function upload() {
    if (!image || running) return;
    running = true;
    $("google-allow").hidden = true;
    $("google-retry").hidden = true;
    $("google-focus").hidden = false;
    $("google-focus-note").textContent = "";
    status(
      "Waiting for Google Images (up to 60 seconds). If Google asks about cookies, finish that choice in its tab.",
    );
    try {
      const result = await chrome.runtime.sendMessage({
        type: "google-lens-upload",
        image,
      });
      googleTab = result?.tabId;
      if (result?.status === "submitted") {
        status(
          "Google Lens results page opened. Switch to Google to check the visual matches.",
        );
      } else if (result?.status === "inserted") {
        status(
          "Image inserted, but Google has not confirmed a results page. Finish the search in its tab if needed, or copy/download your image below.",
        );
        $("google-fallback").open = true;
      } else if (result?.status === "already-selected") {
        status(
          "Google already has an image selected. Finish the search there or use the manual copy/download option. CapCar did not replace it.",
        );
        $("google-fallback").open = true;
      } else if (result?.status === "permission") {
        status("Google-site permission is needed for automatic insertion.");
        $("google-allow").hidden = false;
      } else {
        status(
          result?.status === "timeout"
            ? "Google did not become ready within 60 seconds. Complete any cookie choice in Google, return here, and press Try again."
            : "Automatic search was not confirmed. Check the Google tab. If it is still waiting for consent, finish that choice and retry; otherwise use copy/download below.",
        );
        $("google-retry").hidden = false;
        $("google-fallback").open = true;
      }
      $("google-focus").hidden = !Number.isInteger(googleTab);
    } catch {
      status(
        "Automatic insertion could not complete. Check the Google tab or use the manual fallback.",
      );
      $("google-retry").hidden = false;
      $("google-fallback").open = true;
    } finally {
      running = false;
    }
  }
  $("google-allow").addEventListener("click", async () => {
    if (running) return;
    try {
      const allowed = await chrome.permissions.request({ origins: [origin] });
      if (allowed) void upload();
      else {
        status("Google access was not granted. Use the manual fallback.");
        $("google-fallback").open = true;
      }
    } catch {
      status("Browser permission unavailable. Use the manual fallback.");
      $("google-fallback").open = true;
    }
  });
  $("google-retry").addEventListener("click", () => void upload());
  $("google-focus").addEventListener("click", async () => {
    try {
      const result = await chrome.runtime.sendMessage({
        type: "google-lens-focus",
      });
      $("google-focus-note").textContent =
        result?.status === "focused"
          ? ""
          : "The Google tab is not available. Open Google Images manually below.";
    } catch {
      $("google-focus-note").textContent =
        "Could not return to Google. Open Google Images manually below.";
    }
  });
  $("google-copy").addEventListener("click", async () => {
    if (!image) return;
    try {
      // Clipboard writes support PNG reliably in Chromium. Start the request
      // from the user's click and pass the conversion as a Promise.
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined")
        throw Error("Clipboard unavailable");
      const png = new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(Error("Canvas unavailable"));
            return;
          }
          ctx.drawImage(img, 0, 0);
          canvas.toBlob(
            (blob) =>
              blob ? resolve(blob) : reject(Error("Cannot encode image")),
            "image/png",
          );
        };
        img.onerror = reject;
        img.src = image;
      });
      void png.catch(() => {});
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": png }),
      ]);
      $("google-copy-status").textContent =
        "Image copied. Use Google's image upload or paste if supported.";
    } catch {
      $("google-copy-status").textContent =
        "Clipboard write blocked. Download the image instead.";
    }
  });
  void (async () => {
    try {
      const result = await chrome.runtime.sendMessage({
        type: "google-lens-take",
        nonce: location.hash.slice(1),
      });
      if (result?.status !== "ready") {
        status(
          "This handoff expired. Return to Parts Lens and select an image again.",
        );
        return;
      }
      image = result.image;
      $("google-preview").src = image;
      $("google-preview").hidden = false;
      $("google-download").href = image;
      $("google-fallback").hidden = false;
      if (await chrome.permissions.contains({ origins: [origin] }))
        void upload();
      else {
        status(
          "First use: allow CapCar to fill Google's image upload control.",
        );
        $("google-allow").hidden = false;
      }
    } catch {
      status("The screenshot is no longer available. Open Parts Lens again.");
    }
  })();
})();
