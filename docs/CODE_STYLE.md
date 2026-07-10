# Code style and maintainability

## Boundaries

- Domain decisions live in pure packages; apps adapt I/O and rendering.
- A module should have one reason to change. Files over roughly 300 logical lines require an explicit cohesion review, not automatic splitting.
- Public package exports go through `src/index.ts`; deep imports across packages are prohibited.
- Framework types do not cross into protocol or aggregation packages.

## TypeScript

- Strict mode plus exact optional properties and unchecked indexed access.
- No `any`; use `unknown` and narrow it at the boundary.
- Runtime validation occurs at every external boundary even when a TypeScript type exists.
- Discriminated unions model state. Impossible states should not be representable.
- Comments explain security or domain constraints, not syntax.

## Naming

- Domain nouns match the protocol: `subject`, `observation`, `snapshot`, `watch`, `evidence`.
- Boolean names begin with `is`, `has`, `can`, `should`, or `contains`.
- Time fields end in `At`; durations/TTL include the unit in the name.
- User-facing state copy is not derived by title-casing enum values.

## Error handling

- Expected failures return typed results or stable `NP_*` codes.
- Error messages exposed to users reveal no schema internals, stack, host, database, or token detail.
- Catch blocks either recover, translate, or rethrow with cause; silent catches are reserved for optional host-page enhancement and include a local diagnostic code.

## Tests

- Pure logic uses table and property-style tests.
- Security boundaries include at least one rejecting fixture.
- Time-sensitive tests inject a clock.
- Network tests use fixture adapters and never depend on a real outage.
