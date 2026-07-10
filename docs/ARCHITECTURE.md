# Architecture

## System shape

```text
Untrusted AI/source DOM ──> MV3 extension ──> IndexedDB local vault
                                  │
                                  ├── user-triggered public source fetch (credentials omitted)
                                  ├── user-triggered registered endpoint probe
                                  └── opt-in minimal observation ──> Fastify API ──> PostgreSQL

Mobile web/PWA ──> pre-registered assets ──> one-shot local geofence
      └────────── opt-in structured witness ──> Fastify API ──> aggregate snapshot
```

The API is not a crawler or proxy. It accepts protocol envelopes for pre-seeded service and physical subjects, validates policy, persists append-only observations, and computes expiring snapshots.

## Package boundaries

| Package                        | Responsibility                                               | Forbidden dependency direction        |
| ------------------------------ | ------------------------------------------------------------ | ------------------------------------- |
| `@nowproof/protocol`           | Runtime schemas, types, policy and error codes               | UI, database, framework               |
| `@nowproof/source-fingerprint` | Normalized blocks and SHA-256 fingerprints                   | HTML rendering, API                   |
| `@nowproof/source-diff`        | Pure change features and classification                      | UI, storage                           |
| `@nowproof/probe-engine`       | Safe target validation and browser probe orchestration       | server-side arbitrary fetch           |
| `@nowproof/aggregation`        | Network/witness snapshots and uncertainty                    | database, React                       |
| `@nowproof/local-vault`        | IndexedDB schema, migrations, export/delete                  | server database                       |
| `@nowproof/ui`                 | Accessible evidence primitives and tokens                    | product-specific persistence          |
| `apps/extension`               | MV3 adapters, fetch coordinator, offscreen extraction, popup | server secrets, broad mandatory hosts |
| `apps/web`                     | PWA witness and public snapshot surface                      | exact-location persistence            |
| `apps/api`                     | Validation, storage, aggregate reads, retraction             | arbitrary URL fetching                |

## Trust boundaries

AI DOM, fetched HTML, service responses, client observations, witness reports, local storage, and registry contributions are untrusted. External HTML becomes plain-text blocks and is never inserted as HTML. Browser storage is validated again when read. The database holds sensitive aggregate metadata even though it intentionally excludes raw content and exact network/location identifiers.

## Failure behavior

- API failure does not disable local Source Watch or local Network Check.
- A failed source does not abort the remaining source batch.
- Database failure never receives a success response in production.
- Expired queued observations are not retried.
- Insufficient or conflicting evidence cannot be upgraded to a strong status.

## Deployment profile

P0 uses a static extension build, static PWA, one Fastify API process, and PostgreSQL in Docker Compose. An in-memory repository is allowed only in tests and an explicitly labelled demo mode. Production refuses to start without `DATABASE_URL`.
