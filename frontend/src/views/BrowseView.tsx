import { useState } from 'react';
import { SONG_PAGE_SIZE, useSharedSongs, type SongCollection } from '../hooks/useSharedSongs';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { LibrarySongRow } from '../components/LibrarySongRow';
import { CatalogFeedback, CatalogLanguage, CatalogSearch } from '../components/SongCatalogControls';
import { Pagination } from '../components/Pagination';
import { readSongActivity, recordSongOpened, writeSongActivity } from '../lib/songActivity';
import { getSessionItem, setSessionItem } from '../lib/storage';
import '../styles/signature-catalog.css';
import '../styles/signature-system.css';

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
    <section className="sig-catalog-page" aria-label="Shared song library">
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

          </div>
        </div>
      ) : (
        <>
          <header className="sig-catalog-heading">
            <div>
              <h1>Song Library</h1>
              <p>Browse your repertoire.</p>
            </div>
            {user && (
              <div className="sig-catalog-actions">
                <button type="button" className="sig-button" onClick={() => navigate('my-songs')}>
                  Manage charts
                </button>
                <button
                  type="button"
                  className="sig-button sig-button--primary"
                  onClick={() => navigate(isAdmin ? 'song-edit' : 'song-requests')}
                >
                  <span aria-hidden="true">+</span> {isAdmin ? 'New Song' : 'Request a song'}
                </button>
              </div>
            )}
          </header>
          <div className="sig-surface sig-catalog">
            <div className="sig-catalog-tools">
              {isPopular ? (
                <p className="sig-catalog-note">Most used in public WorshipSessions setlists.</p>
              ) : (
                <CatalogSearch
                  placeholder={t('songs.searchPlaceholder')}
                  query={query}
                  language={langFilter}
                  filterId="browse-song-filters"
                  filtersOpen={showFilters}
                  onQueryChange={setQuery}
                  onSearch={search}
                  onClear={handleClear}
                  onToggleFilters={() => {
                    const next = !showFilters;
                    setShowFilters(next);
                    setSessionItem('cv_browse_show_filters', String(next));
                  }}
                />
              )}
              {user && (
                <div className="sig-segments" role="group" aria-label="Song collection">
                  {collections.map(({ mode, label }) => (
                    <button
                      key={mode}
                      type="button"
                      className="sig-segment"

                      aria-pressed={collection === mode}
                      onClick={() => {
                        if (mode === collection) return;
                        setCollection(mode);
                        search(mode === 'popular' ? '' : query, mode === 'popular' ? '' : langFilter, mode);
                      }}
                    >
                      {mode === 'recent' ? 'Recent' : label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {!isPopular && (
              <CatalogLanguage
                id="browse-song-filters"
                open={showFilters}
                language={langFilter}
                onChange={(language) => {
                  setLangFilter(language);
                  search(query, language);
                }}
              />
            )}
            <div className="sig-catalog-count">
              <span aria-hidden="true">Title / Artist</span>
              <span aria-live="polite">
                {loaded
                  ? `${total} ${total === 1 ? 'song' : 'songs'}${totalPages > 1 ? ` · Page ${page} of ${totalPages}` : ''}`
                  : ''}
              </span>
            </div>
            {status === 'error' ? (
              <CatalogFeedback
                state="error"
                message="Couldn’t load songs."
                action={{ label: 'Try again', onClick: retry }}
              />
            ) : !loaded ? (
              <CatalogFeedback state="loading" message="Loading songs…" />
            ) : songs.length === 0 ? (
              <CatalogFeedback
                state="empty"
                message={
                  filtered
                    ? t('songs.noMatches', 'No songs match your filters.')
                    : isPopular
                      ? 'No shared charts have been used in public setlists yet.'
                      : collection === 'favorites'
                        ? 'Star a song to save it here.'
                        : collection === 'recent'
                          ? 'Open a chart to see it here.'
                          : t('songs.noPublicSongs')
                }
                action={filtered ? { label: 'Clear filters', onClick: clearFilters } : undefined}
              />
            ) : (
              <div role="list" aria-label="Songs">
                {songs.map((s) => (
                  <LibrarySongRow
                    key={s.id}
                    song={s}
                    onOpen={() => openSong(s.id)}
                    isFavorite={favorites.includes(s.id)}
                    onToggleFavorite={user ? () => toggleFavorite(s.id) : undefined}
                    onEdit={
                      user?.username === s.username ? () => navigate('song-edit', { id: String(s.id) }) : undefined
                    }
                  />
                ))}
              </div>
            )}
            {loaded && totalPages > 1 && (
              <div className="sig-catalog-pagination">
                <Pagination page={page} totalPages={totalPages} onPageChange={handlePageChange} />
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
