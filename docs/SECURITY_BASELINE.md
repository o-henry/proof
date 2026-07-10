# Security baseline

This file is the implementation security contract for the P0 developer preview. The full threat model is maintained in `THREAT_MODEL.md`.

## Data invariants

The shared protocol has no fields for conversation text, page content, exact IP, exact coordinates, cookies, authorization headers, or free-form witness content. Policy validation rejects a privacy descriptor that claims any forbidden value. Server logging serializes route templates and decision codes only; it never serializes request objects, bodies, headers, query strings, or remote addresses.

## Browser rules

- No `innerHTML`, `dangerouslySetInnerHTML`, `document.write`, string evaluation, inline event handlers, or wildcard `postMessage`.
- External URLs are parsed and restricted to public HTTP(S); shared probes require HTTPS and registry membership.
- Source fetch uses `credentials: 'omit'`, `cache: 'no-store'`, a 10-second timeout, a five-redirect ceiling, a 5 MiB ceiling, and concurrency three.
- Fetched HTML is parsed in an offscreen document, scripts/styles/active elements are removed, and only normalized text blocks leave the extractor.
- Extension host access is requested per origin from a user gesture; `<all_urls>` is never mandatory.
- IndexedDB values are untrusted on read. Delete tokens remain local and are excluded from normal export.
- Client bundle configuration is public and contains no secret.

## API rules

- Fastify route bodies, params, query strings, and responses use complete static schemas. Runtime registry content never becomes executable schema.
- Request body size is capped; validation uses `allErrors: false`; validation errors use the stable public error envelope.
- CORS uses an explicit allowlist. There are no credentialed browser sessions in P0.
- Security headers include CSP, clickjacking protection, `nosniff`, `no-referrer`, and a restrictive permissions policy.
- Rate limiting is transient; raw IP may be read by the transport for abuse control but is not logged or persisted.
- The server does not fetch a submitted URL. Only clients run probes, and shared observations must match a reviewed registry subject.
- Observation ingest is idempotent per hashed installation epoch plus client nonce.
- Production startup requires PostgreSQL and fails closed on database unavailability.

## Supply chain

- Node.js 24 LTS and pnpm are pinned; CI uses `pnpm install --frozen-lockfile`.
- A committed lockfile, dependency review, audit job, minimal third-party runtime scripts, and no remote frontend script/CDN are required.
- Release output includes checksums and a manifest-permission diff.

## Required security verification

- Static forbidden-sink scan.
- Malicious HTML extraction tests.
- Unsafe URL and private-address tests.
- Protocol privacy rejection fixtures.
- CORS and security-header integration tests.
- Log capture test and repository-wide sensitive-log scanner.
- Dependency audit and generated artifact checksum before a developer-preview tag.

## Known P0 limitations

Client-only geofence attestation and installation IDs are not strong anti-sybil controls. Browser probes cannot reliably distinguish DNS, TCP, and TLS failures. The UI and documentation must not imply otherwise.
