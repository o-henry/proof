import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyServerOptions,
} from 'fastify';

import { createErrorEnvelope } from '@nowproof/protocol';

import { ConfigurationError, loadConfig, type ApiConfig } from './config.js';
import { ApiError } from './http/errors.js';
import {
  InMemoryObservationRepository,
  PostgresObservationRepository,
  type ObservationRepository,
} from './repository/index.js';
import { loadRegistries, type RegistryBundle } from './registry/index.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerObservationRoutes } from './routes/observations.js';
import { registerRegistryRoutes } from './routes/registry.js';
import { registerStatusRoutes } from './routes/status.js';

export interface BuildAppOptions {
  readonly config?: ApiConfig;
  readonly repository?: ObservationRepository;
  readonly registries?: RegistryBundle;
  readonly clock?: () => Date;
  readonly logger?: false;
  readonly loggerDestination?: LoggerDestination;
}

export interface LoggerDestination {
  write(message: string): void;
}

type SafeLoggerOptions = Exclude<NonNullable<FastifyServerOptions['logger']>, boolean>;

export async function buildApp(options: BuildAppOptions = {}) {
  const config = options.config ?? loadConfig();
  const clock = options.clock ?? (() => new Date());
  const registries = options.registries ?? (await loadRegistries());
  const repository = options.repository ?? createRepository(config);
  try {
    await repository.ping();
    await repository.syncRegistries(registries);
    await repository.pruneObservations(
      retentionCutoff(clock(), config.rawObservationRetentionDays),
    );
  } catch (error) {
    await repository.close();
    throw error;
  }

  const server = Fastify({
    ajv: {
      customOptions: {
        allErrors: false,
        coerceTypes: false,
        removeAdditional: false,
        useDefaults: false,
      },
    },
    bodyLimit: config.observationMaxBodyBytes,
    disableRequestLogging: true,
    logger:
      options.logger === false ? false : createSafeLoggerOptions(config, options.loggerDestination),
    trustProxy: config.trustProxyHops === 0 ? false : config.trustProxyHops,
  });

  await server.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'no-referrer' },
  });
  await server.register(cors, {
    allowedHeaders: ['content-type', 'idempotency-key', 'x-nowproof-protocol'],
    credentials: false,
    maxAge: 600,
    methods: ['GET', 'POST', 'OPTIONS'],
    origin(origin, callback) {
      callback(null, origin === undefined || config.corsAllowedOrigins.has(origin));
    },
    strictPreflight: true,
  });
  await server.register(rateLimit, {
    global: false,
    keyGenerator: (request) => request.ip,
    max: config.rateLimitMax,
    timeWindow: config.rateLimitWindow,
  });

  server.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    return payload;
  });
  server.addHook('onResponse', async (request, reply) => {
    request.log.info(
      {
        method: request.method,
        requestId: request.id,
        route: request.routeOptions.url ?? 'unmatched',
        statusCode: reply.statusCode,
      },
      'request complete',
    );
  });
  const stopRetentionSweeps = startRetentionSweeps(server, {
    repository,
    clock,
    retentionDays: config.rawObservationRetentionDays,
  });
  server.addHook('onClose', async () => {
    await stopRetentionSweeps();
    await repository.close();
  });

  installErrorHandlers(server);
  registerHealthRoutes(server, { repository, clock });
  registerRegistryRoutes(server, registries);
  registerObservationRoutes(server, { repository, registries, config, clock });
  registerStatusRoutes(server, { repository, registries, config, clock });

  return server;
}

interface RetentionSweepDependencies {
  readonly repository: ObservationRepository;
  readonly clock: () => Date;
  readonly retentionDays: number;
}

const RETENTION_SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1_000;

function retentionCutoff(now: Date, retentionDays: number): Date {
  return new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1_000);
}

function startRetentionSweeps(
  server: FastifyInstance,
  dependencies: RetentionSweepDependencies,
): () => Promise<void> {
  let stopped = false;
  let inFlight: Promise<void> | undefined;
  const run = async (): Promise<void> => {
    try {
      const deletedObservations = await dependencies.repository.pruneObservations(
        retentionCutoff(dependencies.clock(), dependencies.retentionDays),
      );
      if (!stopped && deletedObservations > 0) {
        server.log.info({ deletedObservations }, 'observation retention sweep complete');
      }
    } catch (error) {
      if (!stopped) {
        server.log.error(
          { errorName: error instanceof Error ? error.name : 'UnknownError' },
          'observation retention sweep failed',
        );
      }
    }
  };
  const timer = setInterval(() => {
    if (inFlight !== undefined) return;
    inFlight = run().finally(() => {
      inFlight = undefined;
    });
  }, RETENTION_SWEEP_INTERVAL_MS);
  timer.unref();

  return async () => {
    stopped = true;
    clearInterval(timer);
    await inFlight;
  };
}

function createRepository(config: ApiConfig): ObservationRepository {
  if (config.databaseUrl !== undefined)
    return new PostgresObservationRepository(config.databaseUrl);
  if (config.nodeEnv === 'test' || config.enableDemoFixtures) {
    return new InMemoryObservationRepository();
  }
  throw new ConfigurationError(
    'DATABASE_URL is required unless NODE_ENV=test or ENABLE_DEMO_FIXTURES=true.',
  );
}

function createSafeLoggerOptions(
  config: ApiConfig,
  destination: LoggerDestination | undefined,
): SafeLoggerOptions {
  return {
    level: config.logLevel,
    ...(destination === undefined ? {} : { stream: destination }),
    redact: {
      paths: ['req', 'request', 'headers', 'body', 'query', 'params', 'remoteAddress', 'hostname'],
      remove: true,
    },
    serializers: {
      err(error) {
        return { type: error.name, message: 'request failed', stack: '[redacted]' };
      },
      req(request) {
        return { method: request.method };
      },
      res(reply) {
        return { statusCode: reply.statusCode };
      },
    },
  };
}

function installErrorHandlers(server: FastifyInstance): void {
  server.setNotFoundHandler(
    { preHandler: server.rateLimit({ max: 120, timeWindow: '1 minute' }) },
    async (request, reply) => {
      await reply
        .code(404)
        .type('application/json')
        .send(createErrorEnvelope('NP_ROUTE_NOT_FOUND', [], request.id));
    },
  );

  server.setErrorHandler(async (error: FastifyError, request, reply) => {
    const normalized = normalizeError(error);
    request.log.warn(
      {
        code: normalized.code,
        requestId: request.id,
        route: request.routeOptions.url ?? 'unmatched',
        statusCode: normalized.statusCode,
      },
      'request rejected',
    );
    await reply
      .code(normalized.statusCode)
      .type('application/json')
      .send(createErrorEnvelope(normalized.code, normalized.details, request.id));
  });
}

function normalizeError(error: FastifyError): ApiError {
  if (error instanceof ApiError) return error;
  if (error.statusCode === 429) return new ApiError(429, 'NP_RATE_LIMITED');
  if (error.validation !== undefined) {
    const details = error.validation.slice(0, 20).map((issue) => ({
      path: issue.instancePath === '' ? '/' : issue.instancePath,
      reason: 'failed request schema validation',
    }));
    return new ApiError(400, 'NP_INVALID_OBSERVATION', details);
  }
  if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
    return new ApiError(413, 'NP_INVALID_OBSERVATION', [
      { path: '/', reason: 'request body exceeds the configured limit' },
    ]);
  }
  return new ApiError(500, 'NP_INTERNAL');
}
