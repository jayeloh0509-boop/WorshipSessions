process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'synthetic-song-request-test-secret';
process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { db } = require('../lib/db');
const { createSongRequestsRouter } = require('../routes/songRequests');
const { createSongsRouter } = require('../routes/songs');
const { withSkipGlobal, exportLimiter } = require('../lib/rateLimiter');

const app = express();
app.use(express.json());
app.use('/api', createSongsRouter({ withSkipGlobal, exportLimiter }));
app.use('/api', createSongRequestsRouter());
const addUser = db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)');
const seedChart = db.prepare('INSERT INTO songs (user_id, title, content, visibility, status) VALUES (?, ?, ?, ?, ?)');
const member = user('requester', 'user');
const other = user('other-member', 'user');
const admin = user('staff-admin', 'admin');
const owner = user('staff-owner', 'owner');
const requests = '/api/song-requests';
const queue = '/api/admin/song-requests';
const songs = '/api/songs';
const chart = (title) => `{title: ${title}}\n{x_language: en}\n[C]Synthetic line`;

function user(username, role) {
  const id = addUser.run(username, 'no-login-fixture', role).lastInsertRowid;
  return { id, token: jwt.sign({ id }, process.env.JWT_SECRET) };
}

function api(method, path, actor) {
  const result = request(app)[method](path);
  return actor ? result.set('Authorization', `Bearer ${actor.token}`) : result;
}

test('requests require sign-in; members cannot view or act on the queue', async () => {
  await api('get', requests).expect(401);
  await api('post', requests).send({ title: 'Unauthorized' }).expect(401);
  await api('get', queue).expect(401);
  await api('get', queue, member).expect(403);
  await api('patch', `${queue}/1`, member).send({ status: 'declined' }).expect(403);
  await api('patch', `${queue}/1`).send({ status: 'declined' }).expect(401);
});

test('validates and trims requests, ignores identity/status overrides and lists only the current member’s requests', async () => {
  for (const payload of [
    {},
    { title: '  ' },
    { title: 99 },
    { title: 'a'.repeat(201) },
    { title: 'A', artist: [] },
    { title: 'A', notes: 'z'.repeat(1001) },
  ])
    await api('post', requests, member).send(payload).expect(400);
  const initialCharts = db.prepare('SELECT COUNT(*) AS n FROM songs').get().n;
  const { body: created } = await api('post', requests, member)
    .send({
      title: '  First request  ',
      artist: '  Album edition ',
      notes: '  lower key ',
      requester_id: other.id,
      status: 'fulfilled',
      song_id: 555,
    })
    .expect(201);
  const { body: sibling } = await api('post', requests, other).send({ title: 'Second request' }).expect(201);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM songs').get().n, initialCharts);
  const { body: mine } = await api('get', requests, member).expect(200);
  assert.deepEqual(
    mine.requests.map(({ id, title, artist, notes, status, song_id, requester }) => ({
      id,
      title,
      artist,
      notes,
      status,
      song_id,
      requester,
    })),
    [
      {
        id: created.id,
        title: 'First request',
        artist: 'Album edition',
        notes: 'lower key',
        status: 'pending',
        song_id: null,
        requester: undefined,
      },
    ],
  );
  const { body: theirs } = await api('get', requests, other).expect(200);
  assert.deepEqual(
    theirs.requests.map((r) => r.id),
    [sibling.id],
  );
  const { body: staff } = await api('get', queue, owner).expect(200);
  assert.deepEqual(
    staff.requests.map((r) => r.requester),
    ['other-member', 'requester'],
  );
});

