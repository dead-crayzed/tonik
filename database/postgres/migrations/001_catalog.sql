-- Versioned migration. Do not edit after applying to a database.
-- Column names match the current repository record format in server/catalog/query.mjs.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE TABLE public.tracks (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{1,100}$'),
  source_provider text NOT NULL CHECK (length(btrim(source_provider)) BETWEEN 1 AND 100),
  source_id text NOT NULL CHECK (length(btrim(source_id)) BETWEEN 1 AND 200),
  search_key text NOT NULL CHECK (length(search_key) BETWEEN 1 AND 4000),
  mood text NOT NULL CHECK (mood IN ('Для фокуса', 'Расслабиться', 'Зарядиться', 'Помечтать')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_provider, source_id),
  CONSTRAINT tracks_payload_identity CHECK ((
    jsonb_typeof(payload) = 'object'
    AND payload->>'id' = id
    AND payload->>'mood' = mood
    AND payload->'source'->>'provider' = source_provider
    AND payload->'source'->>'id' = source_id
    AND payload->>'kind' IN ('demo', 'music')
    AND jsonb_typeof(payload->'title') = 'string'
    AND length(btrim(payload->>'title')) > 0
    AND jsonb_typeof(payload->'author') = 'string'
    AND length(btrim(payload->>'author')) > 0
    AND jsonb_typeof(payload->'variants') = 'array'
    AND jsonb_typeof(payload->'license') = 'object'
  ) IS TRUE)
);
CREATE INDEX tracks_mood_id ON public.tracks(mood, id);
CREATE INDEX tracks_search ON public.tracks USING gin(search_key gin_trgm_ops);
CREATE TABLE public.import_jobs (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{1,100}$'),
  status text NOT NULL CHECK (status IN ('processing', 'ready', 'failed')),
  attempts integer NOT NULL DEFAULT 1 CHECK (attempts >= 1),
  message text NOT NULL DEFAULT '' CHECK (length(message) <= 2000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.tracks IS 'Tonik public catalog metadata; audio bytes are stored separately.';
COMMENT ON TABLE public.import_jobs IS 'Administrative import diagnostics; not exposed to the public API role.';
