# CapCar beta launch runbook

## Included scope

- Conflict-aware, event-driven Supabase garage synchronization
- Vehicle Passport export, print/PDF and revocable public sharing
- Budget, cost, wishlist, maintenance and diagnostic records
- Filterable specialist directory and beta install-stamp workflow
- Authenticated and rate-limited product APIs
- Account data export, cloud-data deletion and account deletion
- Public privacy, terms and imprint routes backed by deployment configuration
- Restricted service-worker caching, security headers, health checks and release smoke tests

## 1. Apply the database changes

Use the Supabase migration workflow for the CapCar project and apply every
unrecorded file in `supabase/migrations` in filename order. Do not rely on a
copied migration list in this document: the repository directory is the source
of truth as the beta evolves.

Do not paste service-role or database credentials into the browser application.
After applying migrations, run the read-only readiness checks documented beside
the relevant feature before changing or replaying any migration.

## 2. Configure authentication

In Supabase Authentication → URL Configuration:

- Site URL: `https://capcar.dev`
- Redirect URL: `https://capcar.dev/auth/callback`
- Local redirect URL: `http://localhost:3000/auth/callback`

Keep email confirmation enabled for the beta. Test registration, callback handling, password reset and sign-out with a new address before inviting testers.

## 3. Configure Netlify

Set these Production environment variables:

```text
NEXT_PUBLIC_APP_URL=https://capcar.dev
NEXT_PUBLIC_SITE_URL=https://capcar.dev
NEXT_PUBLIC_DEPLOYMENT_ENV=production
NEXT_PUBLIC_SUPABASE_URL=<public Supabase project URL>
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<browser-safe publishable key>
NEXT_PUBLIC_LEGAL_OPERATOR=<legal operator name>
NEXT_PUBLIC_LEGAL_ADDRESS=<service/postal address>
NEXT_PUBLIC_PRIVACY_CONTACT=<privacy email address>
CAPCAR_EBAY_MODE=live
CAPCAR_EBAY_CLIENT_ID=<eBay App ID>
CAPCAR_EBAY_CLIENT_SECRET=<eBay Cert ID>
CAPCAR_EBAY_CAMPAIGN_ID=<optional numeric campaign ID>
```

Add provider variables only for integrations you activate. Never add a Supabase secret or service-role key to a `NEXT_PUBLIC_` variable or commit it to the repository.

Before deploying, run the environment-only production gate in a shell where the Netlify values are available:

```powershell
pnpm.cmd preflight:production
```

The gate validates required legal and Supabase configuration, HTTPS URLs, live eBay credentials, numeric campaign IDs and accidental `NEXT_PUBLIC_` secret names. It reports variable names only, never their values.

## 4. Validate before deployment

```powershell
Set-Location "E:\capcar"
pnpm.cmd format:check
pnpm.cmd lint
pnpm.cmd typecheck
pnpm.cmd test
pnpm.cmd build
```

## 5. Deploy and run the automated smoke test

After Netlify reports a successful production deploy:

```powershell
Set-Location "E:\capcar"
pnpm.cmd smoke:production -- https://capcar.dev
```

This checks public pages, security headers, health status, provider-status redaction, missing Passport handling and the signed-out garage redirect.

## 6. Manual beta acceptance

Use two accounts and a private browser window:

1. Register, confirm email, reset the password and sign back in.
2. Add a vehicle plus maintenance, expense, wishlist and diagnostic records.
3. Open the same record in two browser profiles. Go offline in one, edit its mileage, and change its nickname online in the other. Reconnect and verify that both values appear in a fresh profile. Repeat with both profiles editing the nickname. The later synced change should win and the reconnecting profile should show a conflict notice.
4. Sign in as the same user on another browser and verify the cloud garage appears.
5. Change the same field on both browsers. Confirm the last synced value appears in a fresh browser and the syncing browser shows a conflict notice.
6. Publish a Vehicle Passport, open it signed out, revoke it and confirm its URL returns 404.
7. Export account data and validate that malformed restore data is rejected without replacing the garage.
8. With a disposable account, test **Delete cloud garage data**, then test **Delete account**.
9. Confirm account A cannot query account B's snapshot or private Passport through the Supabase client.
10. Test the landing page, navigation and primary flows at 390 px and desktop width using keyboard-only navigation.
11. Upload noisy ELM327 text, CSV, JSON and BimmerLink samples; confirm the Inspector extracts only valid DTCs and nothing is stored before approval.
12. Search for a part without signing in, then verify the live result label, destination, shipping uncertainty and outbound affiliate disclosure.
13. Block Sketchfab with a privacy extension and confirm the static preview, explanation and retry action remain usable.
14. Print a public Passport to A4/PDF and confirm the photo, QR code, identity, inspection and insurance blocks do not clip or expose hidden Garage data.
15. Navigate the active vehicle tools and collection reel at 390 px using touch, keyboard and reduced-motion mode.

