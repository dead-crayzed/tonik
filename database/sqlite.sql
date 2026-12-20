CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY,
  source_provider TEXT NOT NULL,
  source_id TEXT NOT NULL,
  search_key TEXT NOT NULL,
  mood TEXT NOT NULL CHECK (mood IN ('Для фокуса', 'Расслабиться', 'Зарядиться', 'Помечтать')),
  payload TEXT NOT NULL CHECK (json_valid(payload) AND json_extract(payload, '$.id') = id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (source_provider, source_id)
);
CREATE INDEX IF NOT EXISTS tracks_mood_id ON tracks(mood, id);
CREATE TABLE IF NOT EXISTS import_jobs (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('processing', 'ready', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 1,
  message TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
PRAGMA user_version = 1;
