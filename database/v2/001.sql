-- Shared SQLite/PostgreSQL schema. Times are UTC milliseconds.
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('listener','artist','admin')),
 blocked INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0,1)), created BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
 token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, expires BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS artists (
 id TEXT PRIMARY KEY, owner_id TEXT UNIQUE REFERENCES users ON DELETE CASCADE, name TEXT NOT NULL,
 bio TEXT NOT NULL DEFAULT '', genres TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT '', banner TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS tracks (
 id TEXT PRIMARY KEY, artist_id TEXT NOT NULL REFERENCES artists ON DELETE CASCADE,
 title TEXT NOT NULL, genre TEXT NOT NULL, mood TEXT NOT NULL, search_key TEXT NOT NULL,
 story TEXT NOT NULL DEFAULT '', image TEXT NOT NULL, duration DOUBLE PRECISION NOT NULL DEFAULT 0,
 kind TEXT NOT NULL CHECK(kind IN ('demo','music')), credits TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('draft','published','blocked')), rights INTEGER NOT NULL DEFAULT 0,
 reason TEXT NOT NULL DEFAULT '', created BIGINT NOT NULL,
 imported INTEGER NOT NULL DEFAULT 0, present INTEGER NOT NULL DEFAULT 1, fingerprint TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS tracks_artist ON tracks(artist_id,created);
CREATE INDEX IF NOT EXISTS tracks_public ON tracks(state,present,created);
CREATE INDEX IF NOT EXISTS tracks_mood ON tracks(mood,state);
CREATE TABLE IF NOT EXISTS audio_variants (
 track_id TEXT NOT NULL REFERENCES tracks ON DELETE CASCADE, bitrate INTEGER NOT NULL,
 url TEXT NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY(track_id,bitrate)
);
CREATE TABLE IF NOT EXISTS favorites (
 user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, track_id TEXT NOT NULL REFERENCES tracks ON DELETE CASCADE,
 created BIGINT NOT NULL, PRIMARY KEY(user_id,track_id)
);
CREATE INDEX IF NOT EXISTS favorites_track ON favorites(track_id);
CREATE TABLE IF NOT EXISTS follows (
 user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, artist_id TEXT NOT NULL REFERENCES artists ON DELETE CASCADE,
 PRIMARY KEY(user_id,artist_id)
);
CREATE INDEX IF NOT EXISTS follows_artist ON follows(artist_id);
CREATE TABLE IF NOT EXISTS playlists (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, title TEXT NOT NULL,
 image TEXT NOT NULL DEFAULT '', created BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS playlists_user ON playlists(user_id);
CREATE TABLE IF NOT EXISTS playlist_tracks (
 playlist_id TEXT NOT NULL REFERENCES playlists ON DELETE CASCADE, track_id TEXT NOT NULL REFERENCES tracks ON DELETE CASCADE,
 position INTEGER NOT NULL, PRIMARY KEY(playlist_id,track_id), UNIQUE(playlist_id,position)
);
CREATE TABLE IF NOT EXISTS listen_history (
 user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, track_id TEXT NOT NULL REFERENCES tracks ON DELETE CASCADE,
 played BIGINT NOT NULL, progress DOUBLE PRECISION NOT NULL DEFAULT 0, plays INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(user_id,track_id)
);
CREATE INDEX IF NOT EXISTS history_user ON listen_history(user_id,played);
CREATE INDEX IF NOT EXISTS history_track ON listen_history(track_id);
CREATE TABLE IF NOT EXISTS reports (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, track_id TEXT NOT NULL REFERENCES tracks ON DELETE CASCADE,
 message TEXT NOT NULL, created BIGINT NOT NULL, UNIQUE(user_id,track_id)
);
CREATE TABLE IF NOT EXISTS moderation_log (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users, action TEXT NOT NULL, target TEXT NOT NULL,
 reason TEXT NOT NULL, created BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS media (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, bytes INTEGER NOT NULL, created BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS media_owner ON media(owner_id);
CREATE TABLE IF NOT EXISTS migration_log (name TEXT PRIMARY KEY, created BIGINT NOT NULL);
