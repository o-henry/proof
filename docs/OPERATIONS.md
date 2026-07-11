# Operations runbook

## Service objectives for the developer preview

NowProof P0 has no uptime SLA. The operational goal is fail-closed behavior: no API success without durable storage, no strong public state from insufficient evidence, and no continuation after a migration checksum mismatch.

## Health checks

| Check      | Meaning                                                        | Healthy response |
| ---------- | -------------------------------------------------------------- | ---------------- |
| `/healthz` | process is alive                                               | HTTP 200         |
| `/readyz`  | process and PostgreSQL are ready                               | HTTP 200         |
| web root   | static PWA is served; it does not prove API/database readiness | HTTP 200         |

Use the readiness endpoint for deployment gates:

```bash
curl --fail --silent --show-error http://127.0.0.1:8080/readyz
docker compose ps
```

## Logs and privacy

Nginx access logs are disabled. The API logs request ID, method, route template, status, decision code, and retention deletion counts only. It redacts request objects, headers, bodies, query strings, parameters, hostnames, and remote addresses. Do not enable proxy or edge access logs containing raw client IPs, URLs, cookies, authorization, or request bodies.

```bash
docker compose logs --since 15m api migrate db
```

PostgreSQL logs are operator-controlled and can still reveal operational metadata. Keep statement logging disabled for normal operation and restrict log access.

## Retention

The API deletes observations whose receipt time is older than `RAW_OBSERVATION_RETENTION_DAYS` at startup and every six hours. The supported range is 1–90 days; Compose uses 30. Local extension snapshots follow their separate five-recent/30-day/100 MiB policy. Changing retention does not retroactively restore deleted data.

## Backup and restore

Observations exclude conversation text, source text, raw installation IDs, exact IPs, and exact coordinates, but backups still contain pseudonymous observer hashes and operational evidence. Encrypt backups, restrict access, test restoration, and expire backups on a schedule no longer than the documented retention/legal requirement.

Create a PostgreSQL custom-format backup to a protected destination:

```bash
docker compose exec -T db pg_dump -U nowproof -d nowproof --format=custom > nowproof.dump
```

Before restoring, stop writes, take a fresh backup, verify the target, and use a disposable environment for the first restore test. The repository does not automate destructive restore operations.

## Update procedure

1. Review release notes, dependency audit, threat-model changes, extension permission diff, and image scan.
2. Back up PostgreSQL and verify the backup is non-empty.
3. Pull the exact commit and run `pnpm verify` plus `docker compose config --quiet`.
4. Rebuild and start with `docker compose up --build --detach --wait`.
5. Verify `/readyz`, registry endpoints, and one synthetic read-only flow.
6. Monitor safe API logs for rejection or readiness changes.

Migrations are checksum-verified and forward-only. Do not edit an applied migration. Application rollback across a schema change requires a tested compatibility plan or database restore.

## Secret rotation

Database password rotation is an operator procedure: create or update the PostgreSQL credential, update both `.env` values, restart the migration/API services, verify readiness, then revoke the old credential. Never place secret values in command history, logs, screenshots, or issue trackers.

## Extension release integrity

After `pnpm build`, run `pnpm release:manifest`. The ignored `artifacts/nowproof-extension-manifest.json` records SHA-256 checksums for every unpacked extension file and fails if mandatory or optional permissions differ from the reviewed baseline. Review that file before packaging or signing a developer-preview release.

## Incident response

1. Contain: disable public ingress or the affected registry entry; revoke a compromised extension build through the distribution channel when available.
2. Preserve: retain safe server events, release checksum manifests, image digests, and relevant commit IDs. Do not collect conversation/source text as incident evidence.
3. Assess: determine whether permission scope, source content, exact location/IP, database credentials, or aggregation integrity was affected.
4. Eradicate: rotate credentials, patch the narrowest boundary, rerun security/privacy gates, and rebuild from a clean commit.
5. Recover: restore service gradually and require weak/insufficient evidence states until independent observations accumulate.
6. Disclose privately according to [SECURITY.md](../SECURITY.md), then publish a minimal advisory when safe.

## Escalation triggers

Stop the preview and reassess before enabling real asset registries, accounts/cookies, multi-tenancy, server-side URL fetching, media/free text, official-feed signing, additional proxy hops, or any automated safety/availability claim.
