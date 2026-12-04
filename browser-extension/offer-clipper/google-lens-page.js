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
    status("Opening Google Lens and inserting your selected image…");
    try {
      const result = await chrome.runtime.sendMessage({
        type: "google-lens-upload",
        image,
      });
      googleTab = result?.tabId;
      if (result?.status === "inserted") {
        status(
          "Image inserted in Google's upload control. Check the Google tab for results.",
        );
        // Keep local preview available if Google's UI does not complete the search.
      } else if (result?.status === "permission") {
        status("Google-site permission is needed for automatic insertion.");
        $("google-allow").hidden = false;
      } else {
        status(
          "Google did not confirm image insertion. If a cookie choice is showing, complete it there. You can also copy or download the image below.",
        );
        $("google-retry").hidden = false;
        $("google-fallback").open = true;
      }
      $("google-focus").hidden = !Number.isInteger(googleTab);
    } catch {
      status(
        "Automatic insertion could not complete. Use the manual fallback.",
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
      await chrome.runtime.sendMessage({ type: "google-lens-focus" });
    } catch {}
  });
  $("google-copy").addEventListener("click", async () => {
    if (!image) return;
    try {
      // Clipboard writes support PNG reliably in Chromium. Start the request
      // from the user's click and pass the conversion as a Promise.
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
