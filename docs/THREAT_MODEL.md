# NowProof P0 threat model

- Status: reviewed for the P0 developer preview
- Review date: 2026-07-11
- Scope: Chrome MV3 extension, responsive PWA, public Fastify API, PostgreSQL, registries, CI, and Compose deployment
- Reassess when any assumption or trigger below changes

## Assumptions requiring product-owner confirmation

This model follows the supplied P0 specification and current code. It assumes a public internet-facing PWA/API with anonymous writes, no account/cookie authentication, one deployment operator, synthetic physical assets only, TLS terminated by a trusted edge, and no server retention of conversation text or fetched source text. The source extension is local-first; network/witness sharing is explicit opt-in.

If accounts, multi-tenancy, real assets, server-side URL fetching, media/free text, payments, privileged administration, or safety-critical automation are introduced, this model is no longer sufficient.

## System and trust boundaries

```mermaid
flowchart LR
  subgraph Browser["Untrusted browser boundary"]
    AI["ChatGPT DOM"] --> CS["MV3 content script"]
    SRC["Public HTTPS source"] --> FETCH["Permissioned source fetch"]
    CS --> VAULT["Extension IndexedDB"]
    FETCH --> EXTRACT["Detached text extractor"] --> VAULT
    USER["Witness user + device location"] --> PWA["PWA"]
  end

  CS -. "explicit opt-in minimal observation" .-> EDGE
  PWA -. "explicit opt-in structured witness" .-> EDGE

  subgraph Operator["Operator-controlled deployment"]
    EDGE["TLS edge / Nginx"] --> API["Fastify API"]
    API --> DB[("PostgreSQL")]
    REG["Reviewed registries"] --> API
  end

  CI["GitHub Actions + dependency supply chain"] --> BUILD["Built PWA / API / extension"]
  BUILD --> Browser
  BUILD --> Operator
```

Untrusted inputs are the AI page DOM, citation URLs, fetched HTML/plain text, browser storage, geolocation results, every API request, anonymous observations, registry pull requests, dependency artifacts, proxy headers, and persisted database rows. The operator boundary does not make browser claims trustworthy.

## Assets and security objectives

| Asset                          | Objective                                                                                              | Impact if lost                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Conversation/source privacy    | Never send or persist conversation text, fetched page text, credentials, cookies, or URLs with secrets | Private-content disclosure                      |
| Location/network privacy       | Never persist exact coordinates or raw IP; retain only bounded buckets/hashes                          | Tracking or physical privacy harm               |
| Aggregation integrity          | Weak, conflicting, expired, or Sybil evidence must not become a strong public claim                    | False availability/accessibility representation |
| Extension permission integrity | Host access must be visible, optional per source origin, and release-reviewed                          | Cross-site data access                          |
| Deletion capability            | Raw deletion token stays client-side and remains usable after ambiguous network outcomes               | User cannot retract an accepted report          |
| Registry/build integrity       | Only reviewed subjects, schemas, code, and permissions reach a release                                 | Poisoned collection or supply-chain compromise  |
| Service availability           | Bounded anonymous traffic must not exhaust API, proxy, or database                                     | Preview outage and evidence loss                |
| Database credentials/backups   | Operator secrets and pseudonymous evidence require restricted, encrypted handling                      | Full service compromise or evidence disclosure  |

## Attacker capabilities

- A malicious web/source operator can control HTML, redirects, headers, payload size, timing, and citation URLs.
- An anonymous internet client can send malformed, replayed, high-rate, coordinated, or fabricated observations.
- A hostile page can mutate the AI DOM and send malformed extension messages, but cannot bypass Chrome's extension isolation without a browser vulnerability.
- A network attacker can observe or alter traffic when TLS or trusted ingress is misconfigured.
- A dependency or CI compromise can alter built artifacts or request new extension permissions.
- An operator can accidentally expose ports, trust too many proxy hops, retain logs/backups, or deploy mismatched secrets.

Compromise of the user's OS/browser profile, a malicious maintainer with unrestricted release credentials, Chrome vulnerabilities, denial by a very large distributed botnet, and security of the external TLS provider are outside the direct enforcement boundary. They remain deployment risks.

## Entry points

