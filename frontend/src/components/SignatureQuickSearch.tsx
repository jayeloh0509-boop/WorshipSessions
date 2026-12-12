import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useApi } from '../hooks/useApi';
import type { SongListItem } from '../types';

interface Props {
  onSelect: (id: number) => void;
}

type Results = { query: string; songs: SongListItem[]; error?: boolean };

/** Lets another surface (the navigation drawer, a search field) open the same dialog. */
export const OPEN_QUICK_SEARCH_EVENT = 'worshipsessions:open-quick-search';

export function SignatureQuickSearch({ onSelect }: Props) {
  const api = useApi();
  const dialog = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<Results | null>(null);
  const [active, setActive] = useState(0);
  const [attempt, retry] = useState(0);
  const search = query.trim();
  const ready = result?.query === search ? result : null;
  const matches = ready?.songs ?? [];

  function show(trigger?: HTMLElement | null) {
    if (!dialog.current || dialog.current.open || typeof dialog.current.showModal !== 'function') return;
    returnFocus.current =
      trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : triggerRef.current);
    setQuery('');
    setResult(null);
    setActive(0);
    dialog.current.showModal();
    setOpen(true);
    input.current?.focus();
  }

  useEffect(() => {
    function openFromEvent(event: Event) {
      const detail = (event as CustomEvent<{ trigger?: HTMLElement }>).detail;
      show(detail?.trigger ?? null);
    }
    function shortcut(event: globalThis.KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== 'k'
      )
        return;
      // Do not place a second modal above the existing navigation or editor dialog.
      if (!dialog.current?.open && document.querySelector('dialog[open]')) return;
      event.preventDefault();
      if (dialog.current?.open) dialog.current.close();
      else show();
    }
    window.addEventListener(OPEN_QUICK_SEARCH_EVENT, openFromEvent);
    window.addEventListener('keydown', shortcut);
    return () => {
      window.removeEventListener(OPEN_QUICK_SEARCH_EVENT, openFromEvent);
      window.removeEventListener('keydown', shortcut);
    };
  }, []);

  useEffect(() => {
    if (!open || !search) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: search, page: '1', limit: '8' });
      api<{ songs: SongListItem[] }>('GET', `/api/songs/public?${params}`).then(
        ({ songs }) => {
          if (!cancelled) setResult({ query: search, songs });
        },
        () => {
          if (!cancelled) setResult({ query: search, songs: [], error: true });
        },
      );
    }, 170);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [api, search, open, attempt]);

  function select(song: SongListItem) {
    returnFocus.current = null;
    dialog.current?.close();
    onSelect(song.id);
  }

  function keyboard(event: KeyboardEvent<HTMLDialogElement>) {
    // The modal owns keystrokes; do not let chart shortcuts change the song under it.
    if (!((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.current?.close();
      return;
    }
    if (event.key === 'Enter' && event.target === input.current && matches.length) {
      event.preventDefault();
      select(matches[active] ?? matches[0]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (
        !matches.length ||
        (event.target !== input.current &&
          !(event.target instanceof Element && event.target.closest('.sig-quick-results')))
      )
        return;
      event.preventDefault();
      const focusedIndex = matches.findIndex((_, index) => document.getElementById(`${id}-${index}`) === event.target);
      const position =
        ((focusedIndex < 0 ? active : focusedIndex) + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) %
        matches.length;
      setActive(position);
      const next = document.getElementById(`${id}-${position}`);
      if (focusedIndex >= 0) next?.focus({ preventScroll: true });
      next?.scrollIntoView({ block: 'nearest' });
    }
  }

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="sig-button sig-icon-button sig-quick-trigger"
        aria-label="Quick search"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        title="Quick search (Ctrl or Cmd + K)"
        onClick={() => show(triggerRef.current)}
      >
        <svg
          viewBox="0 0 24 24"
          width="19"
          height="19"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <circle cx="10.8" cy="10.8" r="6.3" />
          <path d="m15.5 15.5 4 4" strokeLinecap="round" />
        </svg>
      </button>
      <dialog
        ref={dialog}
        className="sig-dialog sig-quick-search"
        aria-labelledby={`${id}-title`}
        onKeyDown={keyboard}
        onClose={() => {
          setOpen(false);
          if (returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true });
          returnFocus.current = null;
        }}
      >
        <header>
          <h2 id={`${id}-title`}>Quick search</h2>
          <button
            type="button"
            className="sig-button sig-icon-button"
            aria-label="Close quick search"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </header>
        <label className="sig-quick-input">
          <span>Search the Library</span>
          <input
            ref={input}
            type="search"
            maxLength={120}
            value={query}
            onChange={(event) => {
              setActive(0);
              setQuery(event.target.value);
            }}
            placeholder="Title or artist"
          />
        </label>
        <div className="sig-quick-status" role="status">
          {!search
            ? 'Find a chart by title or artist.'
            : !ready
              ? 'Searching…'
              : ready.error
                ? 'Search is unavailable. Check your connection and try again.'
                : !matches.length
                  ? 'No charts found.'
                  : `${active + 1} of ${matches.length}: ${matches[active]?.title ?? matches[0].title}`}
        </div>
        {ready?.error && (
          <button
            type="button"
            className="sig-button"
            onClick={() => {
              setResult(null);
              retry((value) => value + 1);
              input.current?.focus();
            }}
          >
            Retry search
          </button>
        )}
        {matches.length > 0 && (
          <ul className="sig-quick-results">
            {matches.map((song, index) => (
              <li key={song.id}>
                <button
                  type="button"
                  id={`${id}-${index}`}
                  data-highlighted={index === active}
                  onClick={() => select(song)}
                >
                  <span>
                    <b>{song.title}</b>
                    {song.artist && <small>{song.artist}</small>}
                  </span>
                  {song.key && <span className="sig-key">{song.key}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        <footer>
          ↑ ↓ Select <span>Enter Open</span>
          <span>Esc Close</span>
        </footer>
      </dialog>
    </>
  );
}
