# Offer Clipper shopping assistant — release candidate

## Features

- Chrome/Edge Manifest V3, popup plus side panel (requires browser support for sidePanel.open), independent search, eBay API thumbnails with no referrer, public active-tab capture only.
- Account pairing: 30-day opaque scope-limited code, optional garage and connected-AI grants, revoke/rotate. Existing codes are offer-only.
- Garage: minimal synchronized vehicle and planned build summaries; provider fitment requires an exact part number and explicit request. No inferred fitment. Build quotes are staged in an owner's account and confirmed in the existing GarageAccountBoundary, deliberately not written directly into a stale garage snapshot. Selecting a complete quote in Build Planner updates the estimated budget.
- Persistent last 30 changed item prices, item-price targets, optional exact eBay watch (10/account, queue of 8 checks per six-hour worker run); manual targets for other retailers; optional local browser notification permission. Schedule is best effort, not guaranteed every six hours for every listing. Website allows stopping a watch or removing the offer.
- Parts Lens: eBay visual search and optional Google Lens one-click image handoff from the crop editor or CapCar Marketplace, with manual copy/download fallback if Google changes its interface or permission is denied.
- Rules-based buying checks plus explicit connected AI review using the user's provider (10 per day, one per minute); unknown fitment, shipping, taxes and import fees remain unknown. No automatic purchasing.

## Retailer source expansion

eBay Browse API is the existing authorized live source. The existing partner JSON adapters can ingest up to three authorized feeds via server-only CAPCAR_RETAIL_PARTNER_FEEDS, with provider name, endpoint and API key; see src/features/retail/partner-retail-provider.ts for the exact supported contract. Never configure a feed without documented permission, and never send keys to the extension. No arbitrary scraping. Amazon Creators API requires an accepted Associates account and region-specific credentials; see https://affiliate-program.amazon.com/creatorsapi/docs/en-us/onboarding/register-for-creators-api. Other marketplace feeds remain pending until a provider confirms authorized pricing/search use. Their user-triggered public page capture is separate.

## Store submission gate

The website zip is an unpacked desktop beta. Do not label an unapproved listing as live on either store. Chrome Web Store needs enrolled publisher and review; Microsoft Edge Add-ons needs a registered Partner Center developer, free registration and review. Store package is public/extensions/capcar-offer-clipper.zip. Use current icon-128.png and browser-extension/store-assets/edge-logo-300.png for Edge. A separate chrome-promo-440x280.png promotional tile is in the same directory (not a screenshot). Capture a real screenshot in installed Chrome/Edge (no account code/private details); Chrome requires a real screenshot at 1280x800 or 640x400. Use updated privacy policy at https://capcar.dev/extensions/offer-clipper-privacy.html.

## Permission justifications

activeTab + scripting: temporary user-triggered public listing metadata capture. storage: stores scoped CapCar code and local notification settings. sidePanel: persistent shopping UI, no new website access. alarms: poll CapCar account alerts only if explicitly enabled. notifications: optional user-granted notification permission. host_permissions: CapCar origin only, scoped account API. Optional www.google.com host permission: user-initiated selected-image handoff to the visible Google Images upload control on a newly opened tab; no background browsing or remote code. A narrowly scoped CapCar-origin content script activates the Marketplace Google Lens button only on a trusted click, reads only the selected preview, and supports client-side navigation; no broader host permission.

## Submission description

CapCar Offer Clipper helps automotive enthusiasts capture and save public offers, compare available authorized retailer results and recorded observations, check recorded costs, and organize offers with their vehicle and planned build. Account pairing is optional. Automatic price checks are limited to supported exact eBay offers. Fitment and AI guidance depend on authorized evidence and connected provider availability; always verify before buying.
