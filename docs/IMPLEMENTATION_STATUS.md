# Implementation status

## Current milestone

P0 developer preview

## In progress

- NP-032 Minimal observation API and persistent repository

## Completed

- [x] Product brief and 5,237-line implementation specification reviewed
- [x] ADR-001 through ADR-010 recorded
- [x] Architecture, design, and security contracts recorded
- [x] NP-001 Monorepo bootstrap, runtime/tool pins, CI, and OSS policy baseline
- [x] NP-002 Observation Protocol runtime schema and exported JSON Schema
- [x] NP-003 Shared error codes, TTL, privacy, visibility, and URL safety policies
- [x] NP-022 SHA-256 block/content/structure fingerprint engine
- [x] NP-023 Deterministic diff, citation-anchor tracking, and 22 golden scenarios
- [x] NP-030 Versioned HTTPS-only service recipe schema and registry validator
- [x] NP-031 Three-attempt browser probe, redirect/private-target guards, byte cap, and local-only origin fallback
- [x] NP-033 Recency-weighted network scopes with Beta posterior and diversity gates
- [x] NP-044 Witness independence, corroboration, conflict, official lane, and expiry

## Blocked

- GitHub CLI authentication for `o-henry` is currently invalid. This does not block local implementation or atomic commits, but repository creation and push require re-authentication.

## Known limitations

- “NowProof” name availability has not been verified.
- P0 is a developer preview, not a production availability or safety service.

## Last verification

- `pnpm format:check`: pass
- `pnpm lint`: pass
- `pnpm --filter @nowproof/protocol typecheck`: pass
- `pnpm --filter @nowproof/protocol test`: 19 passed
- `pnpm --filter @nowproof/source-fingerprint test`: 9 passed
- `pnpm --filter @nowproof/source-diff test`: 23 passed
- `pnpm --filter @nowproof/probe-engine test`: 23 passed
- `pnpm --filter @nowproof/aggregation test`: 19 passed
- `pnpm validate:registries`: 1 service recipe passed
- `pnpm typecheck`: pass
- `pnpm build`: pass
