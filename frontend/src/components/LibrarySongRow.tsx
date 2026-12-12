import type { SongListItem } from '../types';

interface LibrarySongRowProps {
  song: SongListItem;
  onOpen: () => void;
  onEdit?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}

/** One song-row presentation for the shared and personal libraries. */
export function LibrarySongRow({ song, onOpen, onEdit, isFavorite = false, onToggleFavorite }: LibrarySongRowProps) {
  const artist = song.artist || 'Unknown artist';
  const tags = song.tags?.split(',').map((tag) => tag.trim()).filter(Boolean).join(' · ');
  const details = [
    song.setlistCount ? `${song.setlistCount} public ${song.setlistCount === 1 ? 'setlist' : 'setlists'}` : null,
    song.bpm ? `${song.bpm} BPM` : null,
    song.language?.toUpperCase(),
    tags,
    song.version_count && song.version_count > 1 ? `${song.version_count} versions` : null,
    song.visibility === 'private' ? 'Private' : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <article className="sig-song-row" role="listitem">
      <button type="button" className="sig-focus sig-song-open" onClick={onOpen}>
        <span>
          <span className="sig-song-title">{song.title}</span>
          <span className="sig-song-artist">{artist}</span>
        </span>
        {details && <span className="sig-song-details">{details}</span>}
      </button>
      {onEdit && (
        <button
          type="button"
          className="sig-button sig-song-edit"
          aria-label={`Edit ${song.title}; BPM, language, and tags`}
          title="Edit BPM, language, and tags"
          onClick={onEdit}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="m14.7 5.3 4 4M5 19l4.5-1 10-10a2.8 2.8 0 0 0-4-4L5.5 14 5 19Z" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      <button
        type="button"
        className="sig-button sig-song-key"
        aria-label={`Open ${song.title} chart in key ${song.key || 'not set'}`}
        onClick={onOpen}
      >
        <span>{song.key || '—'}</span>
      </button>
      {onToggleFavorite && (
        <button
          type="button"
          className="sig-button sig-icon-button sig-song-favorite"
          aria-label={`${isFavorite ? 'Remove' : 'Add'} ${song.title} ${isFavorite ? 'from' : 'to'} Favorites`}
          title={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
          aria-pressed={isFavorite}
          onClick={onToggleFavorite}
        >
          <svg
            viewBox="0 0 24 24"
            fill={isFavorite ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <path
              d="m12 3 2.75 5.57 6.15.9-4.45 4.33 1.05 6.13L12 17.04l-5.5 2.89 1.05-6.13L3.1 9.47l6.15-.9L12 3Z"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
    </article>
  );
}
