'use strict';
// The song-request feature adds a table to the existing schema. Prove an
// installation that predates the feature keeps its users and charts and gains
// the new table on the next start, without touching existing rows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function probe(database, script) {
  const result = spawnSync(process.execPath, ['-e', script], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, DB_PATH: database, NODE_ENV: 'test', JWT_SECRET: 'schema-test-secret' },
  });
  assert.equal(result.status, 0, `schema probe failed: ${result.stderr}`);
  return JSON.parse(result.stdout.trim().split('\n').pop());
}

test('an existing installation gains the song-request table and keeps its users and charts', (t) => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ws-request-schema-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'legacy.sqlite');

  // Build the installation as it looked before this feature: the same schema
  // minus the song-request table, with real user and chart rows.
  const seeded = probe(
    file,
    "const {db}=require('./lib/db');" +
      "db.exec('DROP TABLE song_requests');" +
      "db.prepare('INSERT INTO users (username,password_hash,role) VALUES (?,?,?)').run('legacy-owner','hash','owner');" +
      "db.prepare('INSERT INTO users (username,password_hash,role) VALUES (?,?,?)').run('legacy-member','hash','user');" +
      "db.prepare(\"INSERT INTO songs (user_id,title,content,visibility) VALUES (1,'Legacy chart','{title: Legacy chart}','public')\").run();" +
      "db.prepare(\"INSERT INTO songs (user_id,title,content,visibility) VALUES (2,'Legacy personal','{title: Legacy personal}','private')\").run();" +
      "console.log(JSON.stringify({tables:db.prepare(\"SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name='song_requests'\").get().n}));" +
      'db.close();',
  );
  assert.equal(seeded.tables, 0, 'the seeded installation has no song-request table yet');

  const after = probe(
    file,
    "const {db}=require('./lib/db');" +
      'console.log(JSON.stringify({' +
      "tables:db.prepare(\"SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name='song_requests'\").get().n," +
      "users:db.prepare('SELECT COUNT(*) n FROM users').get().n," +
      "songs:db.prepare('SELECT COUNT(*) n FROM songs').get().n," +
      'publicCharts:db.prepare("SELECT COUNT(*) n FROM songs WHERE visibility=\'public\'").get().n,' +
      'privateCharts:db.prepare("SELECT COUNT(*) n FROM songs WHERE visibility=\'private\'").get().n,' +
      "integrity:db.pragma('integrity_check')[0].integrity_check," +
      "columns:db.prepare('PRAGMA table_info(song_requests)').all().map(c=>c.name).sort().join(',')}));" +
      'db.close();',
  );
  assert.equal(after.tables, 1, 'song_requests table is created on the next start');
  assert.equal(after.users, 2, 'existing users are preserved');
  assert.equal(after.songs, 2, 'existing charts are preserved');
  assert.equal(after.publicCharts, 1, 'the shared chart keeps its visibility');
  assert.equal(after.privateCharts, 1, 'the personal chart keeps its visibility');
  assert.equal(after.integrity, 'ok');
  assert.equal(
    after.columns,
    'artist,created_at,id,notes,requester_id,resolved_at,resolved_by,song_id,status,title',
    'the new table carries the expected columns',
  );
});