Record every acceptance result as **pass**, **blocked by configuration**, or **product defect**. Configuration blockers must not be disguised with demo results on a feature labelled live.

## Public launch target: December 19, 2026 (Berlin)

| By          | Required evidence                                                                                                                                                                                                                                                                         |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| December 15 | Two disposable accounts complete confirmation, password reset and sign-back-in. On a phone, create a vehicle and its first record, then verify the same record in a second browser.                                                                                                       |
| December 17 | Verify account isolation, offline and cross-device sync, Passport publish and revoke, export and restore, and deletion of a disposable account. Verify a German part-number search through compare and save to the garage. Record the result of the existing beta expansion checks below. |
| December 18 | Resolve failures and rerun affected journeys. Confirm the final legal pages and public pricing and beta copy with the site owner. Confirm the previous good Netlify deploy is available for rollback.                                                                                     |
| December 19 | Release after the checks pass. Verify the deployed commit and rerun the signed-out checks and mobile garage flow on the public URL. Roll back if sign-in, garage data access, or account privacy regresses.                                                                               |

Use the full commit SHA shown on the Netlify deploy:

```powershell
node scripts/capcar-smoke.mjs --production https://capcar.dev --expected-release=<full-commit-sha>
```

Record the browser, viewport, outcome, and any issue link for each manual check. The readiness endpoint confirms configuration, while the manual checks establish that people can use the configured services. Merchant feed approvals and new product features can continue after launch.

## December 18 launch decision

### Returning beta testers

- On December 14, production had three confirmed accounts and two cloud garages. A December 13 snapshot check showed one account with later-dated maintenance or build activity tied to a non-demo vehicle. The aggregate does not establish that the account belongs to an independent tester.
- Ask five independent beta testers to add or open their vehicle by December 15, return on a later day, and save a change to that same vehicle by December 17. An odometer edit or a saved maintenance update is enough.
- For each completed test, record a tester alias, the two dates in Berlin time, and the type of update. The tester should confirm seeing the updated value after reopening the vehicle. Keep account addresses, licence plates, VINs and screenshots with private details out of the evidence.
- Count each independent tester once. Keep disposable QA signups and owner testing separate from this count.

### Legal review

