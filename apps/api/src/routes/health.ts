import type { FastifyInstance } from 'fastify';

import { ApiError } from '../http/errors.js';
import { ErrorEnvelopeSchema, HealthResponseSchema } from '../http/schemas.js';
import type { ObservationRepository } from '../repository/index.js';

export interface HealthRouteDependencies {
  readonly repository: ObservationRepository;
  readonly clock: () => Date;
}

export function registerHealthRoutes(
  server: FastifyInstance,
  dependencies: HealthRouteDependencies,
): void {
  server.get(
    '/healthz',
    {
      schema: {
        response: { 200: HealthResponseSchema },
      },
    },
    () => healthResponse(dependencies.clock()),
  );

  server.get(
    '/readyz',
    {
      schema: {
        response: { 200: HealthResponseSchema, 503: ErrorEnvelopeSchema },
      },
    },
    async () => {
      try {
        await dependencies.repository.ping();
      } catch {
        throw new ApiError(503, 'NP_INTERNAL');
      }
      return healthResponse(dependencies.clock());
    },
  );
}

function healthResponse(now: Date) {
  return {
    status: 'ok' as const,
    service: 'nowproof-api' as const,
    version: '0.1.0' as const,
    time: now.toISOString(),
  };
}
