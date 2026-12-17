# Account navigation

Verify that logged-out users can reach the sign-in form and preserve their destination while switching to registration.

## Sub-features

- Login form and password-reset entry point.
- Marketplace research continuation through registration.

## How to get to it (user POV)

Open `/login` or use the sign-in link on Marketplace’s **Research & drafts** view.

## Driving it with a browser

Preconditions are a verified local instance and a signed-out browser.

1. Open `/login` and locate **Email**, **Password** and **Forgot password?**. Confirm the password-reset link targets `/forgot-password`.
2. Open `/login?next=%2Fmarketplace%3Fview%3Dresearch`. Follow the registration link and confirm that the decoded `next` query parameter equals `/marketplace?view=research`.

## Gotchas

- An environment without Supabase can show the form but disables sign-in. Verify submitting credentials and destination after sign-in only with an isolated configured test project.
