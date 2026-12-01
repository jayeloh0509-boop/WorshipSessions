const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('./databasePath');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Register search preprocessing UDFs
db.function('search_text', (text) => text || '');
db.function('search_lyrics', (content) => {
  if (!content) return '';
  // Strip chords [Am] and directives {title: ...}
  return content
    .replace(/\[.*?\]/g, '')
    .replace(/\{.*?\}/g, '')
    .trim();
});

const { pinyin } = require('pinyin-pro');
// Space-stripped, toneless, lowercase romanization for full-syllable pinyin search.
// Non-Chinese text passes through unchanged (then space-stripped/lowercased).
db.function('search_pinyin', (text) => {
  if (!text) return '';
  const romanized = pinyin(text, { toneType: 'none', type: 'string', nonZh: 'consecutive' });
  return romanized.replace(/\s+/g, '').toLowerCase();
});

// One-time migration: FTS5 can't ALTER ADD COLUMN. If songs_search predates the
// pinyin column, drop it + its triggers so the CREATE below rebuilds the new schema
// and the empty-table backfill repopulates (incl. pinyin).
{
  const ftsRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='songs_search'").get();
  if (ftsRow && !/\bpinyin\b/.test(ftsRow.sql)) {
    db.exec(`
      DROP TRIGGER IF EXISTS songs_search_insert;
      DROP TRIGGER IF EXISTS songs_search_delete;
      DROP TRIGGER IF EXISTS songs_search_update;
      DROP TABLE IF EXISTS songs_search;
    `);
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT DEFAULT 'user',
    disabled      INTEGER DEFAULT 0,
    gemini_api_key TEXT DEFAULT NULL,
    gemini_prompt  TEXT DEFAULT NULL,
    preferred_languages TEXT DEFAULT NULL,
    gemini_model   TEXT DEFAULT NULL,
    created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS songs (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER REFERENCES users(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    artist          TEXT DEFAULT '',
    key             TEXT DEFAULT '',
    content         TEXT NOT NULL,
    visibility      TEXT DEFAULT 'public',
    parent_id       INTEGER REFERENCES songs(id) ON DELETE SET NULL,
    youtube_url     TEXT DEFAULT NULL,
    format_detected TEXT DEFAULT NULL,
    bpm             INTEGER DEFAULT NULL,
    tags            TEXT DEFAULT NULL,
    language        TEXT NOT NULL DEFAULT '',
    status          TEXT DEFAULT 'active',
    content_hash    TEXT DEFAULT NULL,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS song_requests (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    artist       TEXT NOT NULL DEFAULT '',
    notes        TEXT NOT NULL DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'fulfilled', 'declined')),
    song_id      INTEGER REFERENCES songs(id) ON DELETE SET NULL,
    resolved_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
    resolved_at  DATETIME,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS song_requests_requester_idx ON song_requests(requester_id, id DESC);
  CREATE INDEX IF NOT EXISTS song_requests_song_idx ON song_requests(song_id);

  CREATE TABLE IF NOT EXISTS setlists (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    visibility TEXT DEFAULT 'private',
    event_date TEXT DEFAULT NULL,
    rehearsal_notes TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS setlist_songs (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    setlist_id       INTEGER REFERENCES setlists(id) ON DELETE CASCADE,
    song_id          INTEGER REFERENCES songs(id) ON DELETE SET NULL,
    position         INTEGER NOT NULL,
    transpose        INTEGER DEFAULT 0,
    nashville        INTEGER DEFAULT 0,
    font             INTEGER DEFAULT NULL,
    two_col          INTEGER DEFAULT NULL,
    content_override TEXT DEFAULT NULL,
    performance_key  TEXT DEFAULT NULL,
    song_notes       TEXT DEFAULT '',
    transition_notes TEXT DEFAULT '',
    arrangement_confirmed INTEGER DEFAULT 0,
    key_confirmed        INTEGER DEFAULT 0,
    transition_rehearsed INTEGER DEFAULT 0,
    chart_verified      INTEGER DEFAULT 0,
    section_id       INTEGER REFERENCES setlist_sections(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS setlist_sections (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    setlist_id INTEGER NOT NULL REFERENCES setlists(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    position   INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS invites (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    code       TEXT UNIQUE NOT NULL,
    created_by INTEGER REFERENCES users(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    used_by    INTEGER REFERENCES users(id) DEFAULT NULL,
    used_at    DATETIME DEFAULT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS changelog_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    published_at DATETIME DEFAULT NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- FTS5 Search Index
  CREATE VIRTUAL TABLE IF NOT EXISTS songs_search USING fts5(
    title, artist, lyrics, pinyin, tokenize='trigram'
  );

  -- Synchronization Triggers
  CREATE TRIGGER IF NOT EXISTS songs_search_insert AFTER INSERT ON songs BEGIN
    INSERT INTO songs_search(rowid, title, artist, lyrics, pinyin)
    VALUES (new.id, search_text(new.title), search_text(new.artist), search_lyrics(new.content),
            search_pinyin(new.title || ' ' || new.artist));
  END;

  CREATE TRIGGER IF NOT EXISTS songs_search_delete AFTER DELETE ON songs BEGIN
    DELETE FROM songs_search WHERE rowid = old.id;
  END;

  CREATE TRIGGER IF NOT EXISTS songs_search_update AFTER UPDATE ON songs BEGIN
    UPDATE songs_search SET
      title = search_text(new.title),
      artist = search_text(new.artist),
      lyrics = search_lyrics(new.content),
      pinyin = search_pinyin(new.title || ' ' || new.artist)
    WHERE rowid = old.id;
  END;
`);

// Backfill index if empty
{
  const count = db.prepare('SELECT COUNT(*) as count FROM songs_search').get().count;
  if (count === 0) {
    db.prepare(
      `
      INSERT INTO songs_search(rowid, title, artist, lyrics, pinyin)
      SELECT id, search_text(title), search_text(artist), search_lyrics(content),
             search_pinyin(title || ' ' || artist) FROM songs
    `,
    ).run();
  }
}

// Indexes for common queries
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_songs_user_status ON songs(user_id, status);
  CREATE INDEX IF NOT EXISTS idx_songs_visibility_status ON songs(visibility, status);
  CREATE INDEX IF NOT EXISTS idx_songs_parent_id ON songs(parent_id);
  CREATE INDEX IF NOT EXISTS idx_setlists_user ON setlists(user_id);
  CREATE INDEX IF NOT EXISTS idx_setlist_songs_setlist ON setlist_songs(setlist_id, position);
  CREATE INDEX IF NOT EXISTS idx_songs_language ON songs(language);
`);

// Seed data
db.prepare("UPDATE users SET role = 'owner' WHERE id = (SELECT MIN(id) FROM users)").run();

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

function setSetting(key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value));
}

function isRegistrationAllowed() {
  return getSetting('allow_registration') === '1';
}

{
  const existing = db.prepare("SELECT value FROM settings WHERE key = 'allow_registration'").get();
  if (!existing) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('allow_registration', '0')").run();
  }
}

// Migrate: add gemini_model column if missing (for existing databases)
{
  const cols = db
    .prepare('PRAGMA table_info(users)')
    .all()
    .map((c) => c.name);
  if (!cols.includes('gemini_model')) {
    db.exec('ALTER TABLE users ADD COLUMN gemini_model TEXT DEFAULT NULL');
  }
}

// Migrate setlists for rehearsal notes
{
  const cols = db
    .prepare('PRAGMA table_info(setlists)')
    .all()
    .map((c) => c.name);
  if (!cols.includes('rehearsal_notes')) {
    db.exec("ALTER TABLE setlists ADD COLUMN rehearsal_notes TEXT DEFAULT ''");
  }
}

// Migrate setlists for service-flow sections.
{
  db.exec(`CREATE TABLE IF NOT EXISTS setlist_sections (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    setlist_id INTEGER NOT NULL REFERENCES setlists(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    position   INTEGER NOT NULL
  )`);
  const cols = db.prepare('PRAGMA table_info(setlist_songs)').all().map((c) => c.name);
  if (!cols.includes('section_id')) {
    db.exec('ALTER TABLE setlist_songs ADD COLUMN section_id INTEGER REFERENCES setlist_sections(id) ON DELETE SET NULL');
  }
  for (const column of ['arrangement_confirmed', 'key_confirmed', 'transition_rehearsed', 'chart_verified']) {
    if (!cols.includes(column)) db.exec(`ALTER TABLE setlist_songs ADD COLUMN ${column} INTEGER DEFAULT 0`);
  }
}

// Preserve setlist entries when their library song is deleted.
{
  const table = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'setlist_songs'").get();
  if (table && /song_id[^,]*REFERENCES songs\(id\) ON DELETE CASCADE/i.test(table.sql)) {
    const foreignKeys = db.pragma('foreign_keys');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      ALTER TABLE setlist_songs RENAME TO setlist_songs_legacy;
      CREATE TABLE setlist_songs (
        id               INTEGER PRIMARY KEY AUTOINCREMENT,
        setlist_id       INTEGER REFERENCES setlists(id) ON DELETE CASCADE,
        song_id          INTEGER REFERENCES songs(id) ON DELETE SET NULL,
        position         INTEGER NOT NULL,
        transpose        INTEGER DEFAULT 0,
        nashville        INTEGER DEFAULT 0,
        font             INTEGER DEFAULT NULL,
        two_col          INTEGER DEFAULT NULL,
        content_override TEXT DEFAULT NULL,
        performance_key  TEXT DEFAULT NULL,
        song_notes       TEXT DEFAULT '',
        transition_notes TEXT DEFAULT '',
        arrangement_confirmed INTEGER DEFAULT 0,
        key_confirmed        INTEGER DEFAULT 0,
        transition_rehearsed INTEGER DEFAULT 0,
        chart_verified      INTEGER DEFAULT 0,
        section_id       INTEGER REFERENCES setlist_sections(id) ON DELETE SET NULL
      );
      INSERT INTO setlist_songs
        (id, setlist_id, song_id, position, transpose, nashville, font, two_col, content_override, performance_key, song_notes, transition_notes, arrangement_confirmed, key_confirmed, transition_rehearsed, chart_verified, section_id)
      SELECT id, setlist_id, song_id, position, transpose, nashville, font, two_col, content_override, performance_key, song_notes, transition_notes, arrangement_confirmed, key_confirmed, transition_rehearsed, chart_verified, section_id
      FROM setlist_songs_legacy;
      DROP TABLE setlist_songs_legacy;
    `);
    if (foreignKeys[0].foreign_keys) db.pragma('foreign_keys = ON');
  }
}

// Migrate setlist_songs for font and two_col
{
  const cols = db
    .prepare('PRAGMA table_info(setlist_songs)')
    .all()
    .map((c) => c.name);
  if (!cols.includes('font')) {
    db.exec('ALTER TABLE setlist_songs ADD COLUMN font INTEGER DEFAULT NULL');
  }
  if (!cols.includes('two_col')) {
    db.exec('ALTER TABLE setlist_songs ADD COLUMN two_col INTEGER DEFAULT NULL');
  }
  if (!cols.includes('performance_key')) {
    db.exec('ALTER TABLE setlist_songs ADD COLUMN performance_key TEXT DEFAULT NULL');
  }
  if (!cols.includes('song_notes')) {
    db.exec("ALTER TABLE setlist_songs ADD COLUMN song_notes TEXT DEFAULT ''");
  }
  if (!cols.includes('transition_notes')) {
    db.exec("ALTER TABLE setlist_songs ADD COLUMN transition_notes TEXT DEFAULT ''");
  }
}

// Migrate checklist fields for existing databases.
{
  const cols = db.prepare('PRAGMA table_info(setlist_songs)').all().map((c) => c.name);
  for (const column of ['arrangement_confirmed', 'key_confirmed', 'transition_rehearsed', 'chart_verified']) {
    if (!cols.includes(column)) db.exec(`ALTER TABLE setlist_songs ADD COLUMN ${column} INTEGER DEFAULT 0`);
  }
}

// Migrate deprecated Gemini model names
db.prepare(
  "UPDATE users SET gemini_model = 'gemini-3.1-flash-lite' WHERE gemini_model = 'gemini-3.1-flash-lite-preview'",
).run();

// Migrate: add content_hash column (for existing databases)
{
  const cols = db
    .prepare('PRAGMA table_info(songs)')
    .all()
    .map((c) => c.name);
  if (!cols.includes('content_hash')) {
    db.exec('ALTER TABLE songs ADD COLUMN content_hash TEXT DEFAULT NULL');
  }
}
db.exec('CREATE INDEX IF NOT EXISTS idx_songs_user_hash ON songs(user_id, content_hash)');

// Backfill content_hash for rows created before the column existed
{
  const { computeSongHash } = require('./songHash');
  const rows = db.prepare('SELECT id, content FROM songs WHERE content_hash IS NULL').all();
  if (rows.length) {
    const upd = db.prepare('UPDATE songs SET content_hash = ? WHERE id = ?');
    const backfill = db.transaction(() => {
      for (const r of rows) upd.run(computeSongHash(r.content), r.id);
    });
    backfill();
  }
}

module.exports = {
  db,
  getSetting,
  setSetting,
  isRegistrationAllowed,
};
