/* global clipperFeedback, clipperBusy, garageVisible, capcarVideoMoments, capcarSeekVideo, $, api, token, workspace, vehicle, textNode, amountPreview, compare, captureLensScreenshot, lensCropRect, appendResult, showClipperView, hoverPublicImageUrl, hoverOrigin, hoverValidJpeg, hoverEncodeImage */
(() => {
  const frames = [];
  const video = $("lens-video");
  let videoUrl = "",
    cropSource = null,
    cropObjectUrl = "",
    cropPreview = "",
    drag = null,
    capturing = false,
    cancelCapture = false,
    scanning = false,
    visualBusy = false,
    googleBusy = false,
    preparing = false,
    generation = 0;
  const status = $("lens-status");
  const consent = $("lens-consent");
  let sampleController;
  const controls = [
    "lens-range-start",
    "lens-range-end",
    "lens-range-count",
    "lens-sample",
    "lens-file",
    "lens-paste",
    "lens-capture-tab",
    "lens-capture-full",
    "lens-crop-reset",
    "lens-crop-discard",
    "lens-more-region",
    "lens-video-close",
    "lens-crop-add",
    "lens-clear",
    "lens-target",
    "lens-consent",
    "lens-visual-frame",
    "lens-visual-consent",
  ];
  const tell = (message, state = "info") => clipperFeedback(status, message, state);
  function update() {
    clipperBusy($("lens-scan"), scanning, scanning ? "Identifying parts…" : "Identify parts");
    clipperBusy($("lens-capture-tab"), capturing, capturing ? "Capturing…" : "Select area");
    clipperBusy($("lens-capture-full"), capturing, capturing ? "Capturing…" : "Capture full page");
    $("lens-count").textContent = frames.length + " / 4 images";
    $("lens-scan-tools").hidden = frames.length === 0;
    $("lens-cancel").hidden = !capturing;
    $("lens-more-region").hidden =
      !cropSource || !$("lens-crop").hidden || frames.length >= 4;
    $("lens-cancel").disabled = cancelCapture;
    controls.forEach((id) => {
      $(id).disabled = scanning || visualBusy || preparing;
    });
    for (const id of ["lens-capture-tab", "lens-capture-full"])
      $(id).disabled =
        scanning || visualBusy || preparing || frames.length >= 4;
    $("lens-file").disabled =
      scanning || visualBusy || preparing || frames.length >= 4;
    $("lens-sample").disabled =
      scanning ||
      visualBusy ||
      preparing ||
      frames.length >= 4 ||
      video.readyState < 2 ||
      video.seeking;
    $("lens-frame").disabled =
      scanning ||
      visualBusy ||
      preparing ||
      frames.length >= 4 ||
      video.readyState < 2 ||
      video.seeking;
    $("lens-crop-add").disabled =
      scanning ||
      visualBusy ||
      preparing ||
      frames.length >= 4 ||
      !cropSource ||
      !cropPreview;
    refreshVisualSearch();
    $("lens-scan").disabled =
      scanning ||
      visualBusy ||
      preparing ||
      !consent.checked ||
      frames.length === 0;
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
      remove.disabled = scanning || visualBusy || preparing;
      remove.addEventListener("click", () => {
        frames.splice(i, 1);
        invalidate();
        update();
      });
      item.append(remove);
      $("lens-frames").append(item);
    });
  }
  function refreshVisualSearch() {
    clipperBusy($("lens-google"), googleBusy, googleBusy ? "Opening Google Lens…" : "Search with Google Lens ↗");
    clipperBusy($("lens-crop-google"), googleBusy, googleBusy ? "Opening Google Lens…" : "Search with Google Lens ↗");
    clipperBusy($("lens-visual-run"), visualBusy, visualBusy ? "Finding matches…" : "Search eBay by image");
    const select = $("lens-visual-frame");
    const index = Math.min(
      Math.max(0, Number(select.value) || 0),
      frames.length - 1,
    );
    select.replaceChildren();
    frames.forEach((_, i) => {
      const option = document.createElement("option");
      option.value = String(i);
      option.textContent = "Image " + (i + 1);
      select.append(option);
    });
    if (index >= 0) select.value = String(index);
    const image = frames[index]?.image;
    const dl = $("lens-visual-download");
    if (image) dl.href = image;
    else dl.removeAttribute("href");
    $("lens-google").disabled =
      !image || scanning || visualBusy || preparing || googleBusy;
    $("lens-crop-google").disabled =
      !cropPreview ||
      $("lens-crop").hidden ||
      scanning ||
      visualBusy ||
      preparing ||
      googleBusy;
    $("lens-visual-run").disabled =
      visualBusy ||
      scanning ||
      visualBusy ||
      preparing ||
      !image ||
      !$("lens-visual-consent").checked;
  }
  function resetVisualSearch() {
    $("lens-visual-consent").checked = false;
    $("lens-visual-status").textContent = "";
    $("lens-google-status").textContent = "";
    $("lens-visual-results").replaceChildren();
  }
  $("lens-visual-frame").addEventListener("change", () => {
    resetVisualSearch();
    refreshVisualSearch();
  });
  $("lens-visual-consent").addEventListener("change", refreshVisualSearch);
  async function searchGoogle(image, statusId) {
    if (image) void window.capcarShopping?.remember("Google Lens");
    if (!image || scanning || visualBusy || preparing || googleBusy) return;
    googleBusy = true;
    refreshVisualSearch();
    clipperFeedback($(statusId), "Opening Google Lens with your image…", "loading");
    try {
      const result = await chrome.runtime.sendMessage({
        type: "google-lens-stage",
        image,
      });
      if (result?.status !== "opened") throw Error("Handoff unavailable");
      clipperFeedback($(statusId), "Google Lens handoff opened.", "success");
    } catch {
      clipperFeedback($(statusId), "Could not open Google Lens. Reload the extension and try again.", "error");
    } finally {
      googleBusy = false;
      refreshVisualSearch();
    }
  }
  $("lens-google").addEventListener(
    "click",
    () =>
      void searchGoogle(
        frames[Number($("lens-visual-frame").value)]?.image,
        "lens-google-status",
      ),
  );
  $("lens-crop-google").addEventListener(
    "click",
    () => void searchGoogle(cropPreview, "lens-crop-google-status"),
  );
  $("lens-visual-run").addEventListener("click", async () => {
    const frame = frames[Number($("lens-visual-frame").value)];
    if (
      !frame ||
      visualBusy ||
      scanning ||
      visualBusy ||
      preparing ||
      !$("lens-visual-consent").checked
    )
      return;
    if (!token) {
      clipperFeedback($("lens-visual-status"), "Connect your CapCar account in Settings first. Google Lens is available without an account.", "error");
      return;
    }
    const credential = token,
      epoch = generation;
    visualBusy = true;
    resetVisualSearch();
    update();
    clipperFeedback($("lens-visual-status"), "Finding visual matches on eBay…", "loading");
    try {
      void window.capcarShopping?.remember("eBay image search");
      const result = await api("visual-search", "POST", {
        consent: true,
        image: frame.image,
      });
      if (token !== credential || epoch !== generation) return;
      const matches = $("lens-visual-results");
      for (const item of (result.items || []).slice(0, 12))
        appendResult(matches, item, "Visual match", result.checkedAt);
      clipperFeedback($("lens-visual-status"), (result.items || []).length
        ? "Visual matches only. Exact identity and fitment are not verified."
        : "No visual matches found. Try a closer crop or Google Lens.", (result.items || []).length ? "success" : "info");
    } catch (error) {
      if (token === credential && epoch === generation)
        clipperFeedback($("lens-visual-status"), error.message || "Visual search unavailable. Try Google Lens.", "error");
    } finally {
      if (token === credential && epoch === generation) {
        visualBusy = false;
        update();
      }
    }
  });
  function invalidate() {
    resetVisualSearch();
    consent.checked = false;
    $("lens-results").replaceChildren();
  }
  function clearMedia() {
    frames.length = 0;
    discardCrop();
    closeVideo();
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
  const cropIds = ["lens-crop-x", "lens-crop-y", "lens-crop-w", "lens-crop-h"];
  function discardCrop() {
    if (cropObjectUrl) URL.revokeObjectURL(cropObjectUrl);
    cropObjectUrl = "";
    cropSource = null;
    cropPreview = "";
    $("lens-crop-google-status").textContent = "";
    drag = null;
    $("lens-crop").hidden = true;
    $("lens-source-preview").removeAttribute("src");
    $("lens-crop-preview").removeAttribute("src");
  }
  function closeVideo() {
    sampleController?.abort();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoUrl = "";
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.hidden = true;
    $("lens-video-tools").hidden = true;
  }
  function getRect() {
    const bounded = (id, min, max) =>
      Math.min(max, Math.max(min, Number($(id).value) || min));
    const x = bounded("lens-crop-x", 0, 99),
      y = bounded("lens-crop-y", 0, 99);
    return {
      x,
      y,
      w: bounded("lens-crop-w", 1, 100 - x),
      h: bounded("lens-crop-h", 1, 100 - y),
    };
  }
  function setRect(rect) {
    cropIds.forEach((id, i) => {
      $(id).value = [rect.x, rect.y, rect.w, rect.h][i].toFixed(2);
    });
    previewCrop();
  }
  function selectionOutline({ x, y, w, h }) {
    const style = $("lens-selection").style;
    style.left = x + "%";
    style.top = y + "%";
    style.width = w + "%";
    style.height = h + "%";
  }
  function previewCrop() {
    if (!cropSource) return;
    const rect = getRect();
    selectionOutline(rect);
    const cw = cropSource.naturalWidth || cropSource.width;
    const ch = cropSource.naturalHeight || cropSource.height;
    cropPreview = "";
    try {
      cropPreview = encode(
        cropSource,
        (cw * rect.x) / 100,
        (ch * rect.y) / 100,
        (cw * rect.w) / 100,
        (ch * rect.h) / 100,
      );
      $("lens-crop-preview").src = cropPreview;
    } catch (e) {
      $("lens-crop-preview").removeAttribute("src");
      tell(e.message);
    }
    $("lens-crop-add").disabled =
      scanning || visualBusy || preparing || !cropPreview || frames.length >= 4;
    $("lens-crop-google").disabled =
      scanning || visualBusy || preparing || googleBusy || !cropPreview;
    $("lens-crop-google-status").textContent = "";
  }
  cropIds.forEach((id) => $(id).addEventListener("input", previewCrop));
  $("lens-crop-reset").addEventListener("click", () =>
    setRect({ x: 0, y: 0, w: 100, h: 100 }),
  );
  $("lens-more-region").addEventListener("click", () => {
    if (!cropSource || scanning || visualBusy || preparing) return;
    $("lens-crop").hidden = false;
    update();
    $("lens-source-preview").scrollIntoView?.({ block: "nearest" });
  });
  $("lens-crop-discard").addEventListener("click", () => {
    discardCrop();
    update();
    tell("");
  });
  $("lens-video-close").addEventListener("click", () => {
    closeVideo();
    update();
  });
  const stage = $("lens-source-stage");
  function point(e) {
    const r = stage.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
    };
  }
  stage.addEventListener("pointerdown", (e) => {
    if (!cropSource || scanning || visualBusy || preparing || e.button !== 0)
      return;
    e.preventDefault();
    drag = { pointer: e.pointerId, start: point(e) };
    stage.setPointerCapture?.(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (drag?.pointer !== e.pointerId) return;
    selectionOutline(lensCropRect(drag.start, point(e)));
  });
  stage.addEventListener("pointerup", (e) => {
    if (drag?.pointer !== e.pointerId) return;
    const rect = lensCropRect(drag.start, point(e));
    drag = null;
    setRect(rect);
  });
  stage.addEventListener("pointercancel", () => {
    if (drag) {
      drag = null;
      previewCrop();
    }
  });
  function openCrop(source, objectUrl = "") {
    discardCrop();
    cropSource = source;
    cropObjectUrl = objectUrl;
    $("lens-source-preview").src =
      source.src || source.toDataURL("image/jpeg", 0.88);
    $("lens-crop").hidden = false;
    setRect({ x: 0, y: 0, w: 100, h: 100 });
  }
  async function capture(mode) {
    if (scanning || visualBusy || preparing || frames.length >= 4) return;
    const epoch = generation;
    preparing = true;
    capturing = true;
    cancelCapture = false;
    discardCrop();
    invalidate();
    update();
    tell(
      mode === "full"
        ? "Preparing full-page capture. Keep this panel open; the page may scroll."
        : "Capturing the visible page…",
      "loading",
    );
    try {
      const source = await captureLensScreenshot(mode, {
        cancelled: () => cancelCapture || epoch !== generation,
        progress: (n, total) => {
          if (epoch === generation)
            tell(
              total
                ? "Capturing page · " + n + " / " + total
                : "Page changed. Retrying full capture once…",
            );
        },
        decode,
      });
      if (epoch !== generation || cancelCapture) return;
      openCrop(source);
      tell(
        mode === "full"
          ? "Full page captured. You can crop a closer section for more detail. Sticky or animated content may repeat."
          : "Search Google Lens now, or crop a closer region first.",
        "success",
      );
    } catch (e) {
      if (epoch === generation) {
        if (!cancelCapture) $("lens-import").open = true;
        tell(
          cancelCapture
            ? "Capture cancelled."
            : e.message || "Unable to capture this tab.",
          cancelCapture ? "info" : "error",
        );
      }
    } finally {
      if (epoch === generation) {
        preparing = false;
        capturing = false;
        cancelCapture = false;
        update();
      }
    }
  }
  $("lens-capture-tab").addEventListener("click", () => capture("area"));
  $("lens-capture-full").addEventListener("click", () => capture("full"));
  function requestCancel() {
    if (!capturing) return;
    cancelCapture = true;
    update();
    tell("Cancelling capture…", "loading");
  }
  $("lens-cancel").addEventListener("click", requestCancel);
  window.addEventListener("clipper-listing-view", requestCancel);
  $("lens-crop-add").addEventListener("click", () => {
    if (
      !cropSource ||
      !cropPreview ||
      frames.length >= 4 ||
      scanning ||
      visualBusy ||
      preparing
    )
      return;
    frames.push({ image: cropPreview });
    // Ensure a newly added image, not an older frame, is selected.
    const option = document.createElement("option");
    option.value = String(frames.length - 1);
    $("lens-visual-frame").append(option);
    $("lens-visual-frame").value = option.value;
    // Keep the original screenshot available for choosing another part,
    // but close the editor so consent and scanning are now the next action.
    $("lens-crop").hidden = true;
    invalidate();
    update();
    tell(
      "Selection added. Select another area or identify the selected images.",
    );
  });
  async function loadMedia(f) {
    if (!f || scanning || visualBusy || preparing) return;
    if (frames.length >= 4) {
      tell("Four images selected. Remove one before adding more.");
      return;
    }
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
        $("lens-video-tools").hidden = false;
        tell("Seek to a useful moment, then capture the frame.");
      } else if (
        ["image/jpeg", "image/png", "image/webp"].includes(f.type) &&
        f.size <= 20 * 1024 * 1024
      ) {
        const url = URL.createObjectURL(f);
        let retained = false;
        try {
          const img = await decode(url);
          if (epoch === generation) {
            openCrop(img, url);
            retained = true;
            tell(
              "Screenshot ready. Search Google Lens now, or crop a part first.",
            );
          }
        } finally {
          if (!retained) URL.revokeObjectURL(url);
        }
      } else
        throw Error(
          "Choose JPEG, PNG, WebP (≤20 MB) or MP4, WebM, MOV (≤150 MB). Maximum four images.",
        );
    } catch (e) {
      if (epoch === generation) tell(e.message || "Unable to prepare this file.", "error");
    } finally {
      if (epoch === generation) {
        preparing = false;
        update();
      }
    }
  }
  $("lens-file").addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    void loadMedia(f);
  });
  // User-initiated paste only. No clipboard permission, no reading text/history.
  document.addEventListener("paste", (e) => {
    if ($("lens-view").hidden) return;
    const target = e.target;
    if (
      target !== $("lens-paste") &&
      target?.matches?.("input,textarea,select,[contenteditable]")
    )
      return;
    const f =
      Array.from(e.clipboardData?.files || []).find((f) =>
        f.type.startsWith("image/"),
      ) ||
      Array.from(e.clipboardData?.items || [])
        .find((i) => i.kind === "file" && i.type.startsWith("image/"))
        ?.getAsFile();
    if (f) {
      e.preventDefault();
      $("lens-import").open = true;
      void loadMedia(f);
    } else if (target === $("lens-paste")) {
      e.preventDefault();
      tell("No image copied. Take a screenshot, copy it, then paste here.");
    }
  });
  $("lens-paste").addEventListener("input", () => {
    $("lens-paste").value = "";
  });
  video.addEventListener("loadeddata", () => {
    if (Number.isFinite(video.duration))
      $("lens-range-end").value = String(
        Math.floor(video.duration * 100) / 100,
      );
    update();
  });
  $("lens-stop-sample").addEventListener("click", () =>
    sampleController?.abort(),
  );
  $("lens-sample").addEventListener("click", async () => {
    if (
      preparing ||
      scanning ||
      visualBusy ||
      capturing ||
      frames.length >= 4 ||
      video.readyState < 2
    )
      return;
    const epoch = generation;
    const controller = new AbortController();
    sampleController = controller;
    const previous = video.currentTime,
      source = videoUrl,
      controlsBefore = video.controls;
    const selected = [];
    video.controls = false;
    preparing = true;
    update();
    $("lens-stop-sample").hidden = false;
    try {
      const count = Math.min(
        4 - frames.length,
        Number($("lens-range-count").value),
      );
      const moments = capcarVideoMoments(
        video.duration,
        Number($("lens-range-start").value),
        Number($("lens-range-end").value),
        count,
      );
      video.pause();
      for (const time of moments) {
        tell(
          "Preparing moment " +
            (selected.length + 1) +
            " / " +
            moments.length +
            "…",
        );
        await capcarSeekVideo(video, time, controller.signal);
        if (epoch !== generation || controller.signal.aborted)
          throw Error("Sampling cancelled.");
        selected.push({
          image: encode(video, 0, 0, video.videoWidth, video.videoHeight),
          time: Math.round(video.currentTime * 100) / 100,
        });
      }
      if (epoch === generation) {
        frames.push(...selected);
        invalidate();
        tell(
          "Prepared " +
            selected.length +
            " stills. Review them before approving your AI scan.",
        );
      }
    } catch (e) {
      if (epoch === generation)
        tell(
          e.message || "Could not sample this video. Capture frames manually.",
        );
    } finally {
      if (sampleController === controller) {
        sampleController = undefined;
        preparing = false;
        $("lens-stop-sample").hidden = true;
        video.controls = controlsBefore;
        if (videoUrl === source && videoUrl && Number.isFinite(previous)) {
          try {
            video.currentTime = previous;
          } catch {}
        }
        update();
      }
    }
  });
  video.addEventListener("seeking", update);
  video.addEventListener("seeked", update);
  video.addEventListener("error", () =>
    tell("Your browser could not decode this video."),
  );
  $("lens-frame").addEventListener("click", () => {
    if (
      scanning ||
      visualBusy ||
      frames.length >= 4 ||
      video.seeking ||
      video.readyState < 2
    )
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
    sampleController?.abort();
    generation++;
    scanning = false;
    visualBusy = false;
    preparing = false;
    capturing = false;
    cancelCapture = true;
    $("lens-target").value = "";
    clearMedia();
    tell("Connect CapCar before scanning.");
  });
  $("lens-scan").addEventListener("click", async () => {
    if (scanning || visualBusy || !consent.checked || !frames.length) return;
    if (!token) {
      tell("Connect your CapCar account in Settings first. Google Lens is available without an account.", "error");
      return;
    }
    const credential = token,
      selectedVehicle = vehicle(),
      target = selectedVehicle ? "" : $("lens-target").value.trim();
    const identity = workspace?.garage?.vehicles?.find(
      (v) => v.id === selectedVehicle,
    );
    void window.capcarShopping?.remember("Identify parts");
    const reviewedFrames = frames.slice();
    scanning = true;
    update();
    $("lens-results").replaceChildren();
    tell("Scanning selected images with your connected AI…", "loading");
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
          ({
            likely: "Likely part category",
            possible: "Possible part category",
            unclear: "Part category unclear",
          }[item.confidence] || "Visual suggestion") +
            " · " +
            item.frames
              .map((n) =>
                reviewedFrames[n - 1]?.time == null
                  ? "Image " + n
                  : "Video " + reviewedFrames[n - 1].time.toFixed(2) + "s",
              )
              .join(", "),
        );
        textNode(entry, "Visible: " + item.evidence);
        if (item.markings)
          textNode(entry, "Markings (unverified): " + item.markings);
        const part = window.capcarShopping?.partNumber(item.printedPartNumber);
        if (part) {
          textNode(
            entry,
            "Printed number candidate: " + part + " · verify against the label",
          );
          const fit = document.createElement("button");
          fit.type = "button";
          fit.className = "secondary";
          fit.setAttribute("data-garage-feature", "");
          fit.hidden = !garageVisible;
          fit.textContent = "Check this number for my car";
          fit.addEventListener(
            "click",
            () => void window.capcarShopping?.quickFitment(part),
          );
          entry.append(fit);
        }
        const region = item.region,
          evidence = region && reviewedFrames[region.frame - 1];
        if (region && evidence) {
          const preview = document.createElement("div"),
            img = new Image(),
            outline = document.createElement("span");
          preview.className = "lens-region-preview";
          img.src = evidence.image;
          img.alt =
            "Source image " +
            region.frame +
            " with an approximate part outline";
          for (const [style, value] of [
            ["left", region.x],
            ["top", region.y],
            ["width", region.width],
            ["height", region.height],
          ])
            outline.style[style] = 100 * value + "%";
          preview.append(img, outline);
          const crop = document.createElement("button");
          crop.type = "button";
          crop.className = "secondary";
          crop.textContent = "Search just this part";
          crop.addEventListener("click", async () => {
            try {
              const source = await decode(evidence.image);
              openCrop(source);
              setRect({
                x: 100 * region.x,
                y: 100 * region.y,
                w: 100 * region.width,
                h: 100 * region.height,
              });
              $("lens-crop").scrollIntoView?.({ block: "start" });
            } catch {
              tell(
                "Unable to open this part region. Use the original frame and crop it manually.",
              );
            }
          });
          entry.append(preview, crop);
        }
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
      if (garageVisible) window.capcarInspiration?.render(
        output,
        review.findings,
        selectedVehicle,
        credential,
      );
      textNode(output, "Limitations", "h3");
      review.limitations.forEach((l) => textNode(output, "• " + l));
      tell("Scan complete. Compare offers or open Parts Lens in CapCar.", "success");
    } catch (e) {
      if (token === credential)
        tell(e.message || "Scan unavailable. No result substituted.", "error");
    } finally {
      if (token === credential) {
        scanning = false;
        consent.checked = false;
        update();
      }
    }
  });
  // A private Lens tab can be opened from the on-image badge or browser
  // context menu. The selected image is consumed from a one-use worker token.
  // No external search runs until the user presses its existing consent/action.
  function addHoveredImage(image) {
    if (!hoverValidJpeg(image) || frames.length >= 4)
      throw Error("Could not prepare the selected image.");
    frames.push({ image });
    invalidate();
    update();
    $("lens-visual-frame").value = String(frames.length - 1);
    refreshVisualSearch();
    $("lens-visual").open = true;
    tell(
      "Image ready. Choose Google Lens, eBay image search or Identify parts.",
    );
  }
  async function boundedImageBlob(response) {
    const mime = (response.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const max = 20 * 1024 * 1024;
    if (
      !response.ok ||
      ![
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/avif",
        "image/gif",
        "image/bmp",
      ].includes(mime) ||
      Number(response.headers.get("content-length") || 0) > max ||
      !response.body
    )
      throw Error("Image host did not return a supported photo.");
    const reader = response.body.getReader(),
      chunks = [];
    let received = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > max) {
          await reader.cancel();
          throw Error("Photo is larger than 20 MB.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    if (!received) throw Error("Empty image.");
    return new Blob(chunks, { type: mime });
  }
  async function initializeHoveredPhoto() {
    if (
      location.protocol !== "chrome-extension:" ||
      location.pathname !== "/panel.html"
    )
      return;
    const nonce = new URLSearchParams(location.hash.slice(1)).get("hover");
    if (!nonce) {
      if (location.hash === "#lens") showClipperView("lens");
      return;
    }
    document.body.classList.add("lens-prefill");
    showClipperView("lens");
    $("lens-heading").textContent = "Search this image";
    $("lens-intro").textContent =
      "Review the selected photo before choosing a search. Nothing is sent to a search provider automatically.";
    const fallback = (message) => {
      tell(
        message +
          " Open Upload or paste to use a permitted screenshot instead.",
      );
      $("lens-import").open = true;
    };
    tell("Preparing your selected photo…", "loading");
    try {
      const result = await chrome.runtime.sendMessage({
        type: "image-hover-take",
        nonce,
      });
      if (result?.status !== "ready") {
        fallback("The image handoff expired.");
        return;
      }
      if (result.image) {
        addHoveredImage(result.image);
        window.capcarShopping?.lensIntent(result.intent);
        return;
      }
      const url = hoverPublicImageUrl(result.url),
        origin = url && hoverOrigin(url);
      if (!url || !origin) {
        fallback("This image source is not supported.");
        return;
      }
      const host = new URL(url).hostname;
      const button = $("hover-load-remote"),
        remote = $("hover-remote");
      let fetching = false;
      const load = async () => {
        if (fetching) return;
        fetching = true;
        preparing = true;
        button.disabled = true;
        update();
        const epoch = generation;
        tell("Loading the selected photo from " + host + "…");
        let objectUrl;
        try {
          // Host permission is checked here too, not merely assumed from
          // a click. No login cookies, referrer, redirect or CapCar-server fetch.
          if (!(await chrome.permissions.contains({ origins: [origin] })))
            throw Error("Image source access unavailable.");
          const response = await fetch(url, {
            credentials: "omit",
            redirect: "error",
            cache: "no-store",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(12000),
          });
          const photo = await boundedImageBlob(response);
          objectUrl = URL.createObjectURL(photo);
          const img = await decode(objectUrl);
          if (epoch !== generation) return;
          addHoveredImage(hoverEncodeImage(img));
          window.capcarShopping?.lensIntent(result.intent);
          remote.hidden = true;
        } catch {
          if (epoch === generation)
            fallback(
              "This image host blocked loading or returned an unsupported photo.",
            );
        } finally {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          fetching = false;
          button.disabled = false;
          if (epoch === generation) {
            preparing = false;
            update();
          }
        }
      };
      remote.hidden = false;
      $("hover-remote-note").textContent =
        "This photo is hosted on " +
        host +
        ". Allow access to that exact image host to load it locally. The optional grant remains until revoked in browser settings.";
      button.textContent = "Load photo from " + host;
      button.addEventListener("click", async () => {
        if (fetching) return;
        try {
          // Direct click only; optional host scope is the displayed origin.
          const allowed = await chrome.permissions.request({
            origins: [origin],
          });
          if (allowed) await load();
          else fallback("Image host permission declined.");
        } catch {
          fallback("Could not request image host permission.");
        }
      });
      if (await chrome.permissions.contains({ origins: [origin] }))
        await load();
      else tell("Image host permission needed before the photo can be loaded.");
    } catch {
      fallback("Could not open the selected photo.");
    }
  }
  update();
  void initializeHoveredPhoto();
})();
