# NowProof product specification

Status: P0 developer preview implementation profile

Source brief: `NowProof 상세 제품·시스템 설계서 v1.0` (2026-07-10)

Reviewed: 2026-07-11

## Product definition

NowProof is a local-first evidence layer that records time-sensitive observations with an observed time, scope, evidence, provenance, uncertainty, and expiry. It does not decide whether an AI answer is true, declare an outage as official, or guarantee physical accessibility or safety.

The P0 vertical slice joins three lanes through one observation protocol:

1. **Source Watch** records a local baseline for cited public sources and classifies deterministic changes.
2. **Network Check** runs a user-triggered local reachability probe and, only after opt-in, compares a minimal aggregate observation.
3. **Nearby Witness** accepts structured, expiring elevator-state reports for five pre-registered demo assets.

## Non-negotiable principles

- Local before shared; manual before automatic; `unknown` before unsupported certainty.
- No AI or LLM API in the core path.
- No AI conversation body, source-page body, exact IP, or exact user location in the server database.
- No arbitrary server-side URL fetch.
- Sharing is off by default and shows the exact payload before transmission.
- `changed` does not mean false, `failure` does not mean down, and one witness does not mean confirmed.
- Every live result shows observation time and expiry.

## P0 scope

- TypeScript/pnpm monorepo on Node.js 24 LTS.
- Chrome Manifest V3 extension with a synthetic adapter and a constrained ChatGPT adapter.
- Source extraction, SHA-256 fingerprints, deterministic block diff, and a local vault.
- Safe, three-attempt browser probes and one reviewed demo service recipe.
- Fastify API with PostgreSQL/Drizzle production storage and isolated in-memory test/demo storage.
- Five synthetic accessibility assets and structured witness reports with 30-minute TTL.
- React PWA, Korean and English interface copy, privacy controls, export/delete flows.
- Unit, contract, integration, E2E, privacy, security, accessibility, and build checks.
- Docker Compose self-hosting and unpacked extension artifacts.

## Explicitly outside P0

- Accounts, photos, free-text public reports, automatic crawling, background network scanning.
- Native mobile/desktop agents, DNS/TCP/TLS stage diagnosis, MapLibre, public profile/reputation.
- Production ASN enrichment, strong sybil resistance, public per-observation feeds, signed envelopes.

## Release acceptance

- Five-source recheck is concurrency-limited to three and targets completion within 15 seconds on a normal connection.
- Noise-only fixtures never become `meaningful_change`; policy text/number changes do.
- Private, loopback, link-local, credential-bearing, and unsafe-scheme targets are rejected.
- Opt-in off produces no observation-ingest request.
- Two independent witness reports can corroborate; conflicting and expired states remain explicit.
- No forbidden data appears in schemas, persisted server rows, logs, or shared request fixtures.
- `format:check`, `lint`, `typecheck`, unit, integration, E2E, registry, privacy, and build checks pass before release.

## Working-title notice

“NowProof” is a working title. Domain, package-name, and trademark availability have not been verified. The repository must not claim otherwise.
