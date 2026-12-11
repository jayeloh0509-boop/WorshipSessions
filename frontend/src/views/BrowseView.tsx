import { useState } from 'react';
import { SONG_PAGE_SIZE, useSharedSongs, type SongCollection } from '../hooks/useSharedSongs';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { LibrarySongRow } from '../components/LibrarySongRow';
import { EmptyState } from '../components/EmptyState';
import { Pagination } from '../components/Pagination';
import { readSongActivity, recordSongOpened, writeSongActivity } from '../lib/songActivity';
import { LANGUAGES } from '../lib/languages';
import { getSessionItem, setSessionItem } from '../lib/storage';
import '../styles/song-library-preview.css';
import '../styles/song-library-premium.css';
import '../styles/song-discovery.css';

interface BrowseViewProps {
  navigate: (view: string, params?: Record<string, string>) => void;
}

const collections: { mode: SongCollection; label: string }[] = [
  { mode: 'all', label: 'All songs' },
  { mode: 'popular', label: 'Popular' },
  { mode: 'favorites', label: 'Favorites' },
  { mode: 'recent', label: 'Recently opened' },
];

export function BrowseView(props: BrowseViewProps) {
  const { user } = useAuth();
  return <SharedSongLibrary key={user?.id ?? 'guest'} {...props} />;
}