| Entry point                          | Trust boundary                    | Primary controls                                                                                                                                                                                                                                                                           |
| ------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ChatGPT content script               | page → extension                  | narrow mandatory host, semantic adapter, bounded messages, isolated shadow UI, strict MV3 CSP ([manifest](../apps/extension/public/manifest.json#L7-L26))                                                                                                                                  |
| Source permission page and fetch     | user/source → extension           | exact-origin user gesture, HTTPS/public-host policy, credential omission, manual redirects, timeout/size/concurrency caps ([policy](../apps/extension/src/source/source-policy.ts#L24-L75), [fetch](../apps/extension/src/source/fetch.ts#L41-L103))                                       |
| Offscreen extraction and local vault | HTML/storage → extension          | detached parser, active-element removal, text bounds, read validation, deletion and retention ([extractor](../apps/extension/src/offscreen/extract.ts#L21-L47), [vault](../apps/extension/src/storage/vault.ts#L57-L90))                                                                   |
| PWA geolocation/witness flow         | device/user → PWA/API             | exact coordinates reduced inside callback, structured states only, payload preview, sharing off by default ([geofence](../apps/web/src/lib/geofence.ts#L55-L88), [payload](../apps/web/src/lib/observations.ts#L45-L102))                                                                  |
| Public API routes                    | internet → API                    | complete JSON schemas, 32 KiB cap, exact CORS, no credentials, route rate limits, no-store, safe logs ([app](../apps/api/src/app.ts#L56-L115), [status reads](../apps/api/src/routes/status.ts#L31-L104))                                                                                  |
| Observation persistence              | API → database                    | subject binding, hashed deduplication, client-field stripping, database CHECK constraints ([ingest](../apps/api/src/services/observation-ingest.ts#L56-L88), [strip](../apps/api/src/services/observation-ingest.ts#L145-L150), [migration](../infra/migrations/0001_initial.sql#L28-L53)) |
| Compose reverse proxy                | edge → containers                 | API/DB internal-only, one trusted hop, XFF replacement, credential stripping, no access logs, non-root/read-only containers ([compose](../compose.yaml), [Nginx](../infra/docker/nginx.conf#L14-L66))                                                                                      |
| Pull request and release pipeline    | contributor/dependency → artifact | frozen lockfile, immutable action SHAs, dependency review, audit, static gates, extension checksums/permission diff ([CI](../.github/workflows/ci.yml), [release manifest](../scripts/generate-release-manifest.ts#L55-L90))                                                               |

## Abuse paths and mitigations

| ID     | Abuse path                                                                                | Inherent severity | Current controls                                                                                                                     | Residual risk / next control                                                                                                                             |
| ------ | ----------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TM-001 | Conversation, page, URL-secret, exact-IP, or exact-location data reaches server/log/cache | Critical          | Protocol literals and policy, client stripping, DB constraints, safe logs, API no-store, PWA API network-only cache                  | Low in reviewed code; extension/browser compromise can bypass application controls. Preserve automated privacy gate.                                     |
| TM-002 | Malicious fetched HTML executes in an extension/host page                                 | High              | Detached `DOMParser`, active element removal, plain-text blocks only, no HTML sinks, strict CSP and forbidden-sink scan              | Low; browser parser/runtime vulnerabilities are outside scope. Keep fetched content out of render APIs.                                                  |
| TM-003 | Citation URL causes credential leakage, private-network access, or permission overreach   | High              | Visible exact-origin request, HTTPS only, credential/query/private-literal rejection, `credentials: omit`, manual redirects and caps | Medium: a public hostname can resolve/rebind to a private address after client validation. Browser fetch cannot prove DNS destination.                   |
| TM-004 | Coordinated anonymous clients poison public network/witness state                         | High              | reviewed subjects, hashed idempotency, expiry, observer dedupe, sample/ASN/region gates, conflict/insufficient states                | Medium: installation IDs and client geofence attestations are not strong anti-Sybil proof. Add abuse telemetry without raw IP retention before real use. |
| TM-005 | Spoofed geolocation creates a false accessibility witness                                 | Medium            | client-only distance/accuracy check, structured states, independent corroboration, explicit non-safety disclaimer                    | Medium by design. Do not use P0 witness state for safety decisions; consider privacy-preserving device attestation later.                                |
| TM-006 | Large/malformed/high-rate requests exhaust proxy, API, memory, or database                | High              | 64/32 KiB caps, strict schemas, proxy and per-route limits, no GET persistence, bounded live reads, retention sweeps                 | Medium: API rate limits are in-memory per process and distributed botnets remain possible. Add shared abuse control only when scale requires it.         |
| TM-007 | Dependency/CI/release compromise ships altered code or broader permissions                | Critical          | exact package lock, immutable action SHAs, dependency review/audit, strict CSP, release checksums and permission diff                | Medium: extension signing/distribution and container digest pinning are not completed in P0. Protect release credentials and record reviewed digests.    |
| TM-008 | Database, log, or backup exposure reveals evidence and observer linkage                   | High              | no raw content/exact location/IP, hashed observer keys, 30-day raw retention, restricted logs, internal DB network                   | Medium: hashes and operational evidence remain pseudonymous data; backup encryption/access/expiry are operator responsibilities.                         |
| TM-009 | Forged proxy headers bypass per-client controls or misattribute traffic                   | Medium            | proxy trust defaults to zero, Compose sets one hop, Nginx replaces rather than appends XFF, API has no published port                | Low in supplied topology; exposing API or adding unreviewed hops reopens the threat.                                                                     |
| TM-010 | Expired local/server evidence survives indefinitely or drives current state               | Medium            | TTL-gated aggregation, startup/six-hour API pruning, local five-recent/30-day/100 MiB limits, explicit delete flows                  | Low for configured stores; operator backups require a matching expiry policy.                                                                            |

## Critical-path narratives

### Privacy boundary

An anonymous observation is accepted only after runtime schema/policy validation and registry binding. The raw installation epoch and nonce are used transiently to derive two domain-separated SHA-256 values, then removed before repository insertion. PostgreSQL independently rejects either raw field and all six forbidden privacy flags. API logging uses route templates and stable codes, not request objects. A failure at any validation or database stage does not return acceptance.

### Untrusted-source boundary

A source URL first passes HTTPS, credential, sensitive-query, and private-literal checks. Chrome permission is requested for the exact origin from a visible click. Fetch omits credentials/referrer/cache, manually evaluates each redirect, stops after five redirects or 10 seconds, and caps the response at 5 MiB. HTML is parsed in an offscreen document, active elements are removed, only bounded normalized text blocks are emitted, and those blocks never enter an HTML injection sink.

### Public-claim integrity boundary

Every shared observation expires. Network conclusions remain `insufficient_evidence` until observer and diversity gates pass. Human witnesses are deduplicated by observer hash; two independent agreeing reports are required for corroboration, material disagreement becomes `conflicting`, and official evidence stays a separate lane. The PWA and API state that evidence is observational and not a safety or official availability guarantee.

## Verification coverage

- `pnpm verify:privacy` checks schema literals, persistence stripping, database constraints, status-read purity, extension permissions, and PWA cache ordering.
- `pnpm verify:security` scans production files for unsafe execution/HTML sinks and secret-like literals; it also checks API, CI SHA, Compose, proxy, and container invariants.
- Unit/integration suites cover malicious extraction, private URLs/redirects, protocol policy, CORS/headers/logs, aggregation gates, retention, opt-in sharing, permission denial, and deletion.
- Playwright covers responsive PWA flows and serious/critical axe findings. Unpacked Chrome verification covers optional permission onboarding and local storage behavior.
- CI has PostgreSQL and full Compose smoke jobs because Docker/PostgreSQL are unavailable locally.

## Open questions and reassessment triggers

1. Confirm the public-anonymous, single-operator, no-account P0 assumptions above.
2. Decide an extension signing/distribution and revocation process before external release.
3. Select a TLS edge, encrypted backup system, image scanner, and reviewed digest-pinning process.
4. Define privacy-preserving abuse controls before using real observations or multiple API replicas.
5. Reassess name/trademark and real registry/data licensing before non-synthetic publication.
6. Rerun this model for accounts, admin routes, real assets, official-feed signing, media/free text, server fetch, or safety automation.

## Review checklist

- [x] Components and data flows are repository-grounded.
- [x] Trust boundaries, attackers, assets, and entry points are explicit.
- [x] Abuse paths include current controls and residual risk.
- [x] Privacy and integrity failures are treated separately from availability.
- [x] Local validation limits are stated.
- [ ] Product owner has confirmed the P0 deployment assumptions.
- [x] External Compose/PostgreSQL CI results are available and passed on `main`.
- [ ] A signed-in live ChatGPT smoke result is available.
