export type NodeEnvironment = 'development' | 'test' | 'production';
export type ApiLogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

export interface ApiConfig {
  readonly nodeEnv: NodeEnvironment;
  readonly host: string;
  readonly port: number;
  readonly databaseUrl?: string;
  readonly corsAllowedOrigins: ReadonlySet<string>;
  readonly observationMaxBodyBytes: number;
  readonly logLevel: ApiLogLevel;
  readonly trustProxyHops: number;
  readonly enableDemoFixtures: boolean;
  readonly networkLiveWindowSeconds: number;
  readonly networkMinRegionalObservers: number;
  readonly networkMinGlobalObservers: number;
  readonly networkMinGlobalAsns: number;
  readonly witnessDefaultTtlSeconds: 1800;
  readonly rawObservationRetentionDays: number;
  readonly rateLimitMax: number;
  readonly rateLimitWindow: string;
}

export function loadConfig(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): ApiConfig {
  const nodeEnv = parseNodeEnvironment(environment.NODE_ENV);
  const databaseUrl = nonEmpty(environment.DATABASE_URL);
  if (nodeEnv === 'production' && databaseUrl === undefined) {
    throw new ConfigurationError('DATABASE_URL is required in production.');
  }

  const corsAllowedOrigins = parseOrigins(
    environment.CORS_ALLOWED_ORIGINS ??
      (nodeEnv === 'production' ? '' : 'http://localhost:4173,http://localhost:5173'),
    nodeEnv,
  );
  if (nodeEnv === 'production' && corsAllowedOrigins.size === 0) {
    throw new ConfigurationError('CORS_ALLOWED_ORIGINS is required in production.');
  }

  return {
    nodeEnv,
    host: environment.HOST ?? '127.0.0.1',
    port: parseInteger(environment.PORT, 8787, 1, 65_535, 'PORT'),
    ...(databaseUrl === undefined ? {} : { databaseUrl }),
    corsAllowedOrigins,
    observationMaxBodyBytes: parseInteger(
      environment.OBSERVATION_MAX_BODY_BYTES,
      32_768,
      8_192,
      65_536,
      'OBSERVATION_MAX_BODY_BYTES',
    ),
    logLevel: parseLogLevel(environment.LOG_LEVEL),
    trustProxyHops: parseInteger(environment.TRUST_PROXY_HOPS, 0, 0, 3, 'TRUST_PROXY_HOPS'),
    enableDemoFixtures: parseBoolean(environment.ENABLE_DEMO_FIXTURES, false),
    networkLiveWindowSeconds: parseInteger(
      environment.NETWORK_LIVE_WINDOW_SECONDS,
      300,
      60,
      600,
      'NETWORK_LIVE_WINDOW_SECONDS',
    ),
    networkMinRegionalObservers: parseInteger(
      environment.NETWORK_MIN_REGIONAL_OBSERVERS,
      5,
      2,
      100,
      'NETWORK_MIN_REGIONAL_OBSERVERS',
    ),
    networkMinGlobalObservers: parseInteger(
      environment.NETWORK_MIN_GLOBAL_OBSERVERS,
      20,
      2,
      500,
      'NETWORK_MIN_GLOBAL_OBSERVERS',
    ),
    networkMinGlobalAsns: parseInteger(
      environment.NETWORK_MIN_GLOBAL_ASNS,
      3,
      1,
      100,
      'NETWORK_MIN_GLOBAL_ASNS',
    ),
    witnessDefaultTtlSeconds: 1800,
    rawObservationRetentionDays: parseInteger(
      environment.RAW_OBSERVATION_RETENTION_DAYS,
      30,
      1,
      90,
      'RAW_OBSERVATION_RETENTION_DAYS',
    ),
    rateLimitMax: parseInteger(environment.RATE_LIMIT_MAX, 60, 1, 1_000, 'RATE_LIMIT_MAX'),
    rateLimitWindow: environment.RATE_LIMIT_WINDOW ?? '1 minute',
  };
}

function parseNodeEnvironment(value: string | undefined): NodeEnvironment {
  const normalized = value ?? 'development';
  if (normalized === 'development' || normalized === 'test' || normalized === 'production') {
    return normalized;
  }
  throw new ConfigurationError('NODE_ENV must be development, test, or production.');
}

function parseOrigins(value: string, nodeEnv: NodeEnvironment): ReadonlySet<string> {
  const origins = new Set<string>();
  for (const candidate of value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)) {
    if (candidate === '*') throw new ConfigurationError('Wildcard CORS origins are forbidden.');
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new ConfigurationError(`Invalid CORS origin: ${candidate}`);
    }
    if (!['http:', 'https:', 'chrome-extension:'].includes(parsed.protocol)) {
      throw new ConfigurationError(`Unsupported CORS origin protocol: ${parsed.protocol}`);
    }
    const isChromeExtension = parsed.protocol === 'chrome-extension:';
    if (
      parsed.username !== '' ||
      parsed.password !== '' ||
      !['', '/'].includes(parsed.pathname) ||
      parsed.search !== '' ||
      parsed.hash !== ''
    ) {
      throw new ConfigurationError(`CORS entries must be origins without paths: ${candidate}`);
    }
    if (
      nodeEnv === 'production' &&
      parsed.protocol === 'http:' &&
      parsed.hostname !== 'localhost'
    ) {
      throw new ConfigurationError(`Production web origins must use HTTPS: ${candidate}`);
    }
    if (isChromeExtension && !/^[a-p]{32}$/u.test(parsed.hostname)) {
      throw new ConfigurationError(`Invalid Chrome extension origin: ${candidate}`);
    }
    origins.add(isChromeExtension ? `chrome-extension://${parsed.host}` : parsed.origin);
  }
  return origins;
}

function parseInteger(
  value: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
  name: string,
): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new ConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new ConfigurationError('Boolean environment values must be true or false.');
}

function parseLogLevel(value: string | undefined): ApiLogLevel {
  const normalized = value ?? 'info';
  if (['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].includes(normalized)) {
    return normalized as ApiLogLevel;
  }
  throw new ConfigurationError('LOG_LEVEL is invalid.');
}

function nonEmpty(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized === '' ? undefined : normalized;
}

export class ConfigurationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}
