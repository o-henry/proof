# Contributing to NowProof

Thank you for helping build careful infrastructure for time-sensitive observations.

## Before opening a change

Read `docs/PRODUCT_SPEC.md`, `docs/SECURITY_BASELINE.md`, `docs/DESIGN.md`, and `docs/DECISIONS.md`. P0 deliberately excludes accounts, photos, free-text witness reports, automatic crawling, background network scanning, arbitrary server-side URL fetching, and truth scores. Open an RFC issue before changing the protocol meaning, aggregation threshold, privacy policy, or extension permissions.

## Development

Requirements: Node.js 24 LTS, pnpm 10.33.0, and Docker for the persistent API stack.

```bash
pnpm install --frozen-lockfile
pnpm verify
pnpm test:integration
pnpm test:e2e
```

Add or update fixtures before changing extraction or aggregation behavior. Every security boundary needs a rejecting test. User-facing states must include uncertainty, observation time, and expiry where applicable.

## Pull requests

- Keep one logical change per pull request.
- Reference the `NP-*` ticket or explain the equivalent scope.
- Describe privacy, security, accessibility, and migration impact.
- Include screenshots for UI changes at desktop and narrow widths.
- Do not include real AI conversations, private URLs, exact locations, IP addresses, secrets, or production access tokens in fixtures.

## Registries

Service recipe and physical-asset contributions require a public-source rationale, bounded probe budget or geofence rationale, duplicate checks, and all registry validation tests. P0 accepts synthetic witness assets only.

By participating, you agree to follow `CODE_OF_CONDUCT.md`.