test('only an existing active public chart can fulfill a request, and links stop exposing hidden or deleted charts', async () => {
  const { body: created } = await api('post', requests, member).send({ title: 'To fulfill' }).expect(201);
  const target = `${queue}/${created.id}`;
  await api('patch', target, owner).send({ status: 'pending' }).expect(400);
  await api('patch', `${target}bad`, owner).send({ status: 'declined' }).expect(400);
  await api('patch', `${queue}/999999`, owner).send({ status: 'declined' }).expect(404);
  await api('patch', target, other).send({ status: 'declined' }).expect(403);
  const privateId = seedChart.run(
    owner.id,
    'Private fixture',
    chart('Private fixture'),
    'private',
    'active',
  ).lastInsertRowid;
  const pendingId = seedChart.run(
    owner.id,
    'Pending fixture',
    chart('Pending fixture'),
    'public',
    'pending',
  ).lastInsertRowid;
  for (const song_id of [undefined, 999999, privateId, pendingId, '1junk']) {
    await api('patch', target, admin).send({ status: 'fulfilled', song_id }).expect(400);
  }
  const { body: publicChart } = await api('post', songs, owner)
    .send({ content: chart('Public fixture') })
    .expect(200);
  await api('patch', target, admin).send({ status: 'fulfilled', song_id: publicChart.id }).expect(200);
  await api('patch', target, owner).send({ status: 'declined' }).expect(409);
  async function readBack() {
    const { body } = await api('get', requests, member).expect(200);
    return body.requests.find((r) => r.id === created.id);
  }
  let row = await readBack();
  assert.equal(row.status, 'fulfilled');
  assert.equal(row.song_id, publicChart.id);
  assert.equal(row.song_title, 'Public fixture');
  assert.ok(row.resolved_at);
  await api('put', `${songs}/${publicChart.id}`, owner)
    .send({ visibility: 'private', content: chart('Do not reveal') })
    .expect(200);
  row = await readBack();
  assert.equal(row.status, 'fulfilled');
  assert.equal(row.song_id, null);
  assert.equal(row.song_title, null);
  await api('delete', `${songs}/${publicChart.id}`, owner).expect(200);
  assert.equal((await readBack()).status, 'fulfilled');
  const { body: replacement } = await api('post', songs, owner).send({ content: chart('Replacement fixture') }).expect(200);
  await api('patch', target, other).send({ status: 'fulfilled', song_id: replacement.id }).expect(403);
  await api('patch', target, admin).send({ status: 'fulfilled', song_id: privateId }).expect(400);
  await api('patch', target, admin).send({ status: 'fulfilled', song_id: replacement.id }).expect(200);
  assert.equal((await readBack()).song_id, replacement.id);
  await api('patch', target, admin).send({ status: 'fulfilled', song_id: replacement.id }).expect(409);
  assert.deepEqual(db.pragma('foreign_key_check'), []);

  const { body: decline } = await api('post', requests, member).send({ title: 'To decline' }).expect(201);
  await api('patch', `${queue}/${decline.id}`, owner).send({ status: 'declined' }).expect(200);
  const { body } = await api('get', requests, member).expect(200);
  assert.equal(body.requests[0].status, 'declined');
  assert.equal(body.requests[0].song_id, null);
});

test('members cannot upload or publish charts but retain personal charts and arrangements', async () => {
  await api('post', songs, member)
    .send({ content: chart('Do not publish'), visibility: 'public' })
    .expect(403);
  const { body: defaultChart } = await api('post', songs, member)
    .send({ content: chart('Personal by default') })
    .expect(200);
  const { body: defaultChartRow } = await api('get', `${songs}/${defaultChart.id}`, member).expect(200);
  assert.equal(defaultChartRow.visibility, 'private');
  const bulk = { songs: [{ content: chart('Bulk chart') }] };
  await api('post', `${songs}/import`, member).send(bulk).expect(403);
  await api('post', `${songs}/import-chart`, member)
    .set('Content-Type', 'application/pdf')
    .send(Buffer.from('not parsed'))
    .expect(403);
  for (const suffix of ['search?q=fixture', 'popular', 'example']) {
    await api('get', `${songs}/public-catalog/${suffix}`, member).expect(403);
  }
  await api('post', `${songs}/import-chart`, owner).set('Content-Type', 'application/pdf').expect(400);
  const { body: imported } = await api('post', `${songs}/import`, admin).send(bulk).expect(200);
  assert.equal(imported.imported, 1);

  const { body: personal } = await api('post', songs, member)
    .send({ content: chart('Personal'), visibility: 'private' })
    .expect(200);
  await api('put', `${songs}/${personal.id}`, member)
    .send({ content: chart('Edited personal') })
    .expect(200);
  await api('put', `${songs}/${personal.id}`, member).send({ visibility: 'public' }).expect(403);
  await api('get', `${songs}/${personal.id}`, other).expect(404);
  await api('post', `${songs}/${personal.id}/version`, other)
    .send({ content: chart('Unauthorized') })
    .expect(403);
  const { body: publicChart } = await api('post', songs, admin)
    .send({ content: chart('Shared source') })
    .expect(200);
  const { body: version } = await api('post', `${songs}/${publicChart.id}/version`, member)
    .send({ content: chart('Private arrangement'), visibility: 'public' })
    .expect(200);
  const { body: ownVersion } = await api('get', `${songs}/${version.id}`, member).expect(200);
  assert.equal(ownVersion.visibility, 'private');
  await api('get', `${songs}/${version.id}`, other).expect(404);
  await api('put', `${songs}/${version.id}`, member).send({ visibility: 'public' }).expect(403);
  const { body: otherVersions } = await api('get', `${songs}/${publicChart.id}/versions`, other).expect(200);
  assert.ok(!otherVersions.some((item) => item.id === version.id));

  const legacy = seedChart.run(member.id, 'Legacy chart', chart('Legacy chart'), 'public', 'active').lastInsertRowid;
  await api('put', `${songs}/${legacy}`, member)
    .send({ content: chart('Legacy chart') + ' edit' })
    .expect(200);
  const { body: legacyChart } = await api('get', `${songs}/${legacy}`, other).expect(200);
  assert.match(legacyChart.content, /edit/);
  await api('put', `${songs}/${legacy}`, member).send({ visibility: 'private' }).expect(403);
  await api('put', `${songs}/${legacy}`, member).send({ visibility: 'public' }).expect(200);
  await api('delete', `${songs}/${legacy}`, member).expect(403);
  await api('delete', `${songs}/${personal.id}`, member).expect(200);
  await api('put', `${songs}/${legacy}`, owner).send({ visibility: 'private' }).expect(200);
});
