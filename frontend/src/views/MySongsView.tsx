import { useState, useEffect, useCallback, useRef } from 'react';
import { useApi } from '../hooks/useApi';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';
import { SongCard } from '../components/SongCard';
import { LibrarySongRow } from '../components/LibrarySongRow';
import { CatalogFeedback, CatalogLanguage, CatalogSearch } from '../components/SongCatalogControls';
import { EmptyState } from '../components/EmptyState';
import { Pagination } from '../components/Pagination';
import type { SongListItem } from '../types';
import { getSessionItem, setSessionItem, getStoredUser } from '../lib/storage';
import { readSongActivity, recordSongOpened, writeSongActivity } from '../lib/songActivity';
import { isAdminRole } from '../lib/chords';
import '../styles/library-rehearsal.css';
import '../styles/signature-catalog.css';
import '../styles/signature-system.css';

interface MySongsViewProps {
  navigate: (view: string, params?: Record<string, string>) => void;
  compactPreview?: boolean;
  previewVariant?: 'clean' | 'premium';
}

interface PaginatedSongsResponse {
  songs: SongListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const PREVIEW_PAGE_SIZE = 20;
const PREVIEW_FETCH_LIMIT = 100;
const COLLECTION_FETCH_CONCURRENCY = 4;

export function MySongsView({ navigate, compactPreview = false, previewVariant = 'premium' }: MySongsViewProps) {
  const isPremiumLayout = previewVariant === 'premium';
  const usesLibraryPresentation = compactPreview || isPremiumLayout;
  const api = useApi();
  const { t } = useI18n();
  const toast = useToast();
  const [songs, setSongs] = useState<SongListItem[]>([]);
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'favorites' | 'recent'>('all');
  const collectionMode = compactPreview || libraryFilter !== 'all';
  const [query, setQuery] = useState(() => getSessionItem('cv_mysongs_query') || '');
  const [languageFilter, setLanguageFilter] = useState(() =>
    usesLibraryPresentation ? getSessionItem('cv_mysongs_preview_language') || '' : '',
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [requestStatus, setRequestStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const lastRequest = useRef<[string, string, number]>(['', '', 1]);
  const [page, setPage] = useState(() => {
    const saved = getSessionItem('cv_mysongs_page');
    return saved ? parseInt(saved, 10) : 1;
  });
  const [totalPages, setTotalPages] = useState(1);
  const [resultsRevision, setResultsRevision] = useState(0);
  const loadSequence = useRef(0);
  const [health, setHealth] = useState<
    { id: number; title: string; artist: string; review: { status: string; warnings: { message: string }[] } }[] | null
  >(null);
  const [healthBusy, setHealthBusy] = useState(false);

  const load = useCallback(
    async (q = '', language = '', targetPage = 1) => {
      const requestId = ++loadSequence.current;
      lastRequest.current = [q, language, targetPage];
      setRequestStatus('loading');
      const pageSize = collectionMode ? PREVIEW_FETCH_LIMIT : PREVIEW_PAGE_SIZE;
      const buildUrl = (requestPage: number) => {
        const params: string[] = [];
        if (q.trim()) params.push(`q=${encodeURIComponent(q.trim())}`);
        if (language) params.push(`language=${encodeURIComponent(language)}`);
        params.push(`page=${requestPage}`);
        params.push(`limit=${pageSize}`);
        return `/api/songs?${params.join('&')}`;
      };

      try {
        const firstPage = await api<PaginatedSongsResponse>('GET', buildUrl(collectionMode ? 1 : targetPage));
        const laterPages: PaginatedSongsResponse[] = [];
        if (collectionMode) {
          for (let start = 2; start <= firstPage.totalPages; start += COLLECTION_FETCH_CONCURRENCY) {
            if (requestId !== loadSequence.current) return;
            const end = Math.min(firstPage.totalPages, start + COLLECTION_FETCH_CONCURRENCY - 1);
            const batch = await Promise.all(
              Array.from({ length: end - start + 1 }, (_, index) =>
                api<PaginatedSongsResponse>('GET', buildUrl(start + index)),
              ),
            );
            laterPages.push(...batch);
          }
        }
        if (requestId !== loadSequence.current) return;

        const completeCollection = [firstPage.songs, ...laterPages.map((result) => result.songs)].flat();
        setSongs(completeCollection);
        const previewPageCount = Math.max(1, Math.ceil(completeCollection.length / PREVIEW_PAGE_SIZE));
        const resolvedPage = collectionMode ? Math.min(Math.max(1, targetPage), previewPageCount) : firstPage.page;
        setPage(resolvedPage);
        setTotalPages(firstPage.totalPages);
        setLoaded(true);
        setRequestStatus('ready');
        setResultsRevision((revision) => revision + 1);
        setSessionItem('cv_mysongs_query', q);
        setSessionItem('cv_mysongs_page', String(resolvedPage));
        if (usesLibraryPresentation) setSessionItem('cv_mysongs_preview_language', language);
      } catch (error) {
        if (requestId !== loadSequence.current) return;
        setRequestStatus('error');
        toast((error as Error).message, 'error');
      }
    },
    [api, toast, collectionMode, usesLibraryPresentation],
  );

  useEffect(() => {
    load(query, languageFilter, page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const handleClear = () => {
    setQuery('');
    setPage(1);
    load('', languageFilter, 1);
  };

  const doSearch = () => {
    setPage(1);
    load(query, languageFilter, 1);
  };

  const handlePageChange = (newPage: number) => {
    if (collectionMode) {
      setPage(newPage);
      setSessionItem('cv_mysongs_page', String(newPage));
      setResultsRevision((revision) => revision + 1);
    } else {
      load(query, languageFilter, newPage);
    }
    window.scrollTo(0, 0);
  };

  const scanLibrary = async () => {
    setHealthBusy(true);
    try {
      const data = await api<{ songs: NonNullable<typeof health> }>('GET', '/api/songs/health');
      setHealth(data.songs);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setHealthBusy(false);
    }
  };

  const storedUser = getStoredUser();
  const userScope = storedUser?.id ? String(storedUser.id) : 'guest';
  const canAddSongs = !!storedUser && isAdminRole(storedUser.role);
  const requestLabel = 'Request a song';
  const addSong = () => navigate(canAddSongs ? 'song-edit' : 'song-requests');
  const [favorites, setFavorites] = useState(() => readSongActivity('favorites', userScope));
  const recentSongIds = readSongActivity('recent_songs', userScope);
  const filteredSongs = songs.filter((song) => {
    if (libraryFilter === 'favorites') return favorites.includes(song.id);
    if (libraryFilter === 'recent') return recentSongIds.includes(song.id);
    return true;
  });
  if (libraryFilter === 'recent') filteredSongs.sort((a, b) => recentSongIds.indexOf(a.id) - recentSongIds.indexOf(b.id));
  const visibleSongs = collectionMode
    ? filteredSongs.slice((page - 1) * PREVIEW_PAGE_SIZE, page * PREVIEW_PAGE_SIZE)
    : filteredSongs;
  const totalPagesForView = collectionMode
    ? Math.max(1, Math.ceil(filteredSongs.length / PREVIEW_PAGE_SIZE))
    : totalPages;
  const toggleFavorite = (id: number) => {
    const next = favorites.includes(id) ? favorites.filter((value) => value !== id) : [...favorites, id];
    setFavorites(next);
    if (collectionMode) {
      setPage(1);
      setSessionItem('cv_mysongs_page', '1');
    }
    if (libraryFilter === 'favorites') setResultsRevision((revision) => revision + 1);
    writeSongActivity('favorites', userScope, next);
  };
  const openSong = (id: number) => {
    recordSongOpened(userScope, id);
    navigate('song-view', { id: String(id) });
  };

  const tabs = ['all', 'favorites', 'recent'] as const;
  const selectLibraryFilter = (filter: (typeof tabs)[number]) => {
    if (libraryFilter === filter) return;
    setLibraryFilter(filter);
    setPage(1);
    setSessionItem('cv_mysongs_page', '1');
    setResultsRevision((revision) => revision + 1);
  };

  const clearFilters = () => {
    setQuery('');
    setLanguageFilter('');
    setPage(1);
    load('', '', 1);
  };

  if (compactPreview || isPremiumLayout) {
    // The active tab decides the empty state: a Favorites/Recently view is empty for
    // its own reason, so it must not claim the search found nothing.
    const emptyText =
      libraryFilter === 'favorites'
        ? favorites.length === 0
          ? 'No favorites yet. Tap the star on a song to save it here.'
          : query.trim()
            ? 'No favorites match your search.'
            : languageFilter
              ? 'No favorites match this language filter.'
              : 'No matching favorites in this collection.'
        : libraryFilter === 'recent'
          ? recentSongIds.length === 0
            ? 'No recently played songs yet.'
            : query.trim()
              ? 'No recently played songs match your search.'
              : languageFilter
                ? 'No recently played songs match this language filter.'
                : 'No matching recently played songs in this collection.'
          : query.trim() && languageFilter
            ? 'No songs match this search and language.'
            : query.trim()
              ? t('songs.noMatches', 'No songs match your search.')
              : languageFilter
                ? 'No songs match this language filter.'
                : t('songs.noSongs');

    const emptyAction =
      query.trim() || languageFilter
        ? { label: 'Clear filters', onClick: clearFilters }
        : libraryFilter === 'all'
          ? { label: canAddSongs ? t('songs.addFirst') : requestLabel, onClick: addSong }
          : undefined;

    return (
      <section className="sig-catalog-page" aria-labelledby="my-songs-title">
        <header className="sig-catalog-heading">
          <div>
            <h1 id="my-songs-title">{t('songs.manageCharts', 'Manage charts')}</h1>
            <p>Edit and check the charts you own.</p>
          </div>
          <div className="sig-catalog-actions">
            <button
              type="button"
              className="sig-button"
              aria-label={healthBusy ? 'Scanning library' : 'Scan library'}
              title={healthBusy ? 'Scanning library' : 'Scan library health'}
              onClick={scanLibrary}
              disabled={healthBusy}
            >
              <span aria-hidden="true">↻</span> {healthBusy ? 'Scanning…' : 'Scan library'}
            </button>
            <button
              type="button"
              className="sig-button sig-button--primary"
              aria-label={canAddSongs ? 'New Song' : requestLabel}
              onClick={addSong}
            >
              <span aria-hidden="true">+</span>{' '}
              {canAddSongs ? t('songs.newSong').replace(/^\s*\+\s*/, '') : requestLabel}
            </button>
          </div>
        </header>
        <div className="sig-surface sig-catalog">
          <div className="sig-catalog-tools">
            <CatalogSearch
              placeholder={t('songs.searchPlaceholder')}
              query={query}
              language={languageFilter}
              filterId="my-songs-filters"
              filtersOpen={filtersOpen}
              onQueryChange={(value) => {
                setQuery(value);
                setPage(1);
                setSessionItem('cv_mysongs_page', '1');
              }}
              onSearch={doSearch}
              onClear={handleClear}
              onToggleFilters={() => setFiltersOpen((open) => !open)}
            />
            <div className="sig-segments" role="tablist" aria-label="Song library views">
              {tabs.map((filter, index) => (
                <button
                  key={filter}
                  id={`my-songs-tab-${filter}`}
                  type="button"
                  role="tab"
                  aria-selected={libraryFilter === filter}
                  aria-controls="my-songs-results"
                  tabIndex={libraryFilter === filter ? 0 : -1}
                  className="sig-segment"
                  onKeyDown={(event) => {
                    const target =
                      event.key === 'ArrowRight'
                        ? (index + 1) % tabs.length
                        : event.key === 'ArrowLeft'
                          ? (index + tabs.length - 1) % tabs.length
                          : event.key === 'Home'
                            ? 0
                            : event.key === 'End'
                              ? tabs.length - 1
                              : -1;
                    if (target < 0) return;
                    event.preventDefault();
                    event.currentTarget.parentElement?.querySelectorAll('button')[target]?.focus();
                  }}
                  onClick={() => selectLibraryFilter(filter)}
                >
                  {filter === 'all' ? 'All songs' : filter === 'favorites' ? 'Favorites' : 'Recently played'}
                </button>
              ))}
            </div>
          </div>
          <CatalogLanguage
            id="my-songs-filters"
            open={filtersOpen}
            language={languageFilter}
            onChange={(language) => {
              setLanguageFilter(language);
              setPage(1);
              load(query, language, 1);
            }}
          />
          <div className="sig-catalog-count">
            <span aria-hidden="true">Title / Artist</span>
            <span aria-live="polite">{loaded && requestStatus !== 'error' ? `${visibleSongs.length} shown` : ''}</span>
          </div>
          <section
            id="my-songs-results"
            className="sig-focus"
            role="tabpanel"
            aria-labelledby={`my-songs-tab-${libraryFilter}`}
            tabIndex={0}
          >
            {requestStatus === 'error' ? (
              <CatalogFeedback
                state="error"
                message="Couldn’t load songs."
                action={{ label: 'Try again', onClick: () => void load(...lastRequest.current) }}
              />
            ) : !loaded || (requestStatus === 'loading' && visibleSongs.length === 0) ? (
              <CatalogFeedback state="loading" message="Loading songs…" />
            ) : visibleSongs.length === 0 ? (
              <CatalogFeedback state="empty" message={emptyText} action={emptyAction} />
            ) : (
              <div key={resultsRevision} role="list" aria-label="Your songs" aria-busy={requestStatus === 'loading'}>
                {visibleSongs.map((song) => (
                  <LibrarySongRow
                    key={song.id}
                    song={song}
                    onOpen={() => openSong(song.id)}
                    onEdit={() => navigate('song-edit', { id: String(song.id) })}
                    isFavorite={favorites.includes(song.id)}
                    onToggleFavorite={() => toggleFavorite(song.id)}
                  />
                ))}
              </div>
            )}
          </section>
          {loaded && requestStatus !== 'error' && totalPagesForView > 1 && (
            <div className="sig-catalog-pagination">
              <Pagination page={page} totalPages={totalPagesForView} onPageChange={handlePageChange} />
            </div>
          )}
        </div>
        {health && (
          <div className="sig-surface sig-catalog-health" data-testid="library-health">
            <h3>Library health</h3>
            <p>
              {health.filter((song) => song.review.status === 'verified').length} with no structural warnings ·{' '}
              {health.filter((song) => song.review.status !== 'verified').length} need review
            </p>
            {health
              .filter((song) => song.review.status !== 'verified')
              .map((song) => (
                <button
                  key={song.id}
                  type="button"
                  className="sig-button sig-catalog-health-row"
                  onClick={() => navigate('song-edit', { id: String(song.id) })}
                  title="Open chart editor for review"
                >
                  <span>{song.title}{song.artist ? ` — ${song.artist}` : ''}</span>
                  <span>{song.review.warnings.map((warning) => warning.message).join(' ')}</span>
                </button>
              ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <>
      <div className="view-header">
        <h2 className="view-title">{t('songs.manageCharts', 'Manage charts')}</h2>
      </div>
      <div className="search-row">
        <div className="search-input-wrapper">
          <input
            type="search"
            placeholder={t('songs.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') doSearch();
            }}
          />
          {query && (
            <button className="search-clear-btn" onClick={handleClear} title="Clear search">
              &times;
            </button>
          )}
        </div>
        <button className="btn btn-ghost btn-sm" onClick={doSearch}>
          {t('songs.search')}
        </button>
        <button className="btn btn-sm" onClick={addSong}>
          {canAddSongs ? t('songs.newSong') : requestLabel}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={scanLibrary} disabled={healthBusy}>
          {healthBusy ? 'Scanning…' : 'Scan library'}
        </button>
      </div>
      <div className="library-toolbar" aria-label="Library views">
        <div className="library-filter-group" role="tablist">
          {(['all', 'favorites', 'recent'] as const).map((filter) => (
            <button
              key={filter}
              type="button"
              role="tab"
              aria-selected={libraryFilter === filter}
              className={`library-filter ${libraryFilter === filter ? 'active' : ''}`}
              onClick={() => setLibraryFilter(filter)}
            >
              {filter === 'all' ? 'All songs' : filter === 'favorites' ? '★ Favorites' : 'Recently played'}
            </button>
          ))}
        </div>
        <span className="library-count">{visibleSongs.length} shown</span>
      </div>
      <div className="song-grid">
        {loaded && visibleSongs.length === 0 ? (
          <EmptyState
            icon="&#127928;"
            text={query ? t('songs.noMatches') : t('songs.noSongs')}
            action={!query ? { label: canAddSongs ? t('songs.addFirst') : requestLabel, onClick: addSong } : undefined}
          />
        ) : (
          visibleSongs.map((s) => (
            <div className="library-song-row" key={s.id}>
              <SongCard
                song={s}
                isOwner
                onClick={() => openSong(s.id)}
                onEdit={() => navigate('song-edit', { id: String(s.id) })}
              />
              <button
                type="button"
                className={`library-favorite ${favorites.includes(s.id) ? 'active' : ''}`}
                aria-label={`${favorites.includes(s.id) ? 'Remove' : 'Add'} ${s.title} ${favorites.includes(s.id) ? 'from' : 'to'} favorites`}
                onClick={() => toggleFavorite(s.id)}
              >
                {favorites.includes(s.id) ? '★' : '☆'}
              </button>
            </div>
          ))
        )}
      </div>
      {health && (
        <div className="card" style={{ marginTop: 20 }} data-testid="library-health">
          <h3>Library health</h3>
          <p className="muted-text">
            {health.filter((s) => s.review.status === 'verified').length} with no structural warnings ·{' '}
            {health.filter((s) => s.review.status !== 'verified').length} need review
          </p>
          {health
            .filter((s) => s.review.status !== 'verified')
            .map((song) => (
              <button
                key={song.id}
                className="list-row library-health-row"
                onClick={() => navigate('song-edit', { id: String(song.id) })}
                title="Open chart editor for review"
              >
                <span>
                  {song.title}
                  {song.artist ? ` — ${song.artist}` : ''}
                </span>
                <span className="text-warning">{song.review.warnings.map((w) => w.message).join(' ')}</span>
              </button>
            ))}
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} onPageChange={handlePageChange} />
    </>
  );
}
