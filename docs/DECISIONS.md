# Architecture decision records

## ADR-001: TypeBox is the protocol schema source of truth

- Status: accepted
- Date: 2026-07-11

`@sinclair/typebox` schemas are the single runtime and static source. Fastify consumes the same immutable JSON Schema objects that browser packages validate. Exported protocol JSON Schema is generated from those objects and checked for drift. Zod and parallel handwritten interfaces are not introduced.

## ADR-002: The P0 real adapter targets ChatGPT conservatively

- Status: accepted with runtime-risk note
- Date: 2026-07-11

The required synthetic adapter remains the blocking test target. A real adapter recognizes `chatgpt.com` conversation articles and external citation anchors using isolated semantic selectors. Selector failure disables NowProof for that answer without modifying the host page. Live-site behavior is not claimed unless a signed-in smoke test is actually performed.

## ADR-003: Citation permissions are optional and requested per origin

- Status: accepted
- Date: 2026-07-11

Installation requests only `offscreen` plus access to the supported ChatGPT surface. The manifest declares broad HTTPS access only under `optional_host_permissions`; runtime requests are narrowed to the exact cited origin. Because Chrome requires `permissions.request()` to run directly within a user gesture, the answer anchor opens a dedicated extension page that lists the exact domains and invokes the request synchronously from its visible button. Denial performs no source request and leaves the extension usable.

## ADR-004: Local source text retention is bounded

- Status: accepted
- Date: 2026-07-11

The local vault keeps a full baseline and the five most recent records per source. Exactly unchanged records collapse to hashes and metadata; comparisons continue from the latest full snapshot. Changed block text is retained up to 30 days. A 100 MiB soft limit evicts oldest unchanged metadata first. Conversation text and answer excerpts are never retained in P0.

## ADR-005: P0 geofence verification is client-only

- Status: accepted
- Date: 2026-07-11

The browser computes the distance and accuracy-circle overlap. Exact coordinates are neither sent nor persisted. The server stores an accuracy bucket and a clearly weak client attestation. The UI does not call this strong verification.

## ADR-006: P0 deployment is portable Docker Compose

- Status: accepted
- Date: 2026-07-11

The PWA, API, and PostgreSQL run without a managed-cloud requirement. Redis, queues, and microservices are deferred until observed load requires them.

## ADR-007: Apache-2.0 is the repository license

- Status: accepted
- Date: 2026-07-11

One permissive license with an explicit patent grant covers P0 code. Registry/dataset licensing will require a later documented legal review before non-synthetic data is accepted.

## ADR-008: P0 has zero product analytics

- Status: accepted
- Date: 2026-07-11

No analytics SDK, beacon, or hidden usage event exists. Functional opt-in observation sharing is separate from future product telemetry.

## ADR-009: In-memory storage is test/demo only

- Status: accepted
- Date: 2026-07-11

API tests and an explicitly labelled fixture demo may inject an in-memory repository. A production process without `DATABASE_URL` exits rather than silently accepting non-durable observations.

## ADR-010: PWA caching is static-asset only

- Status: accepted
- Date: 2026-07-11

The service worker may precache versioned application assets. Observation, service-status, registry, and witness API responses use network-only behavior and are not cached by the service worker.

## ADR-011: Anonymous client identifiers are transformed before persistence

- Status: accepted
- Date: 2026-07-11

Shared observations require a random installation-epoch ID and client nonce for duplicate control. The API derives a SHA-256 observer key and a separate SHA-256 idempotency key, then removes both raw client fields before repository insertion. Delete tokens remain client-side; only their SHA-256 digests are accepted at ingest and stored. Database constraints reject payloads that contain either raw field.

## ADR-012: Public network state requires both sample size and network diversity

- Status: accepted
- Date: 2026-07-11

The public API reports `insufficient_evidence` until minimum observer, ASN, and geographic-diversity gates pass. A single failure can never become a public outage-like conclusion. Even after the gates pass, the API labels the result as observed evidence and never as an official availability determination.

## ADR-013: Deletion capability is persisted before an observation request

- Status: accepted
- Date: 2026-07-11

The web client writes the observation ID and raw deletion token to its local IndexedDB receipt store before sending a shared request. If the request succeeds, the receipt becomes `accepted`; if the response is lost, it remains `unknown` rather than being discarded. Normal export excludes both deletion tokens and installation IDs. This prevents a network ambiguity from silently removing the user's only retraction capability.

## ADR-014: Development and production CSPs are generated separately

- Status: accepted
- Date: 2026-07-11

Vite development requires inline style injection and WebSocket connectivity, while the production artifact does not. An HTML transform emits a development-only allowance for those two needs. Production permits external same-origin scripts and styles only, adds only the configured HTTPS or local API origin to `connect-src`, and rejects credential-bearing, path-bearing, or insecure remote API configuration. Hosting still supplies `frame-ancestors` and other response-only headers.

## ADR-015: Public status reads are side-effect-free in P0

- Status: accepted
- Date: 2026-07-11

Service and asset status routes compute from currently live observations and do not persist a snapshot during `GET`. This avoids anonymous read-to-write amplification and makes retry/cache behavior easier to reason about. Materialized snapshots may be introduced later through a bounded background job with explicit invalidation and abuse controls, not as a side effect of a public read.

## ADR-016: Raw observation retention is enforced by the API

- Status: accepted
- Date: 2026-07-11

The repository deletes observations older than the configured receipt-time retention at startup and every six hours. Production supports 1–90 days and the Compose profile uses 30. Retention failure during startup fails closed; a periodic failure is reported with an error class only and retried on the next interval. Operator backups require a matching expiry policy.

## ADR-017: Proxy trust is an explicit topology setting

- Status: accepted
- Date: 2026-07-11

The API trusts zero proxy hops by default and accepts a bounded hop count only through configuration. The Compose profile exposes only Nginx, trusts exactly one hop, replaces the incoming forwarded-for chain with the connection address, strips cookies and authorization, and disables proxy access logs. Changing or bypassing this topology requires a threat-model update.
