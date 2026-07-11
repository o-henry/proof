import type { HumanWitnessObservation } from '@nowproof/protocol/browser';

import { API_BASE_URL } from './config.js';
import {
  isAssetRegistry,
  isAssetStatusResponse,
  isErrorEnvelope,
  isObservationAccepted,
  isRetractionResponse,
  isServiceStatusResponse,
  type AssetRegistry,
  type AssetStatusResponse,
  type ObservationAccepted,
  type ServiceStatusResponse,
} from './models.js';

const MAX_API_RESPONSE_CHARACTERS = 524_288;
const API_TIMEOUT_MILLISECONDS = 10_000;

export interface WitnessSubmissionBody {
  readonly observation: HumanWitnessObservation;
  readonly deleteTokenHash: `sha256:${string}`;
  readonly clientGeofenceAttestation: {
    readonly method: 'client_distance_check_v1';
    readonly assetRegistryVersion: string;
  };
}

export async function getAssetRegistry(signal?: AbortSignal): Promise<AssetRegistry> {
  return apiRequest('/v1/assets', isAssetRegistry, signal === undefined ? {} : { signal });
}

export async function getAssetStatus(
  assetId: string,
  signal?: AbortSignal,
): Promise<AssetStatusResponse> {
  return apiRequest(
    `/v1/assets/${encodeURIComponent(assetId)}/status`,
    isAssetStatusResponse,
    signal === undefined ? {} : { signal },
  );
}

export async function getServiceStatus(signal?: AbortSignal): Promise<ServiceStatusResponse> {
  return apiRequest(
    '/v1/services/example-web/status',
    isServiceStatusResponse,
    signal === undefined ? {} : { signal },
  );
}

export async function submitWitness(
  assetId: string,
  body: WitnessSubmissionBody,
  idempotencyKey: string,
): Promise<ObservationAccepted> {
  return apiRequest(`/v1/assets/${encodeURIComponent(assetId)}/witnesses`, isObservationAccepted, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
      'X-NowProof-Protocol': '1.0',
    },
    body: JSON.stringify(body),
  });
}

export async function retractObservation(
  observationId: string,
  deleteToken: string,
): Promise<void> {
  await apiRequest(
    `/v1/observations/${encodeURIComponent(observationId)}/retract`,
    isRetractionResponse,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deleteToken }),
    },
  );
}

async function apiRequest<T>(
  path: string,
  isExpectedResponse: (value: unknown) => value is T,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  const timeoutSignal = AbortSignal.timeout(API_TIMEOUT_MILLISECONDS);
  const signal =
    init.signal === undefined || init.signal === null
      ? timeoutSignal
      : AbortSignal.any([init.signal, timeoutSignal]);
  const response = await fetch(new URL(path, `${API_BASE_URL.toString()}/`), {
    ...init,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers,
    signal,
  });
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new ApiClientError('NP_INVALID_RESPONSE', response.status);
  }
  const source = await response.text();
  if (source.length > MAX_API_RESPONSE_CHARACTERS) {
    throw new ApiClientError('NP_INVALID_RESPONSE', response.status);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(source) as unknown;
  } catch {
    throw new ApiClientError('NP_INVALID_RESPONSE', response.status);
  }

  if (!response.ok) {
    if (isErrorEnvelope(payload)) {
      throw new ApiClientError(payload.error.code, response.status);
    }
    throw new ApiClientError('NP_REQUEST_FAILED', response.status);
  }
  if (!isExpectedResponse(payload)) {
    throw new ApiClientError('NP_INVALID_RESPONSE', response.status);
  }
  return payload;
}

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  public constructor(code: string, statusCode: number) {
    super(code);
    this.name = 'ApiClientError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
