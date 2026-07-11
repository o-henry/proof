import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { FastifyInstance } from 'fastify';

import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { PostgresObservationRepository } from '../../src/repository/index.js';
import { ingestNetwork, networkObservation } from '../helpers.js';

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl === undefined ? describe.skip : describe;

describeWithDatabase('PostgreSQL repository smoke test', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    if (databaseUrl === undefined) throw new Error('DATABASE_URL is required for this suite.');
    const repository = new PostgresObservationRepository(databaseUrl);
    app = await buildApp({
      config: loadConfig({
        NODE_ENV: 'test',
        DATABASE_URL: databaseUrl,
        LOG_LEVEL: 'silent',
        CORS_ALLOWED_ORIGINS: 'https://app.nowproof.test',
      }),
      repository,
      clock: () => new Date('2026-07-11T04:00:00.000Z'),
      logger: false,
    });
  });

  afterAll(async () => app?.close());

  it('persists, reads, aggregates, and retracts a sanitized observation', async () => {
    const suffix = randomUUID();
    const observation = networkObservation(suffix);
    const accepted = await ingestNetwork(app, observation, `delete-token-${suffix}`);
    expect(accepted.statusCode).toBe(201);

    const status = await app.inject({
      method: 'GET',
      url: '/v1/services/example-web/status',
    });
    expect(status.statusCode).toBe(200);
    expect(status.json<{ snapshot: { status: string } }>().snapshot.status).toBe(
      'insufficient_evidence',
    );

    const retracted = await app.inject({
      method: 'POST',
      url: `/v1/observations/${observation.observationId}/retract`,
      payload: { deleteToken: `delete-token-${suffix}` },
    });
    expect(retracted.statusCode).toBe(200);
  });
});
