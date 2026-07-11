export const errorCodes = [
  'NP_INVALID_OBSERVATION',
  'NP_UNSUPPORTED_SCHEMA_VERSION',
  'NP_UNSAFE_TARGET',
  'NP_SUBJECT_NOT_FOUND',
  'NP_RECIPE_NOT_FOUND',
  'NP_ASSET_NOT_FOUND',
  'NP_GEOFENCE_REQUIRED',
  'NP_RATE_LIMITED',
  'NP_DUPLICATE_OBSERVATION',
  'NP_OBSERVATION_EXPIRED',
  'NP_RETRACTION_DENIED',
  'NP_INSUFFICIENT_EVIDENCE',
  'NP_BUILD_REVOKED',
  'NP_ROUTE_NOT_FOUND',
  'NP_INTERNAL',
] as const;

export type NowProofErrorCode = (typeof errorCodes)[number];

export interface ValidationIssue {
  readonly path: string;
  readonly reason: string;
}

export interface ErrorEnvelope {
  readonly error: {
    readonly code: NowProofErrorCode;
    readonly message: string;
    readonly details: readonly ValidationIssue[];
    readonly requestId?: string;
  };
}

const publicMessages: Readonly<Record<NowProofErrorCode, string>> = {
  NP_INVALID_OBSERVATION: 'Observation payload failed validation.',
  NP_UNSUPPORTED_SCHEMA_VERSION: 'The observation schema version is not supported.',
  NP_UNSAFE_TARGET: 'The requested target is not allowed.',
  NP_SUBJECT_NOT_FOUND: 'The requested subject was not found.',
  NP_RECIPE_NOT_FOUND: 'The requested probe recipe was not found.',
  NP_ASSET_NOT_FOUND: 'The requested physical asset was not found.',
  NP_GEOFENCE_REQUIRED: 'A local proximity check is required for this report.',
  NP_RATE_LIMITED: 'Too many observations were submitted. Try again later.',
  NP_DUPLICATE_OBSERVATION: 'This observation was already received.',
  NP_OBSERVATION_EXPIRED: 'The observation expired before it could be accepted.',
  NP_RETRACTION_DENIED: 'The observation could not be retracted.',
  NP_INSUFFICIENT_EVIDENCE: 'There is not enough independent evidence.',
  NP_BUILD_REVOKED: 'This client build is no longer accepted.',
  NP_ROUTE_NOT_FOUND: 'The requested API route was not found.',
  NP_INTERNAL: 'The request could not be completed.',
};

export function createErrorEnvelope(
  code: NowProofErrorCode,
  details: readonly ValidationIssue[] = [],
  requestId?: string,
): ErrorEnvelope {
  return {
    error: {
      code,
      message: publicMessages[code],
      details,
      ...(requestId === undefined ? {} : { requestId }),
    },
  };
}
