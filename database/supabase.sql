-- Apply once in the SQL Editor of your OWN Supabase project.
-- Audio is public because this catalog contains redistributable CC0/CC BY music.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE TABLE IF NOT EXISTS public.tracks (
  id text PRIMARY KEY,
  source_provider text NOT NULL,
  source_id text NOT NULL,
  search_key text NOT NULL,
  mood text NOT NULL CHECK (mood IN ('Для фокуса', 'Расслабиться', 'Зарядиться', 'Помечтать')),
  payload jsonb NOT NULL CHECK (payload->>'id' = id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_provider, source_id)
);
CREATE INDEX IF NOT EXISTS tracks_mood_id ON public.tracks(mood, id);
CREATE INDEX IF NOT EXISTS tracks_search ON public.tracks USING gin(search_key gin_trgm_ops);
CREATE TABLE IF NOT EXISTS public.import_jobs (
  id text PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('processing', 'ready', 'failed')),
  attempts integer NOT NULL DEFAULT 1,
  message text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tracks, public.import_jobs FROM anon, authenticated;
GRANT ALL ON public.tracks, public.import_jobs TO service_role;
-- No anonymous write policies. Uploading is done only by the server-side importer.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tonik-audio', 'tonik-audio', true, 31457280, ARRAY['audio/mpeg'])
ON CONFLICT (id) DO NOTHING;
COMMIT;
