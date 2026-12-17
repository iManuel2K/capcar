---
name: verify-capcar
description: Verify CapCar web flows in a running local browser. Use for feature smoke checks, regression evidence, keyboard and locale checks, or proof that a user-facing change works.
---

# Verify CapCar

## Launch

Run from the checkout under review. Use a disposable browser profile. For anonymous features, use a checkout without a configured Supabase project. For signed-in checks, use an isolated test project with the relevant migrations and a dedicated test identity.

```bash
pnpm install --frozen-lockfile
mkdir -p artifacts/verify-capcar
NEXT_TELEMETRY_DISABLED=1 COMMIT_REF="$(git rev-parse HEAD)" \
  pnpm dev --hostname 127.0.0.1 --port 3107 2>&1 | tee artifacts/verify-capcar/server.log
```

Keep the server in a dedicated terminal. Choose an unused port for each run and use that port in subsequent checks. If another checkout owns the port, choose a new one. `next dev` may generate a Next.js guidance block in `AGENTS.md`. Inspect that diff before staging your changes.

## Doctor

Run this in the same execution environment as the server. Check that the response shows `status: ok`, `service: capcar-web` and the commit you passed as `COMMIT_REF`. Open the mapped starting route and confirm its first control is usable before driving the flow.

```bash
curl --fail --silent --show-error http://127.0.0.1:3107/health
```

## Drive

Read [the feature map](features/README.md) and follow one of its journeys. Drive the real route with a local browser or browser automation. Prefer accessible link, heading and control names. Use `pnpm exec vitest run <matching-test-path>` as supporting proof where relevant. `pnpm smoke` includes deployment readiness and requires the services configured for that check.

## Evidence

Save a short action and result log under `artifacts/verify-capcar/` along with the health response. For a layout or interaction change, capture the resulting browser state with a screenshot or accessibility snapshot. Check the real side effect when applicable. For example, compare a downloaded ZIP with the corresponding file in `public/extensions/`. Record viewport, locale, checks that ran and any preconditions that blocked a journey. Use disposable test data and exclude private account information from evidence.

## Cleanup

Close the browser profile and stop the server you started with Ctrl+C in its terminal. Keep the evidence directory and confirm the files still exist. Review `git status --short` for unexpected generated changes.
