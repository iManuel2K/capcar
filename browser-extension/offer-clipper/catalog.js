/* global $, api, token, capcarPartNumber, capcarSearchLinks, textNode, compare, amountPreview, showClipperView, cleanListingUrl */
(() => {
  const output = $("catalog-result");
  const button = $("catalog-lookup");
  function showLinks(number) {
    const group = document.createElement("div");
    group.className = "clipper-shortcuts";
    for (const [label, url] of capcarSearchLinks(number)) {
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.textContent = label + " ↗";
      group.append(anchor);
    }
    output.append(group);
  }
  button.addEventListener("click", async () => {
    const number = capcarPartNumber($("part-number").value);
    output.replaceChildren();
    if (!number) {
      textNode(
        output,
        "Enter the exact printed part number first (not the VIN).",
      );
      return;
    }
    showLinks(number);
    if (!token) {
      textNode(output, "Connect CapCar to request authorized catalog records.");
      return;
    }
    const credential = token;
    button.disabled = true;
    try {
      const result = await api("catalog", "POST", {
        partNumber: number,
        manufacturer: $("catalog-brand").value.trim(),
      });
      if (token !== credential) return;
      textNode(
        output,
        result.status === "unconfigured"
          ? "No authorized catalog feed is connected. Use retailer links above to research this number."
          : result.status === "unavailable"
            ? "Catalog provider unavailable. No compatibility conclusion."
            : result.records.length
              ? "Catalog references · " + result.provider
              : "No matching catalog records. This does not establish incompatibility.",
        "strong",
      );
      for (const record of result.records || []) {
        const article = document.createElement("article");
        article.className = "result-card";
        textNode(
          article,
          record.manufacturer + " · " + record.number,
          "strong",
        );
        textNode(
          article,
          record.title + " · " + record.relation.replaceAll("-", " "),
        );
        textNode(
          article,
          "Matched " +
            record.matchedManufacturer +
            " " +
            record.matchedNumber +
            ". Cross-reference only; verify exact vehicle fitment.",
        );
        if (record.note) textNode(article, record.note);
        try {
          cleanListingUrl(record.sourceUrl);
          const link = document.createElement("a");
          link.href = record.sourceUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "Source evidence ↗";
          article.append(link);
        } catch {}
        const search = document.createElement("button");
        search.type = "button";
        search.className = "secondary";
        search.textContent = "Find this reference";
        search.addEventListener("click", () => {
          if (token !== credential) return;
          $("search-query").value = (
            record.manufacturer +
            " " +
            record.number
          ).slice(0, 80);
          showClipperView("listing");
          amountPreview();
          compare.click();
        });
        article.append(search);
        output.append(article);
      }
    } catch (e) {
      textNode(output, e.message || "Catalog lookup unavailable.");
    } finally {
      button.disabled = false;
    }
  });
  window.addEventListener("clipper-disconnected", () =>
    output.replaceChildren(),
  );
})();
