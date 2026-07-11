CREATE TABLE IF NOT EXISTS subjects (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('web_resource', 'service_endpoint', 'physical_asset')),
  canonical_key text NOT NULL,
  display_name text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'disabled', 'archived')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz(3) NOT NULL,
  updated_at timestamptz(3) NOT NULL,
  CONSTRAINT subjects_kind_canonical_key_uq UNIQUE (kind, canonical_key)
);

CREATE TABLE IF NOT EXISTS observations (
  id text PRIMARY KEY,
  subject_id text NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('network_probe', 'human_witness')),
  schema_version text NOT NULL CHECK (schema_version = '1.0'),
  captured_at timestamptz(3) NOT NULL,
  expires_at timestamptz(3) NOT NULL,
  payload jsonb NOT NULL,
  observer_key text NOT NULL CHECK (observer_key ~ '^sha256:[a-f0-9]{64}$'),
  idempotency_key text NOT NULL UNIQUE CHECK (idempotency_key ~ '^sha256:[a-f0-9]{64}$'),
  payload_digest text NOT NULL CHECK (payload_digest ~ '^sha256:[a-f0-9]{64}$'),
  delete_token_hash text NOT NULL CHECK (delete_token_hash ~ '^sha256:[a-f0-9]{64}$'),
  received_at timestamptz(3) NOT NULL,
  retracted_at timestamptz(3),
  quarantined boolean NOT NULL DEFAULT false,
  CONSTRAINT observations_expiry_after_capture CHECK (expires_at > captured_at),
  CONSTRAINT observations_payload_id_match CHECK (payload->>'observationId' = id),
  CONSTRAINT observations_payload_subject_match CHECK (payload->>'subjectId' = subject_id),
  CONSTRAINT observations_shared_only CHECK (payload->>'visibility' <> 'local'),
  CONSTRAINT observations_no_installation_id CHECK (
    NOT ((payload->'provenance') ? 'installationEpochId')
  ),
  CONSTRAINT observations_no_client_nonce CHECK (NOT (payload ? 'clientNonce')),
  CONSTRAINT observations_privacy_conversation CHECK (
    payload #> '{privacy,containsConversationText}' = 'false'::jsonb
  ),
  CONSTRAINT observations_privacy_page CHECK (
    payload #> '{privacy,containsPageContent}' = 'false'::jsonb
  ),
  CONSTRAINT observations_privacy_ip CHECK (
    payload #> '{privacy,containsExactIp}' = 'false'::jsonb
  ),
  CONSTRAINT observations_privacy_location CHECK (
    payload #> '{privacy,containsExactLocation}' = 'false'::jsonb
  ),
  CONSTRAINT observations_privacy_free_text CHECK (
    payload #> '{privacy,containsFreeText}' = 'false'::jsonb
  ),
  CONSTRAINT observations_privacy_media CHECK (
    payload #> '{privacy,containsMedia}' = 'false'::jsonb
  )
);

CREATE INDEX IF NOT EXISTS observations_subject_live_idx
  ON observations (subject_id, expires_at, captured_at);

CREATE TABLE IF NOT EXISTS live_snapshots (
  subject_id text PRIMARY KEY REFERENCES subjects(id) ON DELETE CASCADE,
  snapshot jsonb NOT NULL,
  computed_at timestamptz(3) NOT NULL,
  valid_until timestamptz(3) NOT NULL,
  CONSTRAINT live_snapshots_validity CHECK (valid_until >= computed_at)
);

CREATE TABLE IF NOT EXISTS service_recipes (
  slug text PRIMARY KEY,
  subject_id text NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  version text NOT NULL,
  payload jsonb NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz(3) NOT NULL
);

CREATE TABLE IF NOT EXISTS witness_schemas (
  id text NOT NULL,
  version text NOT NULL,
  payload jsonb NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz(3) NOT NULL,
  PRIMARY KEY (id, version)
);

CREATE TABLE IF NOT EXISTS physical_assets (
  id text PRIMARY KEY,
  subject_id text NOT NULL UNIQUE REFERENCES subjects(id) ON DELETE CASCADE,
  registry_version text NOT NULL,
  pilot_id text NOT NULL,
  synthetic boolean NOT NULL,
  payload jsonb NOT NULL,
  updated_at timestamptz(3) NOT NULL
);

CREATE TABLE IF NOT EXISTS observation_flags (
  id text PRIMARY KEY,
  observation_id text NOT NULL REFERENCES observations(id) ON DELETE CASCADE,
  reason_code text NOT NULL,
  created_at timestamptz(3) NOT NULL,
  resolved_at timestamptz(3)
);

CREATE TABLE IF NOT EXISTS software_builds (
  build_id text PRIMARY KEY,
  software_name text NOT NULL,
  version text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'revoked')),
  minimum_protocol_version text NOT NULL,
  created_at timestamptz(3) NOT NULL,
  revoked_at timestamptz(3),
  notes text,
  retention_days integer NOT NULL DEFAULT 30 CHECK (retention_days BETWEEN 1 AND 90)
);
