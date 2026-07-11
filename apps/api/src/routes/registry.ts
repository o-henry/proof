import type { FastifyInstance } from 'fastify';

import { ApiError } from '../http/errors.js';
import {
  AssetDetailResponseSchema,
  AssetParamsSchema,
  AssetRegistryResponseSchema,
  ErrorEnvelopeSchema,
  ServicesResponseSchema,
  WitnessSchemasResponseSchema,
  type AssetParams,
} from '../http/schemas.js';
import type { RegistryBundle } from '../registry/index.js';

export function registerRegistryRoutes(server: FastifyInstance, registries: RegistryBundle): void {
  server.get(
    '/v1/registry/services',
    { schema: { response: { 200: ServicesResponseSchema } } },
    () => ({ services: registries.services }),
  );

  server.get(
    '/v1/registry/witness-schemas',
    { schema: { response: { 200: WitnessSchemasResponseSchema } } },
    () => ({ witnessSchemas: registries.witnessSchemas }),
  );

  server.get(
    '/v1/assets',
    { schema: { response: { 200: AssetRegistryResponseSchema } } },
    () => registries.assetRegistry,
  );

  server.get<{ Params: AssetParams }>(
    '/v1/assets/:assetId',
    {
      schema: {
        params: AssetParamsSchema,
        response: { 200: AssetDetailResponseSchema, 404: ErrorEnvelopeSchema },
      },
    },
    (request) => {
      const asset = registries.assetRegistry.assets.find(
        (candidate) => candidate.id === request.params.assetId,
      );
      if (asset === undefined) throw new ApiError(404, 'NP_ASSET_NOT_FOUND');
      return {
        asset,
        registryVersion: registries.assetRegistry.registryVersion,
        synthetic: registries.assetRegistry.synthetic,
        notice: registries.assetRegistry.notice,
      };
    },
  );
}
