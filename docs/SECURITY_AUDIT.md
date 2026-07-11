# Security review — P0 developer preview

- Review date: 2026-07-11
- Scope: application source, protocol, registries, browser storage/fetch, API/database boundaries, CI, and Compose assets
- Method: repository-grounded manual review, framework-specific secure-coding checks, threat modeling, static invariant scripts, unit/integration/e2e tests, dependency audit, and browser inspection already recorded in `IMPLEMENTATION_STATUS.md`

## Outcome

No unresolved critical or high-severity finding was identified inside the reviewed P0 code and deployment scope after the remediations below. This is a bounded review result, not a claim that the system is vulnerability-free or production-certified. Medium residual risks remain around Sybil resistance, client geofence spoofing, DNS rebinding/private resolution, unsigned distribution, mutable container tags, and operator backup/TLS controls.

## Remediated findings

| ID      | Initial severity | Finding                                                                       | Remediation and evidence                                                                                                                                                                                                                                           |
| ------- | ---------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SEC-001 | High             | Anonymous status GETs wrote aggregate snapshots, enabling write amplification | Status routes now compute only and have explicit route rate limits ([status routes](../apps/api/src/routes/status.ts#L31-L104)); privacy verification forbids `saveSnapshot` there.                                                                                |
| SEC-002 | High             | `RAW_OBSERVATION_RETENTION_DAYS` was configured but not enforced              | Startup and six-hour pruning now delete by receipt time in memory/PostgreSQL and clear memory idempotency indexes ([scheduler](../apps/api/src/app.ts#L45-L50), [PostgreSQL](../apps/api/src/repository/postgres.ts#L217-L223)).                                   |
| SEC-003 | High             | CI used mutable major action tags                                             | Every external action is pinned to a 40-character commit SHA; the security script rejects mutable refs ([CI](../.github/workflows/ci.yml), [gate](../scripts/verify-security.ts#L119-L135)).                                                                       |
| SEC-004 | High             | Required privacy verification command referenced a missing script             | `verify-privacy.ts` now checks protocol/DB/storage/permission/cache invariants and runs in `pnpm verify` and CI ([script](../scripts/verify-privacy.ts)).                                                                                                          |
| SEC-005 | Medium           | Reverse-proxy deployment had no bounded trust/logging contract                | Proxy trust defaults to zero and is bounded to three; Compose uses one trusted hop, internal API/DB networking, XFF replacement, credential stripping, and no Nginx access log ([config](../apps/api/src/config.ts), [Nginx](../infra/docker/nginx.conf#L14-L66)). |
| SEC-006 | Medium           | Release output lacked an implemented checksum/permission artifact             | The release manifest hashes every extension file and fails on permission drift ([generator](../scripts/generate-release-manifest.ts#L55-L90)).                                                                                                                     |
| SEC-007 | Medium           | P0 free-text/media flags were policy-rejected but not schema literals         | The shared TypeBox/JSON schema now fixes all six forbidden data-class flags to `false` ([schema](../packages/protocol/src/schemas.ts#L104-L116)).                                                                                                                  |

## Residual risks

| Risk                                              | Rating                            | Current position                                                                                                              |
| ------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Coordinated anonymous/Sybil observations          | Medium                            | Diversity, dedupe, expiry, and weak-state gates reduce impact but do not establish personhood or device integrity.            |
| Client geolocation spoofing                       | Medium                            | Exact coordinates stay local; the attestation is intentionally weak and the result must not drive safety decisions.           |
| Public hostname resolving/rebinding to private IP | Medium                            | Literal private hosts and every redirect are blocked, but browser code cannot independently verify DNS resolution.            |
| Extension distribution/revocation                 | Medium                            | Permissions and files are reviewable; store signing, update provenance, and revocation are not yet implemented.               |
| Container supply chain                            | Medium                            | Runtime versions are bounded and CI builds the stack; reviewed image digests and image scanning remain operator/release work. |
| In-memory per-process rate limiting               | Medium                            | Suitable for one P0 process; horizontal scale or serious abuse requires a shared limiter without raw-IP persistence.          |
| TLS, secrets, backups, and edge logs              | Medium                            | The repository documents secure defaults, but these controls depend on the deployment operator.                               |
| Signed-in live ChatGPT adapter compatibility      | Low security / high compatibility | Fixture and synthetic Chrome checks passed; no live signed-in smoke result is claimed.                                        |

## Verification evidence

The following gates are required before each developer-preview release:

```bash
pnpm install --frozen-lockfile
pnpm verify
pnpm audit --audit-level high
docker compose config --quiet
```

At this review, format, typecheck, lint, privacy/security static gates, registries, application tests, production builds, release-manifest generation, Playwright, and the dependency audit passed. The audit reported no known vulnerabilities. Docker and `psql` are not installed locally, so no local runtime pass is claimed; the pinned GitHub Actions PostgreSQL and Compose runtime suites passed on `main`.

## Review boundaries

This review did not include third-party penetration testing, a signed extension store release, TLS-edge configuration, container vulnerability scan, encrypted-backup restore exercise, high-volume distributed load testing, live signed-in ChatGPT testing, real asset/data licensing, or production monitoring. Those are release blockers for claims beyond a developer preview.

The authoritative attack-path analysis and assumptions are in [THREAT_MODEL.md](./THREAT_MODEL.md). Vulnerability reporting is in [SECURITY.md](../SECURITY.md).
