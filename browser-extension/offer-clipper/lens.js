/* global $, api, token, workspace, vehicle, textNode, amountPreview, compare */
(() => {
  const frames = [];
  const video = $("lens-video");
  let videoUrl = "",
    cropSource = null,
    scanning = false,
    preparing = false,
    generation = 0;
  const status = $("lens-status");
  const consent = $("lens-consent");
  const controls = [
    "lens-file",
    "lens-capture-tab",
    "lens-crop-add",
    "lens-clear",
    "lens-target",
    "lens-consent",
  ];
  const tell = (message) => {
    status.textContent = message;
  };
  function update() {
    $("lens-count").textContent = frames.length + " / 4 images";
    controls.forEach((id) => {
      $(id).disabled = scanning || preparing;
    });
    $("lens-frame").disabled =
      scanning ||
      preparing ||
      frames.length >= 4 ||
      video.readyState < 2 ||
      video.seeking;
    $("lens-crop-add").disabled =
      scanning || preparing || frames.length >= 4 || !cropSource;
    $("lens-scan").disabled =
      scanning || preparing || !consent.checked || frames.length === 0;
    $("lens-frames").replaceChildren();
    frames.forEach((frame, i) => {
      const item = document.createElement("figure");
      const img = document.createElement("img");
      img.src = frame.image;
      img.alt = "Selected image " + (i + 1);
      item.append(img);
      textNode(
        item,
        "Image " +
          (i + 1) +
          (frame.time === undefined ? "" : " · " + frame.time.toFixed(1) + "s"),
      );
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove image " + (i + 1));
      remove.disabled = scanning || preparing;
      remove.addEventListener("click", () => {
        frames.splice(i, 1);
        invalidate();
        update();
      });
      item.append(remove);
      $("lens-frames").append(item);
    });
  }
  function invalidate() {
    consent.checked = false;
    $("lens-results").replaceChildren();
  }
  function clearMedia() {
    frames.length = 0;
    cropSource = null;
    $("lens-crop").hidden = true;
    $("lens-crop-preview").removeAttribute("src");
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoUrl = "";
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.hidden = true;
    invalidate();
    update();
  }
  function encode(source, x, y, w, h) {
    if (!w || !h) throw Error("Media is not ready.");
    const canvas = document.createElement("canvas"),
      scale = Math.min(1, 960 / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Image processing unavailable.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, x, y, w, h, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.5, 0.3, 0.12]) {
      const url = canvas.toDataURL("image/jpeg", quality);
      if (url.length <= 180000 && url.startsWith("data:image/jpeg;base64,"))
        return url;
    }
    throw Error("Image too detailed. Try a smaller crop.");
  }
  async function decode(url) {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  }
  function cropImage() {
    if (!cropSource) return;
    const cw = cropSource.naturalWidth,
      ch = cropSource.naturalHeight;
    const bounded = (id, min, max) =>
      Math.min(max, Math.max(min, Number($(id).value) || min));
    const x = bounded("lens-crop-x", 0, 99),
      y = bounded("lens-crop-y", 0, 99);
    const w = bounded("lens-crop-w", 1, 100 - x),
      h = bounded("lens-crop-h", 1, 100 - y);
    return encode(
      cropSource,
      (cw * x) / 100,
      (ch * y) / 100,
      (cw * w) / 100,
      (ch * h) / 100,
    );
  }
  function previewCrop() {
    try {
      $("lens-crop-preview").src = cropImage();
    } catch (e) {
      tell(e.message);
    }
  }
  for (const id of ["lens-crop-x", "lens-crop-y", "lens-crop-w", "lens-crop-h"])
    $(id).addEventListener("input", previewCrop);
  $("lens-capture-tab").addEventListener("click", async () => {
    const epoch = generation;
    preparing = true;
    invalidate();
    update();
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab || !/^https:\/\//.test(tab.url || "") || tab.incognito)
        throw Error(
          "Open a public HTTPS photo first, then reopen the extension.",
        );
      const data = await chrome.tabs.captureVisibleTab(tab.windowId, {
        format: "jpeg",
        quality: 90,
      });
      const image = await decode(data);
      if (epoch !== generation) return;
      cropSource = image;
      for (const [id, value] of [
        ["lens-crop-x", 0],
        ["lens-crop-y", 0],
        ["lens-crop-w", 100],
        ["lens-crop-h", 100],
      ])
        $(id).value = value;
      $("lens-crop").hidden = false;
      previewCrop();
      tell(
        "Crop to the car or part. Remove people, plates and private information before adding.",
      );
    } catch (e) {
      if (epoch === generation)
        tell(e.message || "Unable to capture this tab.");
    } finally {
      if (epoch === generation) {
        preparing = false;
        update();
      }
    }
  });
  $("lens-crop-add").addEventListener("click", () => {
    if (!cropSource || frames.length >= 4 || scanning) return;
    try {
      frames.push({ image: cropImage() });
      cropSource = null;
      $("lens-crop").hidden = true;
      $("lens-crop-preview").removeAttribute("src");
      invalidate();
      update();
      tell("Crop added. Review the selected images below.");
    } catch (e) {
      tell(e.message);
    }
  });
  $("lens-file").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const epoch = generation;
    preparing = true;
    invalidate();
    update();
    try {
      if (
        ["video/mp4", "video/webm", "video/quicktime"].includes(f.type) &&
        f.size <= 150 * 1024 * 1024
      ) {
        if (videoUrl) URL.revokeObjectURL(videoUrl);
        videoUrl = URL.createObjectURL(f);
        video.src = videoUrl;
        video.hidden = false;
        tell("Seek to a useful moment, then capture the frame.");
      } else if (
        ["image/jpeg", "image/png", "image/webp"].includes(f.type) &&
        f.size <= 20 * 1024 * 1024 &&
        frames.length < 4
      ) {
        const url = URL.createObjectURL(f);
        try {
          const img = await decode(url);
          if (epoch === generation)
            frames.push({
              image: encode(img, 0, 0, img.naturalWidth, img.naturalHeight),
            });
        } finally {
          URL.revokeObjectURL(url);
        }
        if (epoch === generation) tell("Photo added.");
      } else
        throw Error(
          "Choose JPEG, PNG, WebP (≤20 MB) or MP4, WebM, MOV (≤150 MB). Maximum four images.",
        );
    } catch (e) {
      if (epoch === generation) tell(e.message);
    } finally {
      if (epoch === generation) {
        preparing = false;
        update();
      }
    }
  });
  video.addEventListener("loadeddata", update);
  video.addEventListener("seeking", update);
  video.addEventListener("seeked", update);
  video.addEventListener("error", () =>
    tell("Your browser could not decode this video."),
  );
  $("lens-frame").addEventListener("click", () => {
    if (scanning || frames.length >= 4 || video.seeking || video.readyState < 2)
      return;
    try {
      video.pause();
      frames.push({
        image: encode(video, 0, 0, video.videoWidth, video.videoHeight),
        time: Math.round(video.currentTime * 100) / 100,
      });
      invalidate();
      update();
    } catch (e) {
      tell(e.message);
    }
  });
  $("lens-clear").addEventListener("click", () => {
    clearMedia();
    tell("");
  });
  $("lens-target").addEventListener("input", () => {
    invalidate();
    update();
  });
  $("garage-select").addEventListener("change", () => {
    invalidate();
    update();
  });
  consent.addEventListener("change", update);
  window.addEventListener("clipper-disconnected", () => {
    generation++;
    scanning = false;
    preparing = false;
    $("lens-target").value = "";
    clearMedia();
    tell("Connect CapCar before scanning.");
  });
  $("lens-scan").addEventListener("click", async () => {
    if (scanning || !consent.checked || !frames.length) return;
    if (!token) {
      tell("Connect your CapCar account first.");
      return;
    }
    const credential = token,
      selectedVehicle = vehicle(),
      target = selectedVehicle ? "" : $("lens-target").value.trim();
    const identity = workspace?.garage?.vehicles?.find(
      (v) => v.id === selectedVehicle,
    );
    scanning = true;
    update();
    $("lens-results").replaceChildren();
    tell("Scanning selected images with your connected AI…");
    try {
      const { review, provider } = await api("parts-lens", "POST", {
        consent: true,
        locale: "en",
        frames,
        target,
        ...(selectedVehicle ? { vehicleId: selectedVehicle } : {}),
      });
      if (token !== credential) return;
      const output = $("lens-results");
      textNode(
        output,
        provider + " · " + frames.length + " selected images",
        "h3",
      );
      textNode(output, review.summary);
      textNode(output, "Visual suggestions only. Fitment is not confirmed.");
      for (const item of review.findings) {
        const entry = document.createElement("article");
        entry.className = "lens-finding";
        textNode(entry, item.name, "h3");
        textNode(
          entry,
          item.confidence + " category · Images " + item.frames.join(", "),
        );
        textNode(entry, "Visible: " + item.evidence);
        if (item.markings)
          textNode(entry, "Markings (unverified): " + item.markings);
        textNode(entry, "Similar options: " + item.alternatives);
        item.checks.forEach((check) => textNode(entry, "• " + check));
        const find = document.createElement("button");
        find.type = "button";
        find.className = "secondary";
        find.textContent = "Compare similar offers";
        find.addEventListener("click", () => {
          if (token !== credential || vehicle() !== selectedVehicle) {
            tell("Vehicle or account changed. Scan again.");
            return;
          }
          const suffix = identity
            ? [
                identity.make,
                identity.model,
                identity.platform,
                identity.productionYear,
              ].join(" ")
            : target;
          const terms = suffix.replace(/\s+/g, " ").trim().slice(0, 45);
          $("search-query").value = [
            item.name.trim().slice(0, 80 - (terms ? terms.length + 1 : 0)),
            terms,
          ]
            .filter(Boolean)
            .join(" ");
          amountPreview();
          compare.click();
          $("comparison-results").scrollIntoView({ block: "start" });
        });
        entry.append(find);
        output.append(entry);
      }
      if (!review.findings.length)
        textNode(
          output,
          "No identifiable automotive part found. Try a closer image.",
        );
      textNode(output, "Limitations", "h3");
      review.limitations.forEach((l) => textNode(output, "• " + l));
      tell("Scan complete. Compare offers or open Parts Lens in CapCar.");
    } catch (e) {
      if (token === credential)
        tell(e.message || "Scan unavailable. No result substituted.");
    } finally {
      if (token === credential) {
        scanning = false;
        consent.checked = false;
        update();
      }
    }
  });
  update();
})();
