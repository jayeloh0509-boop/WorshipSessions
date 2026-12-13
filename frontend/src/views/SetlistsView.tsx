import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';
import { useLocalSetlists } from '../hooks/useLocalSetlists';
import { SetlistCard } from '../components/SetlistCard';
import { EmptyState } from '../components/EmptyState';
import { Pagination } from '../components/Pagination';
import type { SetlistListItem } from '../types';
import { getSessionItem, setSessionItem } from '../lib/storage';
import '../styles/signature-system.css';
import '../styles/signature-setlists.css';

interface SetlistsViewProps {
  navigate: (view: string, params?: Record<string, string>) => void;
  initialTab?: string;
}

function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

function daysUntil(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const target = startOfDay(new Date(dateStr + 'T00:00:00'));
  const today = startOfDay(new Date());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function dateBadgeLabel(dateStr: string | null | undefined): {
  month: string;
  day: string;
  countdown: string;
  countdownKind: 'today' | 'soon' | 'later' | 'past' | 'none';
} {
  if (!dateStr) return { month: '', day: '', countdown: '', countdownKind: 'none' };
  const d = new Date(dateStr + 'T00:00:00');
  const month = d.toLocaleString('en-US', { month: 'short' }).toUpperCase();
  const day = String(d.getDate()).padStart(2, '0');
  const days = daysUntil(dateStr);
  let countdown = '';
  let countdownKind: 'today' | 'soon' | 'later' | 'past' | 'none' = 'none';
  if (days === 0) {
    countdown = 'Today';
    countdownKind = 'today';
  } else if (days !== null && days > 0) {
    countdown = days === 1 ? 'Tomorrow' : `in ${days} days`;
    countdownKind = days <= 7 ? 'soon' : 'later';
  } else if (days !== null && days < 0) {
    const ago = Math.abs(days);
    countdown = ago === 1 ? 'Yesterday' : `${ago}d ago`;
    countdownKind = 'past';
  }
  return { month, day, countdown, countdownKind };
}

export function SetlistsView({ navigate }: SetlistsViewProps) {
  const apiCall = useApi();
  const { user } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const ls = useLocalSetlists();

  const activeTab = user ? 'cloud' : 'local';

  const [setlists, setSetlists] = useState<SetlistListItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [query, setQuery] = useState(() => getSessionItem('cv_setlists_query') || '');
  const [dateFrom, setDateFrom] = useState(() => getSessionItem('cv_setlists_date_from') || '');
  const [dateTo, setDateTo] = useState(() => getSessionItem('cv_setlists_date_to') || '');
  const [showDates, setShowDates] = useState(() => getSessionItem('cv_setlists_show_dates') === 'true');
  const [showPast, setShowPast] = useState(false);
  const [page, setPage] = useState(() => {
    const saved = getSessionItem('cv_setlists_page');
    return saved ? parseInt(saved, 10) : 1;
  });
  const [totalPages, setTotalPages] = useState(1);
  const nameRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (q = '', from = '', to = '', targetPage = 1) => {
      if (!user) return;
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
        const data = await apiCall<PaginatedSetlistsResponse>('GET', `/api/setlists${qs}`);
        setSetlists(data.setlists);
        setPage(data.page);
        setTotalPages(data.totalPages);
        setLoaded(true);

        setSessionItem('cv_setlists_query', q);
        setSessionItem('cv_setlists_date_from', from);
        setSessionItem('cv_setlists_date_to', to);
        setSessionItem('cv_setlists_page', String(data.page));
      } catch (e) {
        toast((e as Error).message, 'error');
      }
    },
    [apiCall, toast, user],
  );

  useEffect(() => {
    if (activeTab === 'cloud') {
      load(query, dateFrom, dateTo, page);
    } else {
      setLoaded(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, activeTab]);

  useEffect(() => {
    if (showNew && nameRef.current) nameRef.current.focus();
  }, [showNew]);

  const create = async () => {
    if (!newName.trim()) {
      toast(t('setlist.nameRequired'), 'error');
      return;
    }
    if (newName.length > 200) {
      toast('Name too long', 'error');
      return;
    }

    if (activeTab === 'local') {
      const sl = ls.create(newName.trim());
      if (!sl) {
        toast('Max 50 setlists', 'error');
        return;
      }
      toast(t('setlist.created'), 'success');
      navigate('setlist-edit', { id: sl.id });
    } else {
      try {
        const result = await apiCall<{ id: number }>('POST', '/api/setlists', { name: newName.trim() });
        toast(t('setlist.created'), 'success');
        navigate('setlist-edit', { id: String(result.id) });
      } catch (e) {
        toast((e as Error).message, 'error');
      }
    }
  };

  const duplicateCloud = async (id: number | string, name: string) => {
    try {
      const result = await apiCall<{ id: number }>('POST', `/api/setlists/${id}/duplicate`, { name: `${name} Copy` });
      toast('Setlist duplicated', 'success');
      await load(query, dateFrom, dateTo, page);
      navigate('setlist-edit', { id: String(result.id) });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const duplicateLocal = (id: string, name: string) => {
    const copy = ls.duplicate(id, `${name} Copy`);
    if (!copy) {
      toast('Max 50 setlists', 'error');
      return;
    }
    toast('Setlist duplicated', 'success');
  };

  const handleClear = () => {
    setQuery('');
    if (activeTab === 'local') {
      setSessionItem('cv_setlists_query', '');
    } else {
      load('', dateFrom, dateTo, 1);
    }
  };

  const handleSearch = () => {
    if (activeTab === 'cloud') {
      load(query, dateFrom, dateTo, 1);
    }
  };

  const handlePageChange = (newPage: number) => {
    if (activeTab === 'cloud') {
      load(query, dateFrom, dateTo, newPage);
      window.scrollTo(0, 0);
    }
  };

  const localSetlistsToRender = useMemo(() => {
    return query.trim() ? ls.setlists.filter((sl) => sl.name.toLowerCase().includes(query.toLowerCase())) : ls.setlists;
  }, [ls.setlists, query]);

  // Build the items shown in the list (cloud or local, normalized to a common shape)
  type DisplaySetlist = {
    id: number | string;
    name: string;
    song_count: number;
    event_date: string | null;
    visibility: string;
    username?: string;
    isLocal: boolean;
    updated_at?: string;
  };

  const displaySetlists: DisplaySetlist[] = useMemo(() => {
    if (activeTab === 'cloud') {
      return setlists.map((s) => ({
        id: s.id,
        name: s.name,
        song_count: s.song_count,
        event_date: s.event_date,
        visibility: s.visibility,
        username: s.username,
        isLocal: false,
        updated_at: s.updated_at,
      }));
    }
    return localSetlistsToRender.map((sl) => ({
      id: sl.id,
      name: sl.name,
      song_count: sl.entries.length,
      event_date: null,
      visibility: 'private',
      isLocal: true,
    }));
  }, [activeTab, setlists, localSetlistsToRender]);

  // Group setlists by recency
  const groups = useMemo(() => {
    const upcoming: DisplaySetlist[] = [];
    const drafts: DisplaySetlist[] = [];
    const past: DisplaySetlist[] = [];

    displaySetlists.forEach((sl) => {
      const d = daysUntil(sl.event_date);
      if (d === null) drafts.push(sl);
      else if (d < 0) past.push(sl);
      else upcoming.push(sl);
    });

    upcoming.sort((a, b) => (a.event_date || '').localeCompare(b.event_date || ''));
    drafts.sort((a, b) => a.name.localeCompare(b.name));
    past.sort((a, b) => (b.event_date || '').localeCompare(a.event_date || ''));

    return { upcoming, drafts, past };
  }, [displaySetlists]);

  // Stats for the hero row
  const stats = useMemo(() => {
    const total = displaySetlists.length;
    const totalSongs = displaySetlists.reduce((acc, sl) => acc + (sl.song_count || 0), 0);
    const next = groups.upcoming[0];
    const nextLabel = next ? dateBadgeLabel(next.event_date).countdown : null;
    const drafts = groups.drafts.length;
    return { total, totalSongs, next, nextLabel, drafts };
  }, [displaySetlists, groups]);

  const renderCard = (sl: DisplaySetlist) => {
    if (sl.isLocal) {
      return (
        <SetlistCard
          key={sl.id}
          setlist={{
            id: sl.id,
            name: sl.name,
            visibility: 'private',
            song_count: sl.song_count,
            event_date: null,
          }}
          onClick={() => navigate('setlist-edit', { id: String(sl.id) })}
          onPrepare={() => navigate('setlist-edit', { id: String(sl.id) })}
          onDuplicate={() => duplicateLocal(String(sl.id), sl.name)}
          onPlay={() => navigate('setlist-play', { id: String(sl.id), local: '1' })}
        />
      );
    }
    return (
      <SetlistCard
        key={sl.id}
        setlist={{
          id: sl.id,
          name: sl.name,
          visibility: sl.visibility,
          song_count: sl.song_count,
          event_date: sl.event_date,
          username: sl.username,
          updated_at: sl.updated_at,
        }}
        onClick={() => navigate('setlist-edit', { id: String(sl.id) })}
        onPrepare={() => navigate('setlist-edit', { id: String(sl.id) })}
        onDuplicate={() => void duplicateCloud(sl.id, sl.name)}
        onPlay={() => navigate('setlist-play', { id: String(sl.id) })}
      />
    );
  };

  const isEmpty = displaySetlists.length === 0 && loaded;
  const hasNoUpcoming = groups.upcoming.length === 0;
  const hasNoDrafts = groups.drafts.length === 0;
  const hasNoPast = groups.past.length === 0;
  const hasAnyItems = groups.upcoming.length + groups.drafts.length > 0;

  return (
    <div className="studio-page studio-setlists signature-setlists">
      <header className="sig-setlists-heading">
        <div>
          <p className="sig-setlists-eyebrow">YOUR SETLISTS</p>
          <h1 className="sig-setlists-title">{t('setlist.title')}</h1>
          <p className="sig-setlists-lede">Prepare the flow. Leave room for the moment.</p>
        </div>
        <button
          type="button"
          className="sig-button sig-button--primary sig-setlists-create"
          onClick={() => setShowNew(true)}
        >
          {t('setlist.newSetlist')}
        </button>
      </header>

      {user && loaded && hasAnyItems && (
        <div className="sig-setlists-summary" aria-label="Setlist overview">
          <div className="sig-setlists-summary-item">
            <span className="sig-setlists-summary-value">{stats.total}</span>
            <span>Setlists on this page</span>
          </div>
          <div className="sig-setlists-summary-item">
            <span className="sig-setlists-summary-value">{stats.totalSongs}</span>
            <span>Songs in these setlists</span>
          </div>
          <div className="sig-setlists-summary-item sig-setlists-summary-item--next">
            <span>Next service on this page</span>
            {stats.next ? (
              <>
                <span className="sig-setlists-summary-value">
                  {new Date(stats.next.event_date + 'T00:00:00').toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
                <span className="sig-setlists-summary-sub">
                  {dateBadgeLabel(stats.next.event_date).countdown} · {stats.next.name}
                </span>
              </>
            ) : (
              <>
                <span className="sig-setlists-summary-value sig-setlists-summary-value--muted">—</span>
                <span className="sig-setlists-summary-sub">No upcoming service</span>
              </>
            )}
          </div>
          <div className="sig-setlists-summary-item">
            <span className="sig-setlists-summary-value">{stats.drafts}</span>
            <span>Drafts on this page</span>
          </div>
        </div>
      )}

      <nav className="sig-setlists-tabs" aria-label="Setlist collections">
        <button type="button" className="sig-setlists-tab" aria-current="page">
          My Setlists
        </button>
        <button type="button" className="sig-setlists-tab" onClick={() => navigate('public-setlists')}>
          Public Setlists
        </button>
      </nav>
      {!user && (
        <p className="sig-setlists-note">
          These setlists are saved in your browser. Sign in to create server-synced setlists.
        </p>
      )}
      {showNew && (
        <div className="sig-setlists-create-row">
          <label className="sig-field sig-setlists-name">
            <input
              ref={nameRef}
              type="text"
              aria-label={t('setlist.namePlaceholder')}
              placeholder={t('setlist.namePlaceholder')}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void create();
              }}
            />
          </label>
          <button type="button" className="sig-button sig-button--primary" onClick={() => void create()}>
            {t('setlist.create')}
          </button>
          <button type="button" className="sig-button" onClick={() => setShowNew(false)}>
            {t('songEdit.cancel')}
          </button>
        </div>
      )}
      <div className="sig-surface sig-setlists-ledger">
        <div className="sig-setlists-toolbar">
          <div className="sig-field sig-setlists-search">
            <input
              type="search"
              placeholder={t('setlist.searchPlaceholder')}
              value={query}
              onChange={(e) => {
                const val = e.target.value;
                setQuery(val);
                if (activeTab === 'local') {
                  setSessionItem('cv_setlists_query', val);
                }
              }}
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
          {activeTab === 'cloud' && (
            <button
              type="button"
              className="sig-button"
              aria-pressed={showDates}
              onClick={() => {
                const next = !showDates;
                setShowDates(next);
                setSessionItem('cv_setlists_show_dates', String(next));
              }}
            >
              <span aria-hidden="true">&#128197;</span> Date
            </button>
          )}
          <button type="button" className="sig-button" onClick={handleSearch}>
            {t('songs.search')}
          </button>
        </div>
        {activeTab === 'cloud' && showDates && (
          <div className="sig-setlists-dates">
            <label className="sig-setlists-date-field">
              <span>From</span>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </label>
            <label className="sig-setlists-date-field">
              <span>To</span>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </label>
          </div>
        )}

        {isEmpty && (
          <div className="sig-setlists-empty">
            <EmptyState
              icon="&#127926;"
              text={user ? t('setlist.noSetlists') : 'No setlists yet'}
              action={
                user
                  ? {
                      label: '+ Create your first setlist',
                      onClick: () => setShowNew(true),
                    }
                  : {
                      label: '+ Create a local setlist',
                      onClick: () => setShowNew(true),
                    }
              }
            />
          </div>
        )}

        {loaded && !isEmpty && (
          <div className="sig-setlists-groups">
            {!hasNoUpcoming && (
              <section className="sig-setlists-group" aria-labelledby="setlists-group-upcoming">
                <h2 id="setlists-group-upcoming" className="sig-setlists-group-head">
                  <span className="sig-setlists-group-title">Up next</span>
                  <span className="sig-setlists-group-count">{groups.upcoming.length}</span>
                </h2>
                {groups.upcoming.map(renderCard)}
              </section>
            )}

            {!hasNoDrafts && (
              <section className="sig-setlists-group" aria-labelledby="setlists-group-drafts">
                <h2 id="setlists-group-drafts" className="sig-setlists-group-head">
                  <span className="sig-setlists-group-title">Drafts</span>
                  <span className="sig-setlists-group-count">{groups.drafts.length}</span>
                </h2>
                {groups.drafts.map(renderCard)}
              </section>
            )}

            {!hasNoPast && (
              <section className="sig-setlists-group" aria-labelledby="setlists-group-past">
                <button
                  type="button"
                  id="setlists-group-past"
                  className="sig-setlists-group-head sig-setlists-group-toggle"
                  onClick={() => setShowPast((s) => !s)}
                  aria-expanded={showPast}
                >
                  <span className="sig-setlists-group-title">
                    Past services
                    <span className="sig-setlists-group-chevron" aria-hidden="true">
                      {showPast ? '▾' : '▸'}
                    </span>
                  </span>
                  <span className="sig-setlists-group-count">{groups.past.length}</span>
                </button>
                {showPast && groups.past.map(renderCard)}
              </section>
            )}
          </div>
        )}

        {activeTab === 'cloud' && (
          <div className="sig-setlists-pagination">
            <Pagination page={page} totalPages={totalPages} onPageChange={handlePageChange} />
          </div>
        )}
      </div>
    </div>
  );
}
