const express = require('express');
const { requireAuth, requireAdmin } = require('../lib/auth');
const { db } = require('../lib/db');
const { STATUS, VISIBILITY } = require('../lib/constants');

const insert = db.prepare('INSERT INTO song_requests (requester_id, title, artist, notes) VALUES (?, ?, ?, ?)');
const requestFields = `r.id, r.title, r.artist, r.notes, r.status, r.created_at, r.resolved_at,
  s.id AS song_id, s.title AS song_title`;
// Never expose private chart metadata, even if the linked chart was made private after fulfillment.
const publicSongJoin = `LEFT JOIN songs s ON s.id = r.song_id AND s.status = 'active' AND s.visibility = 'public'`;
const listOwn = db.prepare(`SELECT ${requestFields} FROM song_requests r ${publicSongJoin}
  WHERE r.requester_id = ? ORDER BY r.id DESC LIMIT ? OFFSET ?`);
const countOwn = db.prepare('SELECT COUNT(*) AS total FROM song_requests WHERE requester_id = ?');
const listQueue = db.prepare(`SELECT ${requestFields}, u.username AS requester FROM song_requests r
  JOIN users u ON u.id = r.requester_id ${publicSongJoin} ORDER BY r.id DESC LIMIT ? OFFSET ?`);
const countQueue = db.prepare('SELECT COUNT(*) AS total FROM song_requests');
const findRequest = db.prepare('SELECT status, song_id FROM song_requests WHERE id = ?');
const findPublicSong = db.prepare('SELECT id FROM songs WHERE id = ? AND status = ? AND visibility = ?');
const resolve = db.prepare(`UPDATE song_requests SET status = ?, song_id = ?, resolved_by = ?,
  resolved_at = CURRENT_TIMESTAMP WHERE id = ?`);

const resolveRequest = db.transaction((id, status, songId, actorId) => {
  const row = findRequest.get(id);
  if (!row) return [404, 'Song request not found.'];
  const canRelink =
    row.status === 'fulfilled' &&
    status === 'fulfilled' &&
    !findPublicSong.get(row.song_id, STATUS.ACTIVE, VISIBILITY.PUBLIC);
  if (row.status !== 'pending' && !canRelink) return [409, 'This request has already been resolved.'];
  if (status === 'fulfilled' && !findPublicSong.get(songId, STATUS.ACTIVE, VISIBILITY.PUBLIC)) {
    return [400, 'Choose an existing public chart before marking this request fulfilled.'];
  }
  resolve.run(status, songId, actorId, id);
  return null;
});

function positiveId(value) {
  if (!/^\d+$/.test(String(value))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function createSongRequestsRouter() {
  const router = express.Router();
  function list(req, res, staff) {
    const limit = 20;
    const { total } = staff ? countQueue.get() : countOwn.get(req.user.id);
    const totalPages = Math.ceil(total / limit);
    const page = Math.min(positiveId(req.query.page) || 1, totalPages || 1);
    const offset = (page - 1) * limit;
    const requests = staff ? listQueue.all(limit, offset) : listOwn.all(req.user.id, limit, offset);
    res.json({ requests, page, totalPages });
  }

  router.get('/song-requests', requireAuth, (req, res) => list(req, res, false));
  router.post('/song-requests', requireAuth, (req, res) => {
    const { title, artist = '', notes = '' } = req.body || {};
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Song title is required.' });
    }
    for (const [label, value, max] of [
      ['Song title', title, 200],
      ['Artist or version', artist, 200],
      ['Notes', notes, 1000],
    ]) {
      if (typeof value !== 'string' || value.trim().length > max) {
        return res.status(400).json({ error: `${label} must be text of at most ${max} characters.` });
      }
    }
    const result = insert.run(req.user.id, title.trim(), artist.trim(), notes.trim());
    res.status(201).json({ id: result.lastInsertRowid });
  });

  router.get('/admin/song-requests', requireAuth, requireAdmin, (req, res) => list(req, res, true));
  router.patch('/admin/song-requests/:id', requireAuth, requireAdmin, (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid song request ID.' });
    const { status, song_id: value } = req.body || {};
    if (status !== 'fulfilled' && status !== 'declined') {
      return res.status(400).json({ error: 'Status must be fulfilled or declined.' });
    }
    const songId =
      status === 'fulfilled' && (typeof value === 'number' || typeof value === 'string') ? positiveId(value) : null;
    const error = resolveRequest.immediate(id, status, songId, req.user.id);
    if (error) return res.status(error[0]).json({ error: error[1] });
    res.json({ success: true });
  });
  return router;
}

module.exports = { createSongRequestsRouter };
