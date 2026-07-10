import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

import { canonicalizePublicUrl } from '@nowproof/protocol';

export const ProbeEndpointSchema = Type.Object(
  {
    url: Type.String({ minLength: 1, maxLength: 2048 }),
    method: Type.Union([Type.Literal('HEAD'), Type.Literal('GET')]),
    timeoutMs: Type.Integer({ minimum: 500, maximum: 10_000 }),
    successStatus: Type.Array(Type.Integer({ minimum: 100, maximum: 599 }), {
      minItems: 1,
      maxItems: 20,
      uniqueItems: true,
    }),
    allowRedirects: Type.Boolean(),
    maxResponseBytes: Type.Integer({ minimum: 0, maximum: 65_536 }),
    contentExpectation: Type.Optional(
      Type.Union([
        Type.Object(
          {
            type: Type.Literal('substring'),
            value: Type.String({ minLength: 1, maxLength: 256 }),
          },
          { additionalProperties: false },
        ),
        Type.Object(
          {
            type: Type.Literal('regex'),
            value: Type.String({ minLength: 1, maxLength: 128 }),
          },
          { additionalProperties: false },
        ),
        Type.Object(
          {
            type: Type.Literal('sha256_prefix'),
            value: Type.String({ pattern: '^[a-f0-9]{8,64}$' }),
          },
          { additionalProperties: false },
        ),
      ]),
    ),
  },
  { additionalProperties: false, $id: 'ProbeEndpointV1' },
);

export const ProbeRecipeSchema = Type.Object(
  {
    slug: Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,63}$' }),
    version: Type.String({ minLength: 1, maxLength: 32 }),
    displayName: Type.String({ minLength: 1, maxLength: 80 }),
    category: Type.Union([
      Type.Literal('ai'),
      Type.Literal('productivity'),
      Type.Literal('communication'),
      Type.Literal('cloud'),
      Type.Literal('other'),
    ]),
    endpoints: Type.Array(ProbeEndpointSchema, { minItems: 1, maxItems: 5 }),
    ttlSeconds: Type.Integer({ minimum: 60, maximum: 600 }),
    expectedAvailability: Type.Union([
      Type.Literal('public'),
      Type.Literal('authenticated_service'),
    ]),
    privacyNotes: Type.Optional(Type.String({ minLength: 1, maxLength: 500 })),
    ownerOptOutUrl: Type.Optional(Type.String({ minLength: 1, maxLength: 2048 })),
    rateBudgetPerHour: Type.Integer({ minimum: 1, maximum: 120 }),
  },
  { additionalProperties: false, $id: 'ProbeRecipeV1' },
);

export type ProbeEndpoint = Static<typeof ProbeEndpointSchema>;
export type ProbeRecipe = Static<typeof ProbeRecipeSchema>;

export type RecipeValidationResult =
  | { readonly ok: true; readonly value: ProbeRecipe }
  | { readonly ok: false; readonly issues: readonly string[] };

export function validateProbeRecipe(input: unknown): RecipeValidationResult {
  if (!Value.Check(ProbeRecipeSchema, input)) {
    return {
      ok: false,
      issues: Array.from(
        Value.Errors(ProbeRecipeSchema, input),
        (error) => `${error.path || '/'}: ${error.message}`,
      ).slice(0, 20),
    };
  }

  const recipe: ProbeRecipe = input;
  const issues: string[] = [];
  const seen = new Set<string>();
  for (const endpoint of recipe.endpoints) {
    const safeUrl = canonicalizePublicUrl(endpoint.url, { mode: 'shared' });
    if (!safeUrl.ok) issues.push(`${endpoint.url}: ${safeUrl.reason}`);
    if (seen.has(endpoint.url)) issues.push(`${endpoint.url}: duplicate endpoint`);
    seen.add(endpoint.url);
    if (endpoint.method === 'HEAD' && endpoint.contentExpectation !== undefined) {
      issues.push(`${endpoint.url}: HEAD cannot declare a body expectation`);
    }
    if (endpoint.contentExpectation !== undefined && endpoint.maxResponseBytes === 0) {
      issues.push(`${endpoint.url}: body expectation requires a positive byte limit`);
    }
    if (
      endpoint.contentExpectation?.type === 'regex' &&
      !isConservativelySafeRegex(endpoint.contentExpectation.value)
    ) {
      issues.push(`${endpoint.url}: regex expectation is not in the safe subset`);
    }
  }

  const optOut = recipe.ownerOptOutUrl;
  if (optOut !== undefined && !canonicalizePublicUrl(optOut, { mode: 'shared' }).ok) {
    issues.push('ownerOptOutUrl: must be a public HTTPS URL');
  }

  return issues.length === 0 ? { ok: true, value: recipe } : { ok: false, issues };
}

export function validateServiceRegistry(inputs: readonly unknown[]):
  | { readonly ok: true; readonly entries: readonly ProbeRecipe[] }
  | {
      readonly ok: false;
      readonly issues: readonly string[];
    } {
  const issues: string[] = [];
  const entries: ProbeRecipe[] = [];
  const slugs = new Set<string>();
  for (const [index, input] of inputs.entries()) {
    const result = validateProbeRecipe(input);
    if (!result.ok) {
      issues.push(...result.issues.map((issue) => `entry[${index}] ${issue}`));
      continue;
    }
    if (slugs.has(result.value.slug)) {
      issues.push(`entry[${index}] duplicate slug: ${result.value.slug}`);
      continue;
    }
    slugs.add(result.value.slug);
    entries.push(result.value);
  }
  return issues.length === 0 ? { ok: true, entries } : { ok: false, issues };
}

function isConservativelySafeRegex(value: string): boolean {
  if (/[\\][1-9]/u.test(value)) return false;
  if (/\([^)]*[+*][^)]*\)[+*{]/u.test(value)) return false;
  if (/(?:\.\*){2,}|(?:\.\+){2,}/u.test(value)) return false;
  try {
    new RegExp(value, 'u');
    return true;
  } catch {
    return false;
  }
}
