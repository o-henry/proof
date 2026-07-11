# NowProof

[![CI](https://github.com/o-henry/proof/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/o-henry/proof/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-24.x-339933?logo=node.js&logoColor=white)](./package.json)
[![pnpm](https://img.shields.io/badge/pnpm-10.33.0-F69220?logo=pnpm&logoColor=white)](./package.json)
[![Status](https://img.shields.io/badge/status-developer_preview-6B7280)](./docs/IMPLEMENTATION_STATUS.md)

**Local-first, expiring evidence for time-sensitive digital and physical observations.**

NowProof helps a person recheck cited public sources, run a bounded service probe, or share a structured nearby witness report without turning private conversation text, source text, exact coordinates, or raw IP addresses into server data.

> [!WARNING]
> NowProof is a P0 developer preview—not a truth oracle, official availability monitor, or safety system. The checked-in service and physical-asset registries are synthetic/demo-only. The ChatGPT adapter has fixture coverage but has not been verified in a signed-in live ChatGPT session. “NowProof” name availability has not been verified.

## Why NowProof

Digital answers and physical conditions age quickly. A citation can change after an AI response is generated; a service can be reachable from one network and fail from another; an elevator report can become stale in minutes. Most products flatten these different situations into a permanent binary claim.

NowProof uses a narrower model:

- evidence has a capture time and expiry;
- local source text stays on the user's device;
- shared observations are structured, minimal, and opt-in;
- weak, conflicting, or sparse evidence stays visibly weak;
- the API accepts observations but never fetches arbitrary submitted URLs;
- every public status is observational evidence, not an official or safety guarantee.

## What works today

| Surface                | P0 capability                                                                                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome MV3 extension   | Detect supported citations, request exact source-origin permission from a visible click, save a local baseline, recheck, classify change, and delete locally         |
| Network evidence       | Run a user-triggered, three-attempt, reviewed endpoint probe with redirect/private-target/body/time bounds and aggregate only minimal outcomes                       |
| Responsive PWA         | Show expiring network/witness evidence in Korean or English, preview the exact outbound payload, and keep sharing off by default                                     |
| Physical witness       | Reduce one-shot device location to an accuracy bucket, submit one of three registered states, corroborate independent reports, and expose conflicts                  |
| Public API             | Validate versioned envelopes, bind them to registries, hash deduplication identifiers, support client-held-token retraction, expire and prune evidence               |
| Self-hosted stack      | Serve the PWA through a hardened Nginx edge, keep API/PostgreSQL internal, run checksum migrations, and fail closed on missing production configuration              |
| Release/security gates | Scan privacy and unsafe-code invariants, pin CI actions, review dependencies, define PostgreSQL/Compose smoke jobs, and generate extension checksums/permission diff |

## Trust and privacy model

The extension's Source Watch path is local-first. Fetched source HTML is parsed in a detached offscreen document, reduced to bounded normalized text blocks, and stored in IndexedDB under a bounded retention policy. It is never inserted back as HTML.

Shared network and witness observations may contain structured outcomes, coarse network scope or an asset ID, an accuracy bucket, timestamps, expiry, and software metadata. They cannot contain conversation/page text, exact IP/location, free text, or media. Raw installation IDs and nonces are transformed for deduplication and stripped before persistence; database constraints enforce the same rule. A raw deletion token is stored only on the client and sent only when that client requests retraction.

The transport may read a client address transiently for rate limiting. The application and bundled proxy do not log or persist it. Full assumptions, abuse paths, and residual risks are in the [threat model](./docs/THREAT_MODEL.md) and [security review](./docs/SECURITY_AUDIT.md).

## Architecture

```mermaid
flowchart LR
  AI["Supported AI page"] --> EXT["MV3 extension"]
  SOURCE["Public HTTPS source"] -->|"exact-origin permission"| EXT
  EXT --> LOCAL["Local IndexedDB vault"]
  EXT -. "opt-in minimal probe" .-> EDGE["Nginx / TLS edge"]
  USER["PWA + one-shot geolocation"] -. "opt-in witness" .-> EDGE
  EDGE --> API["Fastify API"]
  API --> DB[("PostgreSQL")]
  REG["Versioned registries"] --> API
  API --> AGG["Expiring weak/conflict/aggregate states"]
  AGG --> USER
```

The monorepo keeps protocol, fingerprint, diff, probe, aggregation, storage, UI, and application boundaries separate. See [ARCHITECTURE.md](./docs/ARCHITECTURE.md) and the accepted [architecture decisions](./docs/DECISIONS.md).

## Quick start

### Requirements

- Node.js `24.x` (the repository accepts `>=24.0.0 <25`)
- pnpm `10.33.0`
- Chromium/Chrome `121+` for the extension
- Docker Compose v2 only for the persistent self-hosted profile

### Run the synthetic local demo

```bash
corepack enable
corepack prepare pnpm@10.33.0 --activate
pnpm install --frozen-lockfile
ENABLE_DEMO_FIXTURES=true pnpm dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). This mode uses the in-memory API repository and explicitly labelled synthetic registries; restarting the API clears shared demo observations. The physical assets are deliberately located at synthetic coordinates around `0,0`, so the automated browser test supplies synthetic geolocation rather than representing a real nearby facility.

### Load the extension unpacked

```bash
pnpm --filter @nowproof/extension build
```

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Choose **Load unpacked** and select `apps/extension/dist`.
4. Open the NowProof toolbar popup and choose **합성 데모 열기**.
5. Use the answer's NowProof control to create a local baseline and recheck it.

External source access is absent until the dedicated permission page lists the exact domains and the user approves them. Permission denial issues no source request. Loading the extension on the live ChatGPT site is experimental in this preview; synthetic fixtures are the reproducible compatibility target.

## Persistent Compose deployment

```bash
cp deploy.env.example .env
chmod 600 .env
# Replace every CHANGE_ME value and set the exact HTTPS PUBLIC_ORIGIN.
docker compose config --quiet
docker compose up --build --detach --wait --wait-timeout 120
curl --fail --silent --show-error http://127.0.0.1:8080/readyz
```

The default web binding is loopback-only. A production deployment needs a trusted TLS terminator, encrypted backups, protected secrets, reviewed image digests, and an operator who follows [DEPLOYMENT.md](./docs/DEPLOYMENT.md) and [OPERATIONS.md](./docs/OPERATIONS.md). Do not publish the API or PostgreSQL ports.

## Workspace map

| Path                           | Responsibility                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `apps/extension`               | MV3 adapters, permission UX, source fetch/extraction, local Source Watch vault |
| `apps/web`                     | Responsive PWA, evidence ledger, payload preview, geofence witness flow        |
| `apps/api`                     | Fastify routes, policy enforcement, PostgreSQL repository, aggregation reads   |
| `packages/protocol`            | TypeBox runtime types, JSON Schema, TTL/privacy/URL policies, stable errors    |
| `packages/source-fingerprint`  | Normalization and SHA-256 content/block/structure fingerprints                 |
| `packages/source-diff`         | Pure deterministic change features and classification                          |
| `packages/probe-engine`        | Safe reviewed-endpoint probe orchestration                                     |
| `packages/aggregation`         | Recency, independence, diversity, conflict, corroboration, and expiry          |
| `packages/local-vault`         | PWA IndexedDB settings, receipts, safe export/delete                           |
| `packages/ui`                  | Shared accessible evidence tokens and primitives                               |
| `registries`                   | Versioned demo service, witness schema, and five synthetic physical assets     |
| `protocol`                     | Generated public observation-envelope JSON Schema                              |
| `infra/migrations`             | Checksum-verified PostgreSQL migrations and privacy constraints                |
| `infra/docker`, `compose.yaml` | Non-root app containers, internal network, reverse proxy, migration bootstrap  |

## Development and verification

| Command                                     | Purpose                                                                                            |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                  | Run API and PWA development servers                                                                |
| `pnpm verify`                               | Format, types, lint, all unit/integration tests, registries, privacy/security gates, build, hashes |
| `pnpm test:e2e`                             | Run Playwright PWA flows and accessibility assertions                                              |
| `pnpm verify:privacy`                       | Check forbidden data classes, persistence stripping, permissions, and API cache behavior           |
| `pnpm verify:security`                      | Scan unsafe sinks/secrets and enforce API, CI, Compose, proxy, and container invariants            |
| `pnpm audit --audit-level high`             | Fail on known high-or-critical dependency advisories                                               |
| `pnpm release:manifest`                     | Hash every built extension file and verify its permission baseline                                 |
| `pnpm --filter @nowproof/api db:bootstrap`  | Apply checksum migrations and sync registries into a configured PostgreSQL database                |
| `pnpm --filter @nowproof/api test:postgres` | Run the PostgreSQL smoke suite when `DATABASE_URL` is available                                    |

Every security boundary needs a rejecting test. UI changes should be checked at narrow and desktop widths, with keyboard navigation and serious/critical accessibility findings treated as blockers. The current evidence and local limitations are maintained in [IMPLEMENTATION_STATUS.md](./docs/IMPLEMENTATION_STATUS.md).

## Protocol and API

The TypeBox source in `@nowproof/protocol` generates [observation-envelope.schema.json](./protocol/observation-envelope.schema.json). The API uses protocol version `1.0` and stable `NP_*` error codes.

| Method | Route                                     | Purpose                                      |
| ------ | ----------------------------------------- | -------------------------------------------- |
| `GET`  | `/healthz`, `/readyz`                     | Liveness and PostgreSQL readiness            |
| `GET`  | `/v1/registry/services`, `/v1/assets`     | Reviewed service and physical-asset registry |
| `GET`  | `/v1/services/:slug/status`               | Expiring aggregate network evidence          |
| `GET`  | `/v1/assets/:assetId/status`              | Expiring witness/official lanes              |
| `POST` | `/v1/observations`                        | Shared network observation ingest            |
| `POST` | `/v1/assets/:assetId/witnesses`           | Structured geofenced witness ingest          |
| `POST` | `/v1/observations/:observationId/retract` | Client-held-token retraction                 |

P0 has no accounts or credentialed browser session. Do not add authentication cookies, arbitrary URL parameters, free-form evidence, or server fetching without a new architecture decision and threat-model review.

## Project status and limitations

- P0 developer-preview implementation is present; production certification is not.
- Five physical assets and the `example.com` service recipe are explicitly synthetic/demo data.
- A signed-in live ChatGPT smoke test has not been performed, so current-site compatibility is not claimed.
- Client geofence and installation IDs are weak anti-spoofing/Sybil signals.
- Public-hostname DNS resolution cannot be independently proven by browser code before fetch.
- Extension store signing/revocation, real registries, image scanning/digest pinning, TLS edge, encrypted backup restore, and production monitoring remain external release work.
- Docker/PostgreSQL are unavailable in the original local environment; their pinned GitHub Actions runtime smoke jobs passed, while no local runtime pass is claimed.

Read the complete status ledger before relying on a feature: [IMPLEMENTATION_STATUS.md](./docs/IMPLEMENTATION_STATUS.md).

## Documentation

- [Product specification](./docs/PRODUCT_SPEC.md)
- [Architecture](./docs/ARCHITECTURE.md)
- [Design and accessibility](./docs/DESIGN.md)
- [Architecture decisions](./docs/DECISIONS.md)
- [Code style](./docs/CODE_STYLE.md)
- [Security baseline](./docs/SECURITY_BASELINE.md)
- [Threat model](./docs/THREAT_MODEL.md)
- [Security review](./docs/SECURITY_AUDIT.md)
- [Deployment](./docs/DEPLOYMENT.md)
- [Operations](./docs/OPERATIONS.md)
- [Implementation status](./docs/IMPLEMENTATION_STATUS.md)

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md), the security baseline, and the architecture decisions before opening a change. Keep one logical change per pull request, use synthetic fixtures, describe privacy/security/accessibility/migration impact, and follow the [Code of Conduct](./CODE_OF_CONDUCT.md).

Please report suspected vulnerabilities privately as described in [SECURITY.md](./SECURITY.md); do not open a public issue containing private URLs, tokens, conversation text, source text, exact location, IP data, or third-party personal information.

## License

Licensed under the [Apache License 2.0](./LICENSE).
