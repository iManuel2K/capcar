/* global $, api, token, listing, fields, cleanListingUrl, normalizeAmount, normalizeCurrency, loadWorkspace, capcarSearchLinks, capcarPartNumber, compare, readVisibleListings, textNode, initAccount, priceCompareQuery */
(() => {
  const local = chrome.storage.local;
  const compareSet = new Map();
  let lastAuto = "";
  const money = (n, currency) =>
    new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n);
  function button(label, fn) {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "secondary";
    node.textContent = label;
    node.addEventListener("click", fn);
    return node;
  }
  async function remember(action, query) {
    try {
      const data = await local.get([
        "capcarHistoryEnabled",
        "capcarRecentSearches",
      ]);
      if (data.capcarHistoryEnabled !== true) return;
      const recent = Array.isArray(data.capcarRecentSearches)
        ? data.capcarRecentSearches
        : [];
      await local.set({
        capcarRecentSearches: [
          {
            action,
            query: String(query || "").slice(0, 100),
            at: new Date().toISOString(),
          },
          ...recent,
        ].slice(0, 30),
      });
    } catch {
      /* local history is optional */
    }
  }
  function directLinks(query) {
    const group = $("retailer-links");
    group.replaceChildren();
    for (const [label, url] of capcarSearchLinks(query)) {
      const link = document.createElement("a");
      link.textContent = label + " ↗";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.addEventListener("click", () => void remember(label, query));
      group.append(link);
    }
    $("retailer-note").hidden = !group.childElementCount;
  }
  function details(item, extra) {
    const knownShipping = item.shipping != null;
    const knownExtra = typeof extra === "number";
    const delivery = [item.delivery?.earliest, item.delivery?.latest]
      .filter((at) => typeof at === "string" && Number.isFinite(Date.parse(at)))
      .map((at) => new Date(at).toLocaleDateString());
    const dates = [...new Set(delivery)].join(" – ");
    return [
      money(item.price, item.currency) + " item",
      knownShipping
        ? money(item.shipping, item.currency) + " shipping"
        : "Shipping unknown",
      knownExtra
        ? money(extra, item.currency) + " additional charges"
        : "Other charges unknown",
      knownShipping
        ? money(
            item.price + item.shipping + (knownExtra ? extra : 0),
            item.currency,
          ) + (knownExtra ? " recorded total" : " subtotal")
        : "",
      item.condition && !["Unknown", "Not specified"].includes(item.condition)
        ? item.condition
        : "Condition unknown",
      "Delivery: " +
        (dates
          ? "estimated " + dates + " · confirm at checkout"
          : "check listing for arrival and destination"),
    ].filter(Boolean);
  }
  function renderSelected() {
    const root = $("compare-selected");
    root.replaceChildren();
    $("comparison-tray").hidden = !compareSet.size;
    for (const [url, item] of compareSet) {
      const card = document.createElement("article");
      card.className = "result-card";
      textNode(card, item.title, "strong");
      if (item.source) textNode(card, item.source);
      for (const line of details(item, item.extra)) textNode(card, line);
      if (item.history?.length) {
        const points = item.history
          .slice(-4)
          .map(
            (p) =>
              new Date(p.at).toLocaleDateString() +
              ": " +
              money(p.price, item.currency),
          );
        textNode(card, "Price history: " + points.join(" · "));
      } else textNode(card, "No recorded price history.");
      card.append(
        button("Remove", () => {
          compareSet.delete(url);
          renderSelected();
          window.dispatchEvent(new Event("clipper-compare-selection"));
        }),
      );
      root.append(card);
    }
  }
  function pin(item, control) {
    const url = cleanListingUrl(item.url);
    const selected = compareSet.has(url);
    if (!selected && compareSet.size >= 3) {
      $("compare-status").textContent =
        "Compare up to three items. Remove one to add another.";
      return;
    }
    if (selected) compareSet.delete(url);
    else compareSet.set(url, item);
    renderSelected();
    control();
  }
  function offerDraft(item) {
    const title = String(item.title || "")
      .trim()
      .slice(0, 200);
    const currency = normalizeCurrency(item.currency);
    const price = normalizeAmount(item.price);
    if (!title || !currency || !price)
      throw Error("No reliable title, price or currency.");
    return {
      url: cleanListingUrl(item.url),
      title,
      price,
      currency,
      shipping: item.shipping == null ? "" : normalizeAmount(item.shipping),
    };
  }
  async function saveOffer(item) {
    const result = await api("save", "POST", offerDraft(item));
    window.dispatchEvent(
      new CustomEvent("clipper-saved", { detail: result.key }),
    );
    return result;
  }
  function offerActions(card, item) {
    const url = cleanListingUrl(item.url);
    const pick = button("", () => pin(item, refresh));
    function refresh() {
      const selected = compareSet.has(url);
      pick.textContent = selected
        ? "Remove from comparison"
        : "Compare side by side";
      pick.setAttribute("aria-pressed", String(selected));
    }
    refresh();
    // Update buttons in the current result set when an item is removed from the tray.
    pick.dataset.compareUrl = url;
    card.append(pick);
    if (token && item.source === "Retailer result")
      card.append(
        button("Save offer", async (event) => {
          const node = event.currentTarget;
          node.disabled = true;
          try {
            await saveOffer(item);
            node.textContent = "Offer saved";
          } catch (error) {
            $("compare-status").textContent = error.message;
            node.disabled = false;
          }
        }),
      );
    if (token && item.source === "Retailer result" && item.watchTicket)
      card.append(
        button("Watch price", async (event) => {
          const node = event.currentTarget;
          node.disabled = true;
          try {
            const result = await api("watch-retailer", "POST", {
              ticket: item.watchTicket,
            });
            window.dispatchEvent(
              new CustomEvent("clipper-saved", { detail: result.key }),
            );
            node.textContent = "Price watch on";
            $("compare-status").textContent =
              "Price watch enabled. Turn on browser alerts in Garage & tracking if you want notifications.";
          } catch (error) {
            $("compare-status").textContent = error.message;
            node.disabled = false;
          }
        }),
      );
  }
  window.addEventListener("clipper-compare-selection", () => {
    for (const pick of document.querySelectorAll("[data-compare-url]")) {
      const selected = compareSet.has(pick.dataset.compareUrl);
      pick.textContent = selected
        ? "Remove from comparison"
        : "Compare side by side";
      pick.setAttribute("aria-pressed", String(selected));
    }
  });
  window.addEventListener("clipper-disconnected", () => {
    compareSet.clear();
    renderSelected();
  });
  function pinListing(auto = false) {
    try {
      const item = offerDraft({
        url: listing,
        title: fields.title.value,
        price: fields.price.value,
        currency: fields.currency.value,
        shipping: fields.shipping.value,
      });
      const extra = normalizeAmount(fields.extraCosts.value);
      if (auto && (compareSet.has(item.url) || compareSet.size >= 3)) return;
      pin(
        {
          ...item,
          price: Number(item.price),
          shipping: item.shipping ? Number(item.shipping) : null,
          extra: extra ? Number(extra) : null,
          source: auto
            ? "Current listing · captured page metadata"
            : "Current listing · entered details",
        },
        () => {},
      );
      $("comparison-results").hidden = false;
      $("compare-status").textContent =
        "Current listing ready. Find similar offers and add up to two alternatives.";
    } catch {
      $("status").textContent =
        "Read the listing and confirm its title, price and currency before comparing.";
    }
  }
  async function maybeCompare(title, url) {
    if (!token || !title || !url || $("search-query").value || compare.disabled)
      return;
    try {
      const { capcarAutoCompare } = await local.get("capcarAutoCompare");
      if (
        !capcarAutoCompare ||
        listing !== url ||
        url === lastAuto ||
        $("search-query").value ||
        compare.disabled
      )
        return;
      lastAuto = url;
      pinListing(true);
      compare.click();
    } catch {
      /* manual compare stays available */
    }
  }
  const quickFitment = async (part) => {
    document.dispatchEvent(new Event("clipper-open-account"));
    if (!token) {
      $("account-status").textContent =
        "Connect, allow garage access and select your vehicle to check a part number.";
      $("account-status").scrollIntoView?.({ block: "nearest" });
      return;
    }
    $("workspace-tools").open = true;
    if ($("workspace-content").hidden) await loadWorkspace();
    if (part) $("part-number").value = part;
    $("part-number").scrollIntoView?.({ block: "center" });
    $("part-number").focus();
  };
  function lensIntent(intent) {
    const intro = $("lens-intro");
    const prompts = {
      google:
        "Photo ready. Choose Google Lens below to send this image to Google.",
      ebay: "Photo ready. Confirm permission below, then choose eBay image search.",
      ai: "Photo ready. Confirm permission below, then choose Identify parts.",
      wishlist:
        "Give this part a name and save it to your local wishlist. No photo is stored.",
      fitment:
        "Check the exact part number against your garage vehicle, or use Identify parts to read a printed marking first.",
    };
    if (prompts[intent]) intro.textContent = prompts[intent];
    if (intent === "wishlist" || intent === "fitment") {
      $("lens-quick").open = true;
      (intent === "wishlist" ? $("wishlist-title") : $("lens-fitment")).focus();
    } else {
      const id = {
        google: "lens-google",
        ebay: "lens-visual-consent",
        ai: "lens-scan",
      }[intent];
      $(id)?.scrollIntoView?.({ block: "nearest" });
      $(id)?.focus?.();
    }
  }
  $("lens-fitment").addEventListener("click", () => void quickFitment(""));
  $("pin-listing").addEventListener("click", () => pinListing());
  for (const field of [$("search-query"), fields.title])
    field.addEventListener("input", () => directLinks(priceCompareQuery()));
  $("wishlist-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const title = $("wishlist-title").value.trim();
    if (!title) return;
    try {
      const { capcarWishlist } = await local.get("capcarWishlist");
      const queue = Array.isArray(capcarWishlist) ? capcarWishlist : [];
      await local.set({
        capcarWishlist: [
          { title },
          ...queue.filter((entry) => entry.title !== title),
        ].slice(0, 60),
      });
      $("wishlist-status").textContent =
        "Saved on this browser. Open Extension settings to see your wishlist.";
      $("wishlist-title").value = "";
    } catch {
      $("wishlist-status").textContent = "Could not save your wishlist item.";
    }
  });
  const bulkStatus = $("bulk-status");
  let bulk = [];
  $("bulk-read").addEventListener("click", async () => {
    const root = $("bulk-items");
    root.replaceChildren();
    bulk = [];
    $("bulk-save").disabled = true;
    try {
      if (!token)
        throw Error("Connect your account before saving selected listings.");
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (tab?.incognito || !tab?.id)
        throw Error("Open an eBay or Kleinanzeigen results page.");
      const [entry] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: readVisibleListings,
      });
      if (entry?.result?.url !== tab.url)
        throw Error("Page changed. Read the search results again.");
      const unique = new Set();
      for (const item of entry.result.items) {
        try {
          const draft = offerDraft(item);
          if (unique.has(draft.url)) continue;
          unique.add(draft.url);
          const input = document.createElement("input"),
            label = document.createElement("label");
          input.type = "checkbox";
          label.className = "choice";
          label.append(
            input,
            " " +
              draft.title +
              " · " +
              money(Number(draft.price), draft.currency),
          );
          root.append(label);
          bulk.push({ input, item: draft });
          input.addEventListener("change", () => {
            $("bulk-save").disabled = !bulk.some(
              (entry) => entry.input.checked,
            );
          });
        } catch {
          /* ambiguous quote, skip */
        }
      }
      bulkStatus.textContent = bulk.length
        ? "Select up to five offers. Shipping is not included."
        : "No unambiguous listings found. Regional formats and layouts may vary.";
    } catch (error) {
      bulkStatus.textContent =
        error.message ||
        "Open supported search results and click the toolbar extension first.";
    }
  });
  $("bulk-save").addEventListener("click", async () => {
    const selected = bulk.filter(
      ({ input }) => input.checked && !input.disabled,
    );
    if (selected.length > 5) {
      bulkStatus.textContent = "Select no more than five offers.";
      return;
    }
    $("bulk-save").disabled = true;
    $("bulk-read").disabled = true;
    let saved = 0;
    for (const entry of selected) {
      try {
        await saveOffer(entry.item);
        entry.input.disabled = true;
        entry.input.checked = false;
        saved++;
      } catch {
        /* leave checked for retry */
      }
    }
    $("bulk-read").disabled = false;
    $("bulk-save").disabled = saved === selected.length;
    bulkStatus.textContent =
      saved +
      " of " +
      selected.length +
      " selected offers saved." +
      (saved < selected.length ? " Unsaved offers remain selected." : "");
  });
  $("pair-account").addEventListener("click", async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: "capcar-pair-start",
      });
      if (!response?.ok) throw Error();
      $("account-status").textContent =
        "Approve the connection in the CapCar tab, then reopen the extension.";
    } catch {
      $("account-status").textContent =
        "Could not open CapCar. Use the connection code below instead.";
    }
  });
  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area === "local" && changes.capcarClipperToken?.newValue)
      void initAccount();
  });
  window.capcarShopping = {
    details,
    directLinks,
    offerActions,
    lensIntent,
    remember,
    quickFitment,
    maybeCompare,
    partNumber: capcarPartNumber,
  };
})();
