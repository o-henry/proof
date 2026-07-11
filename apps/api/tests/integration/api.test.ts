import { afterEach, describe, expect, it } from 'vitest';

import type { FastifyInstance } from 'fastify';

import {
  createTestApp,
  ingestNetwork,
  ingestWitness,
  mutableClock,
  networkObservation,
  witnessObservation,
} from '../helpers.js';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('NowProof API', () => {
  it('serves health with restrictive headers and an exact CORS allowlist', async () => {
    ({ app } = await createTestApp({ logger: false }));
    const allowed = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { origin: 'https://app.nowproof.test' },
    });

    expect(allowed.statusCode).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.nowproof.test');
    expect(allowed.headers['content-security-policy']).toContain("default-src 'none'");
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['referrer-policy']).toBe('no-referrer');
    expect(allowed.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
    expect(allowed.headers['cache-control']).toBe('no-store');

    const denied = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { origin: 'https://attacker.test' },
    });
    expect(denied.statusCode).toBe(200);
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('exposes only the reviewed service and clearly labelled synthetic assets', async () => {
    ({ app } = await createTestApp({ logger: false }));
    const services = await app.inject({ method: 'GET', url: '/v1/registry/services' });
    const assets = await app.inject({ method: 'GET', url: '/v1/assets' });

    expect(services.statusCode).toBe(200);
    expect(services.json<{ services: unknown[] }>().services).toHaveLength(1);
    const assetPayload = assets.json<{ synthetic: boolean; assets: unknown[]; notice: unknown }>();
    expect(assetPayload.synthetic).toBe(true);
    expect(assetPayload.assets).toHaveLength(5);
    expect(assetPayload.notice).toBeDefined();
  });

  it('ingests idempotently and strips linkable client fields before storage', async () => {
    const context = await createTestApp({ logger: false });
    app = context.app;
    const observation = networkObservation('privacy-01');
    const first = await ingestNetwork(app, observation);
    const replay = await ingestNetwork(app, observation);

    expect(first.statusCode).toBe(201);
    expect(replay.statusCode).toBe(200);
    expect(replay.json<{ replayed: boolean }>().replayed).toBe(true);
    const stored = JSON.stringify(context.repository.inspectStoredObservations());
    expect(stored).not.toContain(observation.provenance.installationEpochId);
    expect(stored).not.toContain(observation.clientNonce);
    expect(stored).not.toContain('delete-token-network-0001');
    expect(stored).toContain('sha256:');
  });

  it('rejects nonce conflicts, unknown subjects, expired evidence, and extra private fields', async () => {
    const context = await createTestApp({ logger: false });
    app = context.app;
    const accepted = networkObservation('conflict-01');
    expect((await ingestNetwork(app, accepted)).statusCode).toBe(201);

    const conflicting = networkObservation('conflict-02', {
      clientNonce: accepted.clientNonce ?? 'missing-client-nonce',
      provenance: accepted.provenance,
    });
    expect((await ingestNetwork(app, conflicting)).statusCode).toBe(409);

    const unknown = networkObservation('unknown-01', { subjectId: 'service:not-registered' });
    expect((await ingestNetwork(app, unknown)).statusCode).toBe(404);

    const expired = networkObservation('expired-01', {
      capturedAt: '2026-07-11T03:50:00.000Z',
      expiresAt: '2026-07-11T03:55:00.000Z',
    });
    expect((await ingestNetwork(app, expired)).statusCode).toBe(410);

    const privateField = structuredClone(networkObservation('private-01')) as unknown as Record<
      string,
      unknown
    >;
    privateField.exactIp = '203.0.113.10';
    const privateResponse = await app.inject({
      method: 'POST',
      url: '/v1/observations',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': 'private-field-nonce-0001',
        'x-nowproof-protocol': '1.0',
      },
      payload: {
        observation: privateField,
        deleteTokenHash: `sha256:${'a'.repeat(64)}`,
      },
    });
    expect(privateResponse.statusCode).toBe(400);
    expect(context.repository.inspectStoredObservations()).toHaveLength(1);
  });

  it('fails closed to insufficient network evidence for a single observer', async () => {
    ({ app } = await createTestApp({ logger: false }));
    expect((await ingestNetwork(app, networkObservation('status-01'))).statusCode).toBe(201);
    const response = await app.inject({
      method: 'GET',
      url: '/v1/services/example-web/status',
    });

    expect(response.statusCode).toBe(200);
    expect(
      response.json<{ snapshot: { status: string; independentObservers: number } }>().snapshot,
    ).toMatchObject({ status: 'insufficient_evidence', independentObservers: 1 });
  });

  it('prunes raw observations after the configured retention window', async () => {
    const context = await createTestApp({ logger: false });
    app = context.app;
    const observation = networkObservation('retention-01');
    expect((await ingestNetwork(app, observation)).statusCode).toBe(201);

    const deleted = await context.repository.pruneObservations(
      new Date('2026-08-11T04:00:00.001Z'),
    );
    expect(deleted).toBe(1);
    expect(context.repository.inspectStoredObservations()).toHaveLength(0);

    // Pruning also releases the idempotency index so an accepted retry is not
    // permanently blocked after the retained record has been deleted.
    expect((await ingestNetwork(app, observation)).statusCode).toBe(201);
  });

  it('deduplicates witnesses, corroborates independent reports, exposes conflict, and expires', async () => {
    ({ app } = await createTestApp({ logger: false }));
    const first = witnessObservation('w1', 'working', 'same-installation-epoch-0001');
    const duplicate = witnessObservation('w2', 'working', 'same-installation-epoch-0001');
    const independent = witnessObservation('w3', 'working', 'independent-installation-0002');
    const conflicting = witnessObservation('w4', 'broken', 'independent-installation-0003');

    expect((await ingestWitness(app, first, 'delete-token-witness-0001')).statusCode).toBe(201);
    expect((await ingestWitness(app, duplicate, 'delete-token-witness-0002')).statusCode).toBe(201);
    let status = await witnessStatus(app);
    expect(status.witness).toMatchObject({ status: 'single_witness', independentObservers: 1 });

    expect((await ingestWitness(app, independent, 'delete-token-witness-0003')).statusCode).toBe(
      201,
    );
    status = await witnessStatus(app);
    expect(status.witness).toMatchObject({
      status: 'corroborated',
      stateCode: 'working',
      independentObservers: 2,
    });

    expect((await ingestWitness(app, conflicting, 'delete-token-witness-0004')).statusCode).toBe(
      201,
    );
    status = await witnessStatus(app);
    expect(status.witness.status).toBe('conflicting');

    mutableClock.now = new Date('2026-07-11T04:31:00.000Z');
    status = await witnessStatus(app);
    expect(status.witness).toMatchObject({ status: 'expired', independentObservers: 0 });
  });

  it('requires the exact active registry attestation for witness submission', async () => {
    ({ app } = await createTestApp({ logger: false }));
    const observation = witnessObservation('attestation-01');
    const response = await app.inject({
      method: 'POST',
      url: `/v1/assets/${observation.value.assetId}/witnesses`,
      headers: {
        'content-type': 'application/json',
        'idempotency-key': observation.clientNonce ?? '',
        'x-nowproof-protocol': '1.0',
      },
      payload: {
        observation,
        deleteTokenHash: `sha256:${'b'.repeat(64)}`,
        clientGeofenceAttestation: {
          method: 'client_distance_check_v1',
          assetRegistryVersion: 'stale-version',
        },
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('NP_GEOFENCE_REQUIRED');
  });

  it('retracts with the client-held secret without revealing observation existence', async () => {
    ({ app } = await createTestApp({ logger: false }));
    const observation = networkObservation('retract-01');
    const deleteToken = 'client-held-delete-token-0001';
    expect((await ingestNetwork(app, observation, deleteToken)).statusCode).toBe(201);

    const denied = await app.inject({
      method: 'POST',
      url: `/v1/observations/${observation.observationId}/retract`,
      payload: { deleteToken: 'incorrect-delete-token-0001' },
    });
    expect(denied.statusCode).toBe(403);

    const accepted = await app.inject({
      method: 'POST',
      url: `/v1/observations/${observation.observationId}/retract`,
      payload: { deleteToken },
    });
    const repeated = await app.inject({
      method: 'POST',
      url: `/v1/observations/${observation.observationId}/retract`,
      payload: { deleteToken },
    });
    expect(accepted.statusCode).toBe(200);
    expect(repeated.statusCode).toBe(200);
  });

  it('never writes body, header, query, IP, installation, nonce, or token values to logs', async () => {
    const lines: string[] = [];
    ({ app } = await createTestApp({
      loggerDestination: { write: (message) => lines.push(message) },
    }));
    const observation = networkObservation('log-secret-01');
    await ingestNetwork(app, observation, 'super-secret-delete-token-0001');
    await app.inject({
      method: 'GET',
      url: '/missing?secret_query=do-not-log',
      headers: { authorization: 'Bearer do-not-log', 'x-forwarded-for': '203.0.113.99' },
    });
    const output = lines.join('');

    expect(output).not.toContain(observation.provenance.installationEpochId);
    expect(output).not.toContain(observation.clientNonce);
    expect(output).not.toContain('super-secret-delete-token-0001');
    expect(output).not.toContain('secret_query');
    expect(output).not.toContain('Bearer');
    expect(output).not.toContain('203.0.113.99');
    expect(output).toContain('request complete');
  });

  it('returns a stable envelope for unknown routes without reflecting the URL', async () => {
    ({ app } = await createTestApp({ logger: false }));
    const response = await app.inject({ method: 'GET', url: '/not-real?secret=hidden' });

    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain('secret=hidden');
    expect(response.json<{ error: { code: string } }>().error.code).toBe('NP_ROUTE_NOT_FOUND');
  });
});

async function witnessStatus(currentApp: FastifyInstance) {
  const response = await currentApp.inject({
    method: 'GET',
    url: '/v1/assets/pilot:demo-campus:elevator-a/status',
  });
  expect(response.statusCode).toBe(200);
  return response.json<{
    witness: {
      status: string;
      stateCode?: string;
      independentObservers: number;
    };
  }>();
}
