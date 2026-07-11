# Deployment

The supported P0 production profile is Docker Compose: one rootless static web container, one rootless Fastify API container, a one-shot migration/registry seed container, and PostgreSQL. Only the web port is published, and it binds to loopback by default. The API and database stay on an internal Docker network.

## Prerequisites

- Docker Engine with the Compose v2 plugin
- a host or upstream edge that terminates HTTPS
- a DNS name for the exact public origin
- encrypted storage and a backup location controlled by the operator

Docker and PostgreSQL clients are not available in the development environment that produced this preview, so no local runtime pass is claimed. The pinned GitHub Actions Compose job successfully built the images, ran migrations and registry seed, reached API readiness, queried the registry through Nginx, and removed the disposable stack.

## Configure secrets and origin

Copy the tracked template to the ignored `.env` file:

```bash
cp deploy.env.example .env
chmod 600 .env
```

Generate a URL-safe password with `openssl rand -hex 32` and use the same value in `POSTGRES_PASSWORD` and the password component of `DATABASE_URL`. Replace the public origin with the exact browser origin, with no path:

```dotenv
NOWPROOF_HTTP_PORT=8080
PUBLIC_ORIGIN=https://proof.example.com
POSTGRES_PASSWORD=<same-random-hex-value>
DATABASE_URL=postgresql://nowproof:<same-random-hex-value>@db:5432/nowproof
```

Do not commit `.env`, paste it into an issue, or reuse its database password. Compose refuses to render when any required value is absent.

## Validate and start

```bash
docker compose config --quiet
docker compose up --build --detach --wait --wait-timeout 120
curl --fail --silent --show-error http://127.0.0.1:8080/readyz
```

Startup is ordered as follows: PostgreSQL health check, checksum-verified migrations, registry seed, API readiness, then Nginx. A failed migration prevents the API and web service from starting.

## TLS and public ingress

The bundled Nginx listener is intentionally HTTP on `127.0.0.1`. Terminate TLS in a trusted same-host or private-network edge and proxy to that loopback port. Preserve the browser `Origin` header, do not expose port `8787` or PostgreSQL, and do not add request-body, query-string, cookie, authorization, or raw-IP access logging.

The web proxy replaces `X-Forwarded-For` with its observed client address. The API trusts exactly one proxy hop in Compose. If the topology has a different number of trusted hops, change `TRUST_PROXY_HOPS` only after documenting the path; never expose the API directly while proxy trust is enabled.

The static response includes CSP, clickjacking, MIME-sniffing, referrer, permissions, opener, and HSTS headers. HSTS has effect only when the response is delivered over HTTPS. Geolocation is allowed for this origin because the witness flow needs it; camera and microphone remain disabled.

## Container controls

- API, migration, and web containers run without root, drop Linux capabilities, use read-only root filesystems, and set `no-new-privileges`.
- API and database have no published host ports.
- The internal network prevents API/database internet egress in this profile.
- Nginx strips cookies and authorization before forwarding API calls and keeps access logging disabled.
- PostgreSQL uses SCRAM authentication and a named persistent volume.
- Production API startup requires PostgreSQL and an exact CORS origin.

The image tags are version-bounded but not digest-pinned. Before a production release, build and scan the images, record their resulting digests, and pin those reviewed digests in the deployment environment.

## Stop

```bash
docker compose down
```

This preserves the PostgreSQL volume. `docker compose down --volumes` deletes database data and must only be used for an intentionally disposable environment.

Operational checks, backup handling, upgrades, and incident steps are in [OPERATIONS.md](./OPERATIONS.md).
