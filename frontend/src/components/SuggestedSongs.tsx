import { useEffect, useState } from 'react';
import { useApi } from '../hooks/useApi';
import type { SongListItem } from '../types';
import '../styles/song-discovery.css';

type Suggestion = Pick<SongListItem, 'id' | 'title' | 'artist' | 'key'> & {
  reason: 'setlist' | 'artist' | 'key-language';
};

const reasons = {
  setlist: 'Used together in a public setlist',
  artist: 'Same artist',
  'key-language': 'Same key and language',
};

export function SuggestedSongs({ songId, onOpen }: { songId: number; onOpen: (id: number) => void }) {
  const api = useApi();
  const [songs, setSongs] = useState<Suggestion[]>([]);

  useEffect(() => {
    let current = true;
    void api<{ songs: Suggestion[] }>('GET', `/api/songs/${songId}/suggestions`)
      .then((result) => {
        if (current && Array.isArray(result.songs)) setSongs(result.songs);
      })
      .catch(() => { /* Discovery is optional; keep the chart usable. */ });
    return () => { current = false; };
  }, [api, songId]);

  if (!songs.length) return null;
  return (
    <section className="suggested-songs" aria-labelledby="suggested-songs-heading">
      <h2 id="suggested-songs-heading">Suggested songs</h2>
      <ul>
        {songs.map((song) => (
          <li key={song.id}>
            <button type="button" className="suggested-song" onClick={() => onOpen(song.id)}>
              <span><strong>{song.title}</strong><small>{[song.artist, reasons[song.reason]].filter(Boolean).join(' · ')}</small></span>
              {song.key && <span className="suggested-song-key">{song.key}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
