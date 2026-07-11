# Implementation status

## Current milestone

P0 developer preview implementation complete locally; GitHub publication pending authentication

## In progress

- No implementation item is open. Repository creation and push remain blocked by GitHub CLI authentication.

## Completed

- [x] Product brief and 5,237-line implementation specification reviewed
- [x] ADR-001 through ADR-017 recorded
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
- [x] NP-010 MV3 service worker, content script, popup, offscreen document, and strict extension CSP
- [x] NP-011 Adapter interface, dynamic synthetic fixture, isolated anchor, and duplicate prevention
- [x] NP-012 Conservative ChatGPT citation adapter with fixture coverage and fail-quiet selector handling
- [x] NP-013 Typed extension IndexedDB vault, bounded retention, metadata compaction, persistence, and deletion
- [x] NP-014 Per-origin optional host onboarding in a dedicated user-gesture permission page
- [x] NP-020 Credential-free bounded fetch coordinator with HTTPS/private-target/redirect/concurrency guards
- [x] NP-021 Detached offscreen HTML/plain-text extraction with active-element removal and bounded blocks
- [x] NP-024 Keyboard-accessible Source Watch baseline, recheck, diff summary, time, and disclaimer UI
- [x] Side-effect-free rate-limited public status reads and startup/six-hour observation retention
- [x] Repository-wide privacy/security gates, immutable CI action references, dependency review, and extension release checksums
- [x] Hardened Docker Compose profile, internal API/database network, non-root app containers, migration bootstrap, and operations runbook
- [x] Repository-grounded threat model and security review with explicit residual risks and reassessment triggers
- [x] Comprehensive quick-start, architecture, security, development, deployment, and contribution README

## Blocked

- GitHub CLI authentication for `o-henry` is currently invalid. This does not block local implementation or atomic commits, but repository creation and push require re-authentication.

## Known limitations

- “NowProof” name availability has not been verified.
- P0 is a developer preview, not a production availability or safety service.
- Docker and `psql` are not installed in the current environment, so the PostgreSQL smoke suite is committed for CI but was skipped locally. In-memory API integration coverage passed; no local PostgreSQL pass is claimed.
- The ChatGPT adapter is covered by semantic DOM fixtures but has not been tested against a signed-in live ChatGPT session; current-site compatibility is not claimed.
- Browser code rejects private hostnames and literal private IPs, but cannot independently prove the DNS resolution of a public hostname before fetch. Source requests remain user-selected, exact-origin permissioned, client-side, credential-free, and bounded.

## Last verification

- `pnpm format:check`: pass
- `pnpm lint`: pass
- `pnpm --filter @nowproof/protocol typecheck`: pass
- `pnpm --filter @nowproof/protocol test`: 19 passed
- `pnpm --filter @nowproof/source-fingerprint test`: 9 passed
- `pnpm --filter @nowproof/source-diff test`: 23 passed
- `pnpm --filter @nowproof/probe-engine test`: 23 passed
- `pnpm --filter @nowproof/aggregation test`: 22 passed
- `pnpm --filter @nowproof/api test`: 16 passed, PostgreSQL smoke 1 skipped without `DATABASE_URL`
- `pnpm --filter @nowproof/web test`: 7 passed
- `pnpm --filter @nowproof/extension test`: 33 passed across adapters, extraction, fetch policy, permissions, retention, deletion, and UI
- `pnpm test`: 152 passed, PostgreSQL smoke 1 skipped without `DATABASE_URL`
- `pnpm test:e2e`: 2 Chromium flows passed, including axe serious/critical violations = 0
- `pnpm verify`: pass, including format, typecheck, lint, tests, registries, privacy/security gates, production build, and release manifest
- `pnpm verify:privacy`: 6 forbidden data classes plus storage stripping, extension permission, and PWA cache checks passed
- `pnpm verify:security`: 120 production files, API/deployment boundaries, and 14 immutable CI action references passed
- `pnpm audit --audit-level high`: no known vulnerabilities reported
- Extension release manifest: 17 SHA-256 checksums, no permission additions or removals
- Compose YAML syntax and production API deploy-package shape: pass; Docker runtime smoke remains CI-only
- Production web bundle: 237.47 kB JavaScript / 74.79 kB gzip; no development runtime in the artifact
- Extension bundles: service worker 74.5 kB, content script 68.2 kB, fixture script 67.5 kB, permissions 3.9 kB, popup 3.3 kB, offscreen extractor 1.8 kB
- Manual Chromium: 1440px and 390px checked, horizontal overflow false, clean production console, opt-in off POST count 0, opt-in on POST count 1, retraction passed
- Manual Chrome for Testing: unpacked MV3 load passed; installed access is only `offscreen` plus `https://chatgpt.com/*`; public citation access was absent before consent, narrowed to `https://example.com/*`, and produced one local baseline
- Manual extension local-vault check: no raw answer/excerpt field, unchanged records stored with zero blocks, baseline remained full, and two-step deletion left 0 watches / 0 snapshots
- Manual extension UI: desktop, 390px, 384px popup, and permission page had no horizontal overflow; inspected extension pages had 0 console errors/warnings
- `pnpm validate:registries`: 1 service recipe, 1 witness schema, and 5 physical assets passed
- `pnpm typecheck`: pass
- `pnpm build`: pass
