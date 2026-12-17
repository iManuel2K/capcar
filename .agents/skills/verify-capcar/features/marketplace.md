# Marketplace

Browse Marketplace tools, download Offer Clipper from Saved Offers and open the private research library.

## Sub-features

- Saved Offers and Research & drafts navigation.
- Offer Clipper beta and optional developer preview downloads.
- Guest continuation from research to sign-in.

## How to get to it (user POV)

Open `/marketplace` and use the Marketplace navigation. `/marketplace?view=saved` and `/marketplace?view=research` are direct entry points.

## Driving it with a browser

Preconditions are a verified local instance and a signed-out browser with downloads enabled.

1. Activate **Saved offers** with Enter. Confirm the URL ends in `?view=saved` and the link exposes `aria-current="page"`.
2. Activate **Download Offer Clipper**. Compare the downloaded `capcar-offer-clipper.zip` with `public/extensions/capcar-offer-clipper.zip`.
3. Focus **Installation and developer preview** and press Space. Confirm the instructions and preview download appear with focus visible. Activate the preview and compare its ZIP with `public/extensions/capcar-offer-clipper-v3-preview.zip`.
4. Activate **Research & drafts**. Confirm that it becomes the current link and that **Sign in to see your wishlist and build drafts** targets `/login?next=%2Fmarketplace%3Fview%3Dresearch`.
5. To verify responsive navigation and translation, repeat the research route in all supported locales (`en`, `de`, `el`, `sq`, `ja`) and inspect at widths of 320, 768 and 1440 pixels. Use the language selector or set the disposable profile’s `capcar_locale` cookie. Look for clipped labels and controls that overflow the navigation grid.

## Gotchas

- The community listing feed needs configured Supabase access. The navigation and ZIP checks use local assets and work without it.
- The developer preview requires a compatible backend after installation. Downloading its ZIP verifies the file delivery step.
