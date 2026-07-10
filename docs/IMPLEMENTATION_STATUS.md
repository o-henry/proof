# Implementation status

## Current milestone

P0 developer preview

## In progress

- NP-022/NP-023 Source fingerprint and deterministic diff

## Completed

- [x] Product brief and 5,237-line implementation specification reviewed
- [x] ADR-001 through ADR-010 recorded
- [x] Architecture, design, and security contracts recorded
- [x] NP-001 Monorepo bootstrap, runtime/tool pins, CI, and OSS policy baseline
- [x] NP-002 Observation Protocol runtime schema and exported JSON Schema
- [x] NP-003 Shared error codes, TTL, privacy, visibility, and URL safety policies

## Blocked

- GitHub CLI authentication for `o-henry` is currently invalid. This does not block local implementation or atomic commits, but repository creation and push require re-authentication.

## Known limitations

- “NowProof” name availability has not been verified.
- P0 is a developer preview, not a production availability or safety service.

## Last verification

- `pnpm format:check`: pass
- `pnpm lint`: pass
- `pnpm --filter @nowproof/protocol typecheck`: pass
- `pnpm --filter @nowproof/protocol test`: 19 passed
- `pnpm --filter @nowproof/protocol build`: pass
