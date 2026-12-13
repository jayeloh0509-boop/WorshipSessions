import { useState, useEffect, useCallback, useRef } from 'react';
import { useApi } from '../hooks/useApi';
import { useI18n } from '../context/I18nContext';
import type { SongListItem, SongVersion } from '../types';

interface SongPickerProps {
  onPick: (song: SongListItem) => void;
  onClose: () => void;
}

export function SongPicker({ onPick, onClose }: SongPickerProps) {
  const api = useApi();
  const { t } = useI18n();
  const [songs, setSongs] = useState<SongListItem[]>([]);
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [versions, setVersions] = useState<SongVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [loading, setLoading] = useState(true);
  const request = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const node = dialog.current;
    const trigger = document.activeElement;
    node?.showModal?.();
    searchInput.current?.focus();
    return () => {
      request.current += 1;
      node?.close?.();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);

  const load = useCallback(
    async (q = '') => {
      const id = ++request.current;
      setLoading(true);
      setSearchError(false);
      try {
        const data = await api<SongListItem[]>('GET', '/api/songs/public' + (q ? `?q=${encodeURIComponent(q)}` : ''));
        if (id !== request.current) return;
        setSongs(data);
        setExpandedId(null);
      } catch {
        if (id === request.current) setSearchError(true);
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(search), search ? 180 : 0);
    return () => window.clearTimeout(timeout);
  }, [load, search]);

  const handleCardClick = async (s: SongListItem) => {
    if (s.version_count && s.version_count > 1) {
      if (expandedId === s.id) {
        setExpandedId(null);
      } else {
        setExpandedId(s.id);
        setLoadingVersions(true);
        try {
          const v = await api<SongVersion[]>('GET', `/api/songs/${s.id}/versions`);
          setVersions(v);
        } catch {
          /* ignore */
        } finally {
          setLoadingVersions(false);
        }
      }
    } else {
      onPick(s);
    }
  };

  return (
    <dialog
      className="sig-score-dialog sig-score"
      ref={dialog}
      aria-label="Quick Search · Add songs"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      data-overlay
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="setlist-add-content sig-score-picker">
        <div className="view-header">
          <h3 className="view-title">Quick Search · Add songs</h3>
          <button className="btn btn-ghost btn-sm" aria-label="Close song search" onClick={onClose}>
            &#10005;
          </button>
        </div>
        <div className="search-row" style={{ marginBottom: 8 }}>
          <input
            type="search"
            ref={searchInput}
            aria-label="Search songs to add"
            placeholder={t('songs.searchPlaceholder')}
            value={search}
            onChange={(e) => { request.current += 1; setLoading(true); setSearch(e.target.value); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && !loading && !searchError) {
                e.preventDefault();
                dialog.current?.querySelector<HTMLButtonElement>('.sig-score-search-result')?.focus();
              }
            }}
          />
          <button className="btn btn-ghost btn-sm" onClick={() => load(search)}>
            Search
          </button>
        </div>
        <div className="song-grid">
          {loading ? <p role="status">Searching the library…</p> : searchError ? <p role="alert">Couldn’t load songs. Use Search to try again.</p> : songs.length === 0 ? (
            <div className="empty">
              <div className="empty-text">{t('songs.noPublicSongs')}</div>
            </div>
          ) : (
            songs.map((s) => (
              <div key={s.id} className="song-picker-item" style={{ display: 'contents' }}>
                <button
                  type="button"
                  className="song-card sig-score-search-result"
                  onClick={() => handleCardClick(s)}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                    const buttons = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>('.sig-score-search-result') || []);
                    const next = buttons.indexOf(event.currentTarget) + (event.key === 'ArrowUp' ? -1 : 1);
                    event.preventDefault();
                    (buttons[next] || (next < 0 ? searchInput.current : event.currentTarget))?.focus();
                  }}
                  style={
                    expandedId === s.id ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 1px var(--accent)' } : {}
                  }
                >
                  <div className="song-card-info">
                    <div className="song-card-title">{s.title}</div>
                    <div className="song-card-meta">
                      {s.artist || ''}
                      {s.version_count && s.version_count > 1 && (
                        <span
                          className="badge badge-tag"
                          style={{ marginLeft: 8, background: 'var(--accent-alt)', color: 'white', fontSize: 10 }}
                        >
                          {s.version_count} Versions
                        </span>
                      )}
                    </div>
                  </div>
                  {s.key && <span className="sig-score-key">{s.key}</span>}
                </button>
                {expandedId === s.id && (
                  <div
                    className="song-card version-list-card"
                    style={{
                      gridColumn: '1 / -1',
                      marginTop: -12,
                      padding: '12px 16px',
                      borderTopLeftRadius: 0,
                      borderTopRightRadius: 0,
                      background: 'var(--bg-alt)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    {loadingVersions ? (
                      <div style={{ padding: 8, color: 'var(--muted)', fontSize: 13 }}>Loading versions...</div>
                    ) : (
                      <>
                        <div className="version-selector-container" style={{ background: 'var(--surface)' }}>
                          <span className="version-selector-label">Version</span>
                          <select
                            className="version-select-compact"
                            onChange={(e) => {
                              const vId = parseInt(e.target.value);
                              const v = versions.find((ver) => ver.id === vId);
                              if (v) onPick({ ...s, id: v.id, username: v.username });
                            }}
                            defaultValue=""
                          >
                            <option value="" disabled>
                              Select...
                            </option>
                            {versions.map((v, idx) => (
                              <option key={v.id} value={v.id}>
                                {idx + 1} (@{v.username}) {v.youtube_url ? '▶' : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 500 }}>
                          {versions.length} {t('setlist.versions').toLowerCase()}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
        <footer className="sig-score-search-hints"><span><kbd>↑</kbd> <kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Select</span><span><kbd>Esc</kbd> Close</span></footer>
      </div>
    </dialog>
  );
}