- Review the public Terms, Privacy Policy and Imprint in the deploy preview. Confirm the effective date before publishing. The changed copy records verified product behavior and still needs approval for public release.
- Verify the responsible operator, contact address and any applicable register or identification details. Use [DDG § 5](https://www.gesetze-im-internet.de/ddg/__5.html) to check which details apply.
- Check requests, retention, access and deletion for account and garage data, browser storage, public Passport links, Driving Review stills, optional Gmail and Calendar data, connected AI and analytics. Confirm vendor roles and agreements, international-transfer safeguards and the relevant supervisory authority. Check analytics consent and withdrawal in both languages against the [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng) and [TDDDG § 25](https://www.gesetze-im-internet.de/ttdsg/__25.html). The set of provider contracts and backup retention periods still needs factual confirmation.
- Review signup and the free core offer under [BGB § 312](https://www.gesetze-im-internet.de/bgb/__312.html) and [§ 327](https://www.gesetze-im-internet.de/bgb/__327.html). Decide whether CapCar needs withdrawal information or a [§ 356a BGB withdrawal function](https://www.gesetze-im-internet.de/bgb/__356a.html), and confirm the safety, sharing and user-upload terms.
- Record approval of the final wording and five tester confirmations before promoting the public launch candidate. Keep the approved legal revision and tester evidence with the launch decision.

### Vendor and retention evidence

| Area                       | Verified                                                                                                                                                                                                                                                                                                                                                                                                                                             | Still open for launch                                                                                                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase                   | The production project uses the Free plan in Ireland (`eu-west-1`). The vendor's Free plan has no managed daily backups. Auth, private files and the garage database are in the primary project region. [Regions](https://supabase.com/docs/guides/platform/regions) · [Backups](https://supabase.com/docs/guides/platform/backups) · [DPA](https://supabase.com/legal/customer-resources/data-processing-addendum)                                  | Confirm whether anyone keeps manual exports or separate backups, how long they are kept, and which signed or incorporated terms cover support access and transfers.                                                    |
| Netlify                    | The published server functions run in US East (Ohio). Netlify documents different customer-visible log histories by plan. [Function logs](https://docs.netlify.com/build/functions/logs/) · [DPA](https://www.netlify.com/pdf/netlify-dpa.pdf/)                                                                                                                                                                                                      | Confirm the exact function-log period for this team, any exported logs and the contract/transfer mechanism. Customer-visible log history and provider security-log retention are separate.                             |
| Transactional email        | The auth setup records Resend. A production signup test arrived through Amazon SES in `eu-west-1`, consistent with Resend's documented sending provider. Resend publishes 30-day email/log retention for its standard plans and describes US storage separately from the sending region. [Resend setup](docs/auth-email-setup.md) · [Subprocessors](https://resend.com/legal/subprocessors) · [Retention and transfers](https://resend.com/security) | Match the SMTP account, vendor plan and applicable DPA to the operator's dashboard before relying on a fixed retention number.                                                                                         |
| PostHog                    | Analytics is optional and uses US Cloud. The client disables automatic capture, session replay and person profiles. The browser identifier is separate from the login. [PostHog retention](https://posthog.com/docs/privacy/data-storage) · [PostHog DPA](https://posthog.com/dpa)                                                                                                                                                                   | Confirm the project's event retention setting, the executed vendor terms and a workable process for event-only erasure requests. PostHog documents event backups of about two weeks and delayed cleanup.               |
| AI, Google, parts and maps | AI requests go to a user-connected provider. Google disconnect removes the local connection and attempts to revoke the upstream token. eBay receives the live search fields or the selected image, and map tiles may be obtained from OpenFreeMap or OpenStreetMap. [eBay API terms](https://developer.ebay.com/join/api-license-agreement)                                                                                                          | Confirm the applicable provider/account terms, Google limited-use obligations, eBay usage and disclosures, and who handles any vendor-side retention or deletion request. Avoid a fixed AI-provider retention promise. |

The production database had three expired Trip Planner jobs, eight per-account rate-limit rows older than 30 days and one affiliate-click row older than 30 days at the review. Trip jobs have a one-hour access window and their successful or failed outcomes normally clear the original request and context. This candidate runs an hourly cleanup at minute 23 UTC for expired jobs and rate-limit rows more than 24 hours old. Current rate-limit windows are at most one hour. Verify the first scheduled job on the published release and check that expired-row counts fall. Netlify does not run the schedule on Deploy Previews. [Netlify Scheduled Functions](https://docs.netlify.com/build/functions/scheduled-functions/)

Account deletion cascades to temporary trip jobs and stored AI and Google connections. Garage-only deletion keeps the account and its connections. Confirm the need, lawful basis and retention period for affiliate-click records before selecting a deletion policy. Do not copy a provider's plan default into the notice until it matches the operator's actual settings.

### Consumer withdrawal decision

CapCar signup accepts terms online and the core offer currently takes no payment. Analytics is optional and uses a separate browser identifier. Tracked merchant links can record the merchant, item, time and signed-in account for referral attribution. Counsel should confirm which user-provided data is processed beyond providing the service or meeting legal requirements and whether the exclusion in § 312(1a), sentence 2 applies. If a statutory withdrawal right applies, verify the signup disclosures and instructions under § 312d and § 312g, the applicable period and exceptions, and the online function under § 356a. The function requires a clearly labelled entry point during the withdrawal period, a confirmation step, and an immediate timestamped acknowledgment on a durable medium. The account deletion and analytics consent controls serve different purposes. [BGB § 312](https://www.gesetze-im-internet.de/bgb/__312.html) · [§ 312g](https://www.gesetze-im-internet.de/bgb/__312g.html) · [§ 327](https://www.gesetze-im-internet.de/bgb/__327.html) · [§ 356a](https://www.gesetze-im-internet.de/bgb/__356a.html)

## Release strategy

### Private beta

- Invite 10–20 owners with different cars.
- Keep retailer, specialist, fitment and provider demo labels visible.
- Ask each tester to complete one real maintenance or build record.
- Monitor `/health`, Netlify function errors, Supabase authentication failures and rate-limit responses.
- Collect feedback on first-vehicle completion, sync trust, saved parts and Passport sharing.

### Beta expansion gate

Expand only after:

- the production smoke test and manual two-account isolation test pass;
- account creation, restore, deletion and garage conflict handling are reliable;
- public Passport links expose only the intended record and revoke immediately;
- users understand structured, conditional and unverified fitment data;
- legal operator details and privacy contact are real and counsel has reviewed the notices;
- at least five testers return to update the same vehicle record.

### Monetization gate

Affiliate tracking remains beta infrastructure. Activate commercial campaign IDs only after disclosure text, consent requirements and merchant terms are reviewed. Capcar Pro remains a teaser until users demonstrate demand for multiple vehicles, automated price monitoring or advanced exports.
