const { db } = require('./db');
const { STATUS, VISIBILITY } = require('./constants');

// Only shared chart rows in explicitly public setlists contribute. Count a
// version family at most once per list, regardless of repeated song entries.
const publicLibrary = `WITH shared AS (
  SELECT s.id, s.title, s.artist, s.key, s.bpm, s.language, s.tags, s.updated_at, s.visibility, u.username,
         COALESCE(s.parent_id, s.id) AS family
  FROM songs s JOIN users u ON u.id = s.user_id WHERE s.visibility = @visibility AND s.status = @active
), ranked AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY family ORDER BY updated_at DESC, id DESC) AS version_rank
  FROM shared
), appearances AS (
  SELECT DISTINCT s.family, sl.id AS setlist_id
  FROM setlists sl JOIN setlist_songs ss ON ss.setlist_id = sl.id JOIN shared s ON s.id = ss.song_id
  WHERE sl.visibility = @visibility
)`;
const fields = 'r.id, r.title, r.artist, r.key, r.bpm, r.language, r.tags, r.visibility, r.username';
const popular = db.prepare(`${publicLibrary}
  SELECT ${fields}, COUNT(a.setlist_id) AS setlistCount
  FROM appearances a JOIN ranked r ON r.family = a.family AND r.version_rank = 1
  GROUP BY r.family
  ORDER BY setlistCount DESC, r.title COLLATE NOCASE, r.id
  LIMIT 12
`);
const suggestions = db.prepare(`${publicLibrary}, anchor AS (
  SELECT family, lower(trim(artist)) AS artist, upper(trim(key)) AS key, lower(trim(language)) AS language
  FROM shared WHERE id = @songId
), pairs AS (
  SELECT other.family, COUNT(*) AS together
  FROM anchor x JOIN appearances origin ON origin.family = x.family
  JOIN appearances other ON other.setlist_id = origin.setlist_id AND other.family <> x.family
  GROUP BY other.family
), matches AS (
  SELECT r.id, CASE
    WHEN p.together > 0 THEN 'setlist'
    WHEN x.artist <> '' AND lower(trim(r.artist)) = x.artist THEN 'artist'
    WHEN x.key <> '' AND x.language <> '' AND upper(trim(r.key)) = x.key AND lower(trim(r.language)) = x.language THEN 'key-language'
  END AS reason, COALESCE(p.together, 0) AS sharedCount
  FROM anchor x JOIN ranked r ON r.family <> x.family AND r.version_rank = 1
  LEFT JOIN pairs p ON p.family = r.family
)
  SELECT ${fields}, m.reason
  FROM matches m JOIN shared r ON r.id = m.id
  WHERE m.reason IS NOT NULL
  ORDER BY m.sharedCount DESC, CASE m.reason WHEN 'setlist' THEN 0 WHEN 'artist' THEN 1 ELSE 2 END,
           r.title COLLATE NOCASE, r.id
  LIMIT 5
`);

const params = { visibility: VISIBILITY.PUBLIC, active: STATUS.ACTIVE };
module.exports = {
  listPopularSongs: () => popular.all(params),
  listSuggestedSongs: (songId) => suggestions.all({ ...params, songId }),
};
