const button = document.querySelector("#review");
const status = document.querySelector("#status");
button.addEventListener("click", async () => {
  button.disabled = true;
  status.textContent = "";
  try {
    const [tab] = await chrome.tabs.query({ currentWindow: true, active: true });
    const listing = new URL(tab?.url);
    if (listing.protocol !== "https:" || listing.username || listing.password || listing.href.length > 2048)
      throw new Error("Open an HTTPS listing first.");
    // Send only the link. Retain the eBay variant selector and drop other query
    // and fragment values, which can include tracking or private session data.
    const variant = listing.searchParams.get("var");
    listing.search = "";
    listing.hash = "";
    if (/^(www\.)?ebay\.(de|com|co\.uk|fr|it|es|at|nl|be)$/.test(listing.hostname) && variant && /^\d{1,20}$/.test(variant))
      listing.searchParams.set("var", variant);
    const target = new URL("https://capcar.dev/marketplace?view=saved");
    target.hash = new URLSearchParams({ offer: listing.href }).toString();
    await chrome.tabs.create({ url: target.href });
    window.close();
  } catch {
    status.textContent = "Could not open CapCar. Open an HTTPS listing and try again.";
    button.disabled = false;
  }
});
