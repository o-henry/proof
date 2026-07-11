# Implementation status

## Current milestone

P0 developer preview

## In progress

- NP-010 Chrome MV3 extension shell and synthetic AI surface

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
- [x] NP-034 Public network evidence summary with sample and diversity gates
- [x] NP-032 Fastify observation API, strict CORS/security headers, idempotency, and retraction
- [x] NP-041 PostgreSQL/Drizzle repository, checksum migrations, registry seed, and CI smoke suite
- [x] NP-043 Five explicitly synthetic assets and the structured elevator witness registry
- [x] NP-050 Responsive Korean/English PWA evidence ledger and network/witness views
- [x] NP-051 Client-only geofence, exact payload preview, default-off sharing, and witness submission
- [x] NP-052 IndexedDB settings/deletion receipts, safe export, ID rotation, local deletion, and retraction
- [x] NP-053 Static-only PWA service worker, strict production CSP, and 390px/1440px responsive layouts

## Blocked

- GitHub CLI authentication for `o-henry` is currently invalid. This does not block local implementation or atomic commits, but repository creation and push require re-authentication.

## Known limitations

- “NowProof” name availability has not been verified.
- P0 is a developer preview, not a production availability or safety service.
- Docker and `psql` are not installed in the current environment, so the PostgreSQL smoke suite is committed for CI but was skipped locally. In-memory API integration coverage passed; no local PostgreSQL pass is claimed.

## Last verification

- `pnpm format:check`: pass
- `pnpm lint`: pass
- `pnpm --filter @nowproof/protocol typecheck`: pass
- `pnpm --filter @nowproof/protocol test`: 19 passed
- `pnpm --filter @nowproof/source-fingerprint test`: 9 passed
- `pnpm --filter @nowproof/source-diff test`: 23 passed
- `pnpm --filter @nowproof/probe-engine test`: 23 passed
- `pnpm --filter @nowproof/aggregation test`: 22 passed
- `pnpm --filter @nowproof/api test`: 14 passed, PostgreSQL smoke 1 skipped without `DATABASE_URL`
- `pnpm --filter @nowproof/web test`: 7 passed
- `pnpm test:e2e`: 2 Chromium flows passed, including axe serious/critical violations = 0
- Production web bundle: 237.36 kB JavaScript / 74.74 kB gzip; no development runtime in the artifact
- Manual Chromium: 1440px and 390px checked, horizontal overflow false, clean production console, opt-in off POST count 0, opt-in on POST count 1, retraction passed
- `pnpm validate:registries`: 1 service recipe, 1 witness schema, and 5 physical assets passed
- `pnpm typecheck`: pass
- `pnpm build`: pass
