import { useState, useEffect, useCallback } from 'react';
import { useApi } from '../hooks/useApi';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';
import { SetlistCard } from '../components/SetlistCard';
import { EmptyState } from '../components/EmptyState';
import { Pagination } from '../components/Pagination';
import type { SetlistListItem } from '../types';
import { getSessionItem, setSessionItem } from '../lib/storage';
import '../styles/signature-system.css';
import '../styles/signature-setlists.css';

interface PublicSetlistsViewProps {
  navigate: (view: string, params?: Record<string, string>) => void;
}

export function PublicSetlistsView({ navigate }: PublicSetlistsViewProps) {
  const apiCall = useApi();
  const { t } = useI18n();
  const toast = useToast();
  const [setlists, setSetlists] = useState<SetlistListItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState(() => getSessionItem('cv_publicsetlists_query') || '');
  const [dateFrom, setDateFrom] = useState(() => getSessionItem('cv_publicsetlists_date_from') || '');
  const [dateTo, setDateTo] = useState(() => getSessionItem('cv_publicsetlists_date_to') || '');
  const [showDates, setShowDates] = useState(() => getSessionItem('cv_publicsetlists_show_dates') === 'true');
  const [page, setPage] = useState(() => {
    const saved = getSessionItem('cv_publicsetlists_page');
    return saved ? parseInt(saved, 10) : 1;
  });
  const [totalPages, setTotalPages] = useState(1);

  const load = useCallback(
    async (q = '', from = '', to = '', targetPage = 1) => {
      const params: string[] = [];
      if (q) params.push(`q=${encodeURIComponent(q)}`);
      if (from) params.push(`date_from=${encodeURIComponent(from)}`);
      if (to) params.push(`date_to=${encodeURIComponent(to)}`);
      params.push(`page=${targetPage}`);
      params.push(`limit=20`);
      const qs = params.length > 0 ? `?${params.join('&')}` : '';
      try {
        interface PaginatedSetlistsResponse {
          setlists: SetlistListItem[];
          total: number;
          page: number;
          limit: number;
          totalPages: number;
        }
        const data = await apiCall<PaginatedSetlistsResponse>('GET', `/api/setlists/public${qs}`);
        setSetlists(data.setlists);
        setPage(data.page);
        setTotalPages(data.totalPages);
        setLoaded(true);

        setSessionItem('cv_publicsetlists_query', q);
        setSessionItem('cv_publicsetlists_date_from', from);
        setSessionItem('cv_publicsetlists_date_to', to);
        setSessionItem('cv_publicsetlists_page', String(data.page));
      } catch (e) {
        toast((e as Error).message, 'error');
      }
    },
    [apiCall, toast],
  );

  useEffect(() => {
    load(query, dateFrom, dateTo, page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const handleClear = () => {
    setQuery('');
    load('', dateFrom, dateTo, 1);
  };

  const handleSearch = () => load(query, dateFrom, dateTo, 1);

  const handlePageChange = (newPage: number) => {
    load(query, dateFrom, dateTo, newPage);
    window.scrollTo(0, 0);
  };

  const showSearch = !loaded || setlists.length > 0 || page > 1;

  return (
    <div className="studio-page studio-setlists signature-setlists">
      <header className="sig-setlists-heading">
        <div>
          <p className="sig-setlists-eyebrow">COMMUNITY</p>
          <h1 className="sig-setlists-title">{t('setlist.browseSetlists')}</h1>
          <p className="sig-setlists-lede">Explore arrangements shared by the community.</p>
        </div>
      </header>
      <nav className="sig-setlists-tabs" aria-label="Setlist collections">
        <button type="button" className="sig-setlists-tab" onClick={() => navigate('setlists')}>
          My Setlists
        </button>
        <button type="button" className="sig-setlists-tab" aria-current="page">
          Public Setlists
        </button>
      </nav>
      <div className="sig-surface sig-setlists-ledger">
        {showSearch && (
          <>
            <div className="sig-setlists-toolbar">
              <div className="sig-field sig-setlists-search">
                <input
                  type="search"
                  placeholder={t('setlist.searchPlaceholder')}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSearch();
                  }}
                />
                {query && (
                  <button
                    type="button"
                    className="sig-button sig-setlists-clear"
                    onClick={handleClear}
                    title="Clear search"
                    aria-label="Clear search"
                  >
                    &times;
                  </button>
                )}
              </div>
              <button
                type="button"
                className="sig-button"
                aria-pressed={showDates}
                onClick={() => {
                  const next = !showDates;
                  setShowDates(next);
                  setSessionItem('cv_publicsetlists_show_dates', String(next));
                }}
              >
                <span aria-hidden="true">&#128197;</span> Date
              </button>
              <button type="button" className="sig-button" onClick={handleSearch}>
                {t('songs.search')}
              </button>
            </div>
            {showDates && (
              <div className="sig-setlists-dates">
                <label className="sig-setlists-date-field">
                  <span>From</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => {
                      setDateFrom(e.target.value);
                      load(query, e.target.value, dateTo, 1);
                    }}
                  />
                </label>
                <label className="sig-setlists-date-field">
                  <span>To</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => {
                      setDateTo(e.target.value);
                      load(query, dateFrom, e.target.value, 1);
                    }}
                  />
                </label>
              </div>
            )}
          </>
        )}
        {loaded && setlists.length === 0 ? (
          <div className="sig-setlists-empty">
            <EmptyState icon="&#128269;" text={t('setlist.noPublicSetlists')} />
          </div>
        ) : (
          <>
            <div className="sig-setlists-groups">
              {setlists.map((sl) => (
                <SetlistCard
                  key={sl.id}
                  setlist={sl}
                  onClick={() => navigate('setlist-shared', { id: String(sl.id) })}
                  showUsername
                />
              ))}
            </div>
            <div className="sig-setlists-pagination">
              <Pagination page={page} totalPages={totalPages} onPageChange={handlePageChange} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
