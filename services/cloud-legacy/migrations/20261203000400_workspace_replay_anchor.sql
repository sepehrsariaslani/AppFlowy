-- Explicit maintenance-only enrollment. No automatic backfill or adoption
-- of an observed Redis generation. Keep the experimental flag off until a
-- verified baseline and a coordinated deployment exist.
CREATE TABLE af_workspace_replay_anchor (
  workspace_id uuid PRIMARY KEY REFERENCES af_workspace(workspace_id) ON DELETE CASCADE,
  generation uuid NOT NULL CHECK (generation <> '00000000-0000-0000-0000-000000000000'::uuid),
  first_ms bigint NOT NULL CHECK (first_ms >= 0),
  first_seq integer NOT NULL CHECK (first_seq BETWEEN 0 AND 65535),
  high_water_ms bigint NOT NULL CHECK (high_water_ms >= 0),
  high_water_seq integer NOT NULL CHECK (high_water_seq BETWEEN 0 AND 65535),
  baseline_reference text NOT NULL CHECK (length(trim(baseline_reference)) > 0),
  enrolled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((first_ms, first_seq) > (0, 0)),
  CHECK ((high_water_ms, high_water_seq) >= (first_ms, first_seq))
);