function SharedSongLibrary({ navigate }: BrowseViewProps) {
  const { user, isAdmin } = useAuth();
  const { t } = useI18n();
  const scope = String(user?.id ?? 'guest');
  const { result, applied, status, load, retry } = useSharedSongs();
  const [query, setQuery] = useState(() => getSessionItem('cv_browse_query') || '');
  const [langFilter, setLangFilter] = useState(() => getSessionItem('cv_browse_lang') || '');
  const [showFilters, setShowFilters] = useState(() => getSessionItem('cv_browse_show_filters') === 'true');
  const [collection, setCollection] = useState<SongCollection>('all');
  const [savedPage, setSavedPage] = useState(1);
  const [favorites, setFavorites] = useState(() => readSongActivity('favorites', scope));
  const [recent, setRecent] = useState(() => readSongActivity('recent_songs', scope));

  const search = (q = query, language = langFilter, mode = collection) => {
    setSavedPage(1);
    const saved = mode === 'favorites' ? favorites : mode === 'recent' ? recent : undefined;
    void load({ q: q.trim(), language, page: 1, collection: mode, saved });
  };
  const clearFilters = () => {
    setQuery('');
    setLangFilter('');
    search('', '');
  };
  const handleClear = () => {
    setQuery('');
    search('');
  };
  const handlePageChange = (page: number) => {
    if (collection === 'all') void load({ ...applied, page, collection });
    else setSavedPage(page);
    window.scrollTo(0, 0);
  };
  const toggleFavorite = (id: number) => {
    const next = favorites.includes(id) ? favorites.filter((value) => value !== id) : [...favorites, id];
    writeSongActivity('favorites', scope, next);
    setFavorites(next);
  };
  const openSong = (id: number) => {
    if (user) setRecent(recordSongOpened(scope, id));
    navigate('song-view', { id: String(id) });
  };
  const rows = result?.songs ?? [];
  const saved = collection === 'favorites' ? rows.filter((song) => favorites.includes(song.id))
    : collection === 'recent' ? recent.flatMap((id) => rows.find((song) => song.id === id) ?? []) : rows;
  const total = collection === 'all' ? result?.total ?? 0 : saved.length;
  const totalPages = Math.max(1, collection === 'all' ? result?.totalPages ?? 1 : Math.ceil(total / SONG_PAGE_SIZE));
  const page = collection === 'all' ? Math.min(result?.page ?? 1, totalPages) : Math.min(savedPage, totalPages);
  const songs = collection === 'all' ? rows : saved.slice((page - 1) * SONG_PAGE_SIZE, page * SONG_PAGE_SIZE);
  const isPopular = collection === 'popular';
  const filtered = !isPopular && Boolean(applied.q || applied.language);
  const loaded = status === 'ready';
  const showHero = !user && !filtered && loaded && total === 0 && page === 1;

  return (
    <section className="studio-library studio-browse song-library-clean-preview song-library-premium-preview" aria-label="Shared song library">
      {showHero ? (
        <div className="hero">
          <div className="hero-kicker">WORSHIP WORKSPACE</div>
          <div className="hero-title">&#9833; WorshipSessions</div>
          <div className="hero-tagline">Charts, Keys, Setlists.</div>
          <div className="hero-cta">Organize your music, prepare your team, and stay focused while you lead.</div>
          <div className="hero-features" aria-label="WorshipSessions features">
            <span>♪ Clear chord charts</span>
            <span>◈ Simple setlists</span>
            <span>▣ Focused Live Mode</span>
          </div>
          <div style={{ marginTop: 20, display: 'flex', gap: 12, justifyContent: 'center' }}>
            <button className="btn" onClick={() => navigate('auth')}>
              {t('auth.signIn')}
            </button>
            <button className="btn btn-ghost" onClick={() => navigate('about')}>
              Learn more
            </button>
          </div>
        </div>
      ) : (
        <>
          <header className="clean-library-header">
            <div><p className="clean-library-eyebrow studio-eyebrow">THE SHARED LIBRARY</p><h1 className="clean-library-title">Songs</h1>
              <p className="studio-subtitle">Find the song. Make room for the moment.</p></div>
            {user && (
              <div className="clean-library-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('my-songs')}>
                  Manage charts
                </button>
                <button type="button" className="clean-library-add" onClick={() => navigate(isAdmin ? 'song-edit' : 'song-requests')}>
                  <span aria-hidden="true">+</span> {isAdmin ? 'New Song' : 'Request a song'}
                </button>
              </div>
            )}
          </header>
          {user && (
            <div className="clean-library-tabs shared-library-tabs" role="group" aria-label="Song collection">
              {collections.map(({ mode, label }) => (
                <button
                  key={mode}
                  type="button"
                  className={`clean-library-tab${collection === mode ? ' active' : ''}`}
                  aria-label={label}
                  aria-pressed={collection === mode}
                  onClick={() => {
                    if (mode === collection) return;
                    setCollection(mode);
                    search(mode === 'popular' ? '' : query, mode === 'popular' ? '' : langFilter, mode);
                  }}
                >{mode === 'recent' ? 'Recent' : label}</button>
              ))}
            </div>
          )}
          {isPopular ? <p className="studio-subtitle">Most used in public WorshipSessions setlists.</p> : (
          <form className="clean-library-search" onSubmit={(event) => { event.preventDefault(); search(); }}>
            <div className="clean-library-search-input">
              <input
                type="search"
                aria-label="Search songs by title or artist"
                placeholder={t('songs.searchPlaceholder')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button type="button" className="clean-library-clear" onClick={handleClear} aria-label="Clear search">
                  &times;
                </button>
              )}
            </div>
            <button type="submit" className="clean-library-search-submit" aria-label="Search songs" title="Search songs">
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.8" cy="10.8" r="6.3" /><path d="m15.5 15.5 4.2 4.2" /></svg>
            </button>
            <button
              type="button"
              className={`clean-library-filter-toggle${showFilters || langFilter ? ' active' : ''}`}
              onClick={() => {
                const next = !showFilters;
                setShowFilters(next);
                setSessionItem('cv_browse_show_filters', String(next));
              }}
              title="Language filters"
              aria-label="Filter songs"
              aria-expanded={showFilters}
              aria-controls="browse-song-filters"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M3 5h18l-7 8v5l-4 2v-7L3 5z" />
              </svg>
            </button>

          </form>)}
          {!isPopular && showFilters && (
            <div id="browse-song-filters" className="clean-library-filter-panel" role="region" aria-label="Song filters">
              <select
                className="language-filter"
                aria-label="Language"
                value={langFilter}
                onChange={(e) => {
                  setLangFilter(e.target.value);
                  search(query, e.target.value);
                }}
              >
                <option value="">All languages</option>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="clean-library-count" aria-live="polite">
            {status === 'error' ? 'Couldn’t load songs.' : loaded ? `${total} songs · Page ${page} of ${totalPages}` : 'Loading songs…'}
          </div>
          {status === 'error' && <button type="button" className="btn btn-ghost btn-sm" onClick={retry}>Try again</button>}
          <div className="clean-library-rows" role="list">
            {loaded && (songs.length === 0 ? (
              <EmptyState
                icon="&#128269;"
                text={filtered ? t('songs.noMatches', 'No songs match your filters.')
                  : isPopular ? 'No shared charts have been used in public setlists yet.'
                  : collection === 'favorites' ? 'Star a song to save it here.'
                    : collection === 'recent' ? 'Open a chart to see it here.' : t('songs.noPublicSongs')}
                action={filtered ? { label: 'Clear filters', onClick: clearFilters } : undefined}
              />
            ) : (
              songs.map((s) => (
                <LibrarySongRow
                  key={s.id}
                  song={s}
                  onOpen={() => openSong(s.id)}
                  isFavorite={favorites.includes(s.id)}
                  onToggleFavorite={user ? () => toggleFavorite(s.id) : undefined}
                  onEdit={user?.username === s.username ? () => navigate('song-edit', { id: String(s.id) }) : undefined}
                />
              ))
            ))}
          </div>
          {loaded && totalPages > 1 && <div className="clean-library-pagination"><Pagination page={page} totalPages={totalPages} onPageChange={handlePageChange} /></div>}
        </>
      )}
    </section>
  );
}
