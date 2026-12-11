process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'synthetic-song-discovery-test-secret';
process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { db } = require('../lib/db');
const { createSongsRouter } = require('../routes/songs');
const { withSkipGlobal, exportLimiter } = require('../lib/rateLimiter');

const app = express();
app.use('/api', createSongsRouter({ withSkipGlobal, exportLimiter }));
const owner = db.prepare("INSERT INTO users (username, password_hash, role) VALUES ('chart-owner', 'fixture', 'owner')").run().lastInsertRowid;
const member = db.prepare("INSERT INTO users (username, password_hash, role) VALUES ('member', 'fixture', 'user')").run().lastInsertRowid;
const token = jwt.sign({ id: member }, process.env.JWT_SECRET);
const get = (path) => request(app).get(`/api/songs${path}`).set('Authorization', `Bearer ${token}`);
const insertChart = db.prepare(`INSERT INTO songs (user_id, title, artist, key, language, content, visibility, status, parent_id)
  VALUES (?, ?, ?, ?, ?, 'synthetic body not for discovery', ?, ?, ?)`);
const chart = (title, { artist = 'Other', key = 'F', language = 'en', visibility = 'public', status = 'active', parent = null } = {}) =>
  Number(insertChart.run(owner, title, artist, key, language, visibility, status, parent).lastInsertRowid);
const makeList = (visibility, ids) => {
  const id = db.prepare("INSERT INTO setlists (user_id, name, visibility) VALUES (?, 'Synthetic set', ?)").run(owner, visibility).lastInsertRowid;
  const add = db.prepare('INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES (?, ?, ?)');
  ids.forEach((song, i) => add.run(id, song, i));
};
const anchor = chart('Anchor', { artist: 'Source Band', key: 'G' });
const version = chart('Anchor revised', { artist: 'Source Band', key: 'G', parent: anchor });
const paired = chart('Paired');
const sameArtist = chart('Same artist', { artist: ' source band ' });
const sameKey = chart('Both key and language', { key: 'g' });
const wrongLanguage = chart('Key only', { key: 'G', language: 'zh' });
const privateChart = chart('Private chart', { artist: 'Source Band', visibility: 'private' });
const pendingChart = chart('Pending chart', { artist: 'Source Band', status: 'pending' });
const privateListOnly = chart('Used only in a private list');
makeList('public', [anchor, anchor, version, paired, privateChart, pendingChart]);
makeList('public', [paired]);
makeList('private', [anchor, paired, privateListOnly, wrongLanguage]);
makeList('private', [anchor, privateListOnly]);

test('discovery requires a session and validates the song ID', async () => {
  await request(app).get('/api/songs/popular').expect(401);
  await request(app).get(`/api/songs/${anchor}/suggestions`).expect(401);
  await get('/invalid/suggestions').expect(400);
});

test('popular counts unique public setlists by public chart family and omits private, pending and unused songs', async () => {
  const { body } = await get('/popular').expect(200);
  assert.deepEqual(body.songs.map(({ id, setlistCount }) => [id, setlistCount]), [[paired, 2], [version, 1]]);
  assert.ok(body.songs.every((song) => song.visibility === 'public' && !Object.hasOwn(song, 'content')));
});

test('suggestions prioritize public co-occurrence then artist then key-language; exclude the selected family', async () => {
  for (const id of [anchor, version]) {
    const { body } = await get(`/${id}/suggestions`).expect(200);
    assert.deepEqual(body.songs.map(({ id, reason }) => [id, reason]), [[paired, 'setlist'], [sameArtist, 'artist'], [sameKey, 'key-language']]);
    assert.ok(body.songs.every((song) => song.visibility === 'public' && !Object.hasOwn(song, 'content')));
  }
});

test('non-shared and missing anchors give the same empty response with no private metadata', async () => {
  for (const id of [privateChart, pendingChart, 999999]) {
    const { body } = await get(`/${id}/suggestions`).expect(200);
    assert.deepEqual(body, { songs: [] });
  }
});
