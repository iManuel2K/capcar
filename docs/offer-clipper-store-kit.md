# Offer Clipper 2.0.3 — store release checklist and privacy/permissions review

Review date: 6 December 2026. Scope: stable release candidate 2.0.3; 3.0.3 remains an explicitly separate developer preview. This is a technical product review, not a legal certification or a guarantee of store acceptance.

## Single purpose and user data

**Single purpose:** help automotive shoppers identify parts from selected images/video frames, find and compare offers, and optionally save those offers to a private CapCar account. Vehicle fitment, budget/build queue and watches support the same shopping workflow. The extension must not be submitted as a generic all-purpose image search or an automated scraper.

- No account is required to start the quick guide or use Google Lens handoff. Private saved offers and connected AI/retailer workflows require the appropriate connection and provider scope.
- On-device: optional history (last 30 text/actions), named wishlist, site exclusions, auto-compare choice, alert preference, Garage visibility and quick-tour completion. A scoped 30-day connection code is stored in extension storage, never in public URLs; worker restricts local storage to trusted extension contexts. Uninstalling the extension does not delete account offers or server-side watches.
- Website content: title, explicit public listing metadata, selected text/search phrases, and selected image/video frames. No automated uploads or background page capture. Crops stay local until an explicit search. Selected images may be sent to Google or through CapCar to eBay or a connected AI provider, depending on the selected action. Provider terms/retention apply. Avoid sending plates, faces or private data.
- Account data: selected private offer observations, optional watch configuration, limited garage identity/build summaries only when scope granted, plus 3.0 preview private research only after research scope approval. Show Garage is a local display preference, not a security scope.
- Production API routes use scoped account access; unauthenticated research/catalog rejected in the prior production smoke test. The existing research migration was applied previously; no database migration is needed for this release.
- User controls: revoke connection, disable/clear history, remove named wishes, stop server watches in Saved Offers, revoke optional site grants and notifications in browser settings. Public privacy URL: https://capcar.dev/extensions/offer-clipper-privacy.html (deploy updated notice before store submission). A matching in-package privacy page is included.
- No remote executable scripts, inline event handlers, payment/card handling, or extension analytics/advertising SDK. Third-party provider credentials stay on the backend.

## Permission justification for both store forms

| Permission | Required? | Specific reason |
|---|---|---|
| activeTab | Yes | User-initiated listing metadata, visible tab and full-page capture where permitted. |
| scripting | Yes | Execute reviewed bundled extraction and optional Lens scripts; register/unregister site-specific overlays. |
| storage | Yes | Local settings and scoped account token, optional local history, session-only handoffs. |
| sidePanel | Yes | Keep shopping and Lens available as an extension side panel. |
| alarms | Yes | Optional desktop price-alert polling, scheduled only after explicitly enabled. |
| contextMenus | Yes | Native Search image with CapCar Lens action on HTTPS image targets. |
| https://capcar.dev/* | Yes | Scoped CapCar API, marketplace Lens handoff and account pairing on first-party origin. |
| notifications | Optional | Desktop price alert opt-in. |
| https://*/* | Optional | Request the exact site/image origin or Google origin when needed; wildcard grant only on the separately labeled all-sites action. No wildcard mandatory host permission. |

No tabs, webRequest, cookies, history, clipboardRead, unlimitedStorage, downloads, nativeMessaging or externally_connectable permissions. MV3 defaults restrict executable code to the package. Each broad optional grant is a user decision; the narrower individual-site mode and manual capture remain available. Reviewer should test decline/revoke and confirm the current store's permission warnings before submission.

## Store listing copy (English)

**Name:** CapCar Offer Clipper  
**Short description:** Capture, compare and save automotive offers, and identify parts from selected images with your connected AI.  
**Category:** Shopping

**Long description**

Find the parts that fit your next project. CapCar Offer Clipper helps you compare automotive listings and research parts while browsing.

- Open a car-part listing to read available public prices and find similar offers.
- Select an image or a paused video frame to search with Google Lens, eBay image search, or your connected AI where available.
- Save offers privately with a connected CapCar account, review price observations and set optional targets.
- Keep Shopping and Lens simple. Enable Garage tools in Settings only when you want vehicle fitment or build planning.

The extension offers optional site-specific Lens buttons and a separately chosen all-sites mode. It never uploads images merely because you hover. Retailer results and AI suggestions do not guarantee compatibility, availability, or checkout price. Connected providers and account features may require an account or provider allowance.

**Privacy URL:** https://capcar.dev/extensions/offer-clipper-privacy.html  
**Support:** https://capcar.dev (contact via legal notice / imprint).  
**Test instructions:** Install the 2.0.3 RC. Open the toolbar, skip or finish the 3-step quick guide. On a permitted public listing use Refresh/Find similar. On a permitted image use right-click Lens or choose Lens → Other capture methods → Photo or video. For connected features, use a reviewer-owned CapCar account and Settings → Connect with CapCar. Do not share private connection codes in store submissions. Confirm optional permission denial and revocation, and Garage toggle both ways.

## Asset and submission checklist

- 128×128 PNG Chrome icon; 300×300 PNG Edge logo; 440×280 small tile; 1400×560 marquee tile.
- Use 1280×800 screenshots of the actual release interface; any example listing or selected media is fictional and clearly labeled. Do not imply provider results or signed-in features were verified by screenshot examples.
- Chrome Web Store: upload RC ZIP; listing, privacy disclosures and permission justifications; icon and at least one screenshot. Microsoft Edge Add-ons: upload RC ZIP, logo and listing assets, privacy info. Submit only after final real-device sanity check and updated public privacy notice is deployed.
- Official sources reviewed: https://developer.chrome.com/docs/webstore/images ; https://developer.chrome.com/docs/webstore/cws-dashboard-listing ; https://developer.chrome.com/docs/webstore/program-policies/policies ; https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension ; https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies

Store publication, account enrollment and production deployment are separate operations, not performed by this release preparation.
