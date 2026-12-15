import { useChartTone } from '../hooks/useChartTone';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useState, useCallback, useMemo, useRef, useEffect, useLayoutEffect } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';
import { useSwipe } from '../hooks/useSwipe';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useSetlistPlayer } from '../hooks/useSetlistPlayer';
import { useFontScale } from '../hooks/useFontScale';
import { useTwoCol } from '../hooks/useTwoCol';
import { useLiveMode } from '../hooks/useLiveMode';
import { useAutoScroll } from '../hooks/useAutoScroll';
import { LiveSectionTracker } from '../components/LiveSectionTracker';
import { SessionControl } from '../components/SessionControl';
import { useSetlistSession } from '../hooks/useSetlistSession';
import { ChordSheet } from '../components/ChordSheet';
import { Toolbar } from '../components/Toolbar';
import { SettingsPanel } from '../components/SettingsPanel';
import { SongQueue } from '../components/SongQueue';
import { Loading } from '../components/Loading';
import {
  renderChordPro,
  getSongKey,
  getKeyShortcut,
  clampFontSize,
  songHasKey,
  resolveEffectivePreferences,
  autoFit,
} from '../lib/chords';
import { useSetlistPreferences } from '../hooks/useSetlistPreferences';
import { getTransposeForKeyTarget, normalizeTransposeOffset } from '../lib/keys';
import type { Setlist } from '../types';
import '../styles/live-mode.css';

interface SetlistPlayViewProps {
  setlistId: number | string;
  isLocal?: boolean;
  initialSetlist?: Setlist;
  initialIndex?: number;
  navigate: (view: string, params?: Record<string, string>) => void;
}

export function SetlistPlayView({
  setlistId,
  isLocal: _isLocal,
  initialSetlist,
  initialIndex,
  navigate,
}: SetlistPlayViewProps) {
  const apiCall = useApi();
  const { t } = useI18n();
  const toast = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const chartScrollRef = useRef<HTMLDivElement>(null);
  const liveMode = useLiveMode(containerRef);
  const autoScroll = useAutoScroll(liveMode.active, chartScrollRef);
  const pauseAutoScroll = autoScroll.pause;
  const [autoScrollControlsVisible, setAutoScrollControlsVisible] = useState(false);
  const [lineSpacing, setLineSpacing] = useState(() => {
    try {
      const value = Number(localStorage.getItem('worshipsessions-line-spacing'));
      return Number.isFinite(value) && value >= 1.1 && value <= 2.2 ? value : 1.45;
    } catch {
      return 1.45;
    }
  });
  const [holdToAdvance, setHoldToAdvance] = useState(() => {
    try {
      return localStorage.getItem('worshipsessions-hold-to-advance') !== 'false';
    } catch {
      return true;
    }
  });
  const changeHoldToAdvance = useCallback((value: boolean) => {
    setHoldToAdvance(value);
    try {
      localStorage.setItem('worshipsessions-hold-to-advance', String(value));
    } catch {
      /* optional storage */
    }
  }, []);
  const [highContrast, setHighContrast] = useState(() => {
    try {
      return localStorage.getItem('worshipsessions-high-contrast') === 'true';
    } catch {
      return false;
    }
  });
  const changeHighContrast = useCallback((value: boolean) => {
    setHighContrast(value);
    try {
      localStorage.setItem('worshipsessions-high-contrast', String(value));
    } catch {
      /* best-effort */
    }
  }, []);
  const changeLineSpacing = useCallback((delta: number) => {
    setLineSpacing((current) => {
      const next = Math.max(1.1, Math.min(2.2, Math.round((current + delta) * 10) / 10));
      try {
        localStorage.setItem('worshipsessions-line-spacing', String(next));
      } catch {
        /* best-effort */
      }
      return next;
    });
  }, []);

  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  // Global setlist settings
  const [slNashville, setSlNashville] = useState(false);
  const [slHideYt, setSlHideYt] = useState(false);
  const [slOptionsOpen, setSlOptionsOpen] = useState(false);
  const { tone, toggleTone } = useChartTone();
  const fontScale = useFontScale();
  const twoColState = useTwoCol();
  const [autoFitActive, setAutoFitActive] = useState(false);

  const {
    setlist,
    entry,
    index,
    total,
    offline,
    retry,
    goTo,
    prev,
    next,
    exit,
    updateEntry,
    removeCurrentMissing,
    removeAllMissing,
    isModified,
    saveOnline,
    saveLocal,
  } = useSetlistPlayer({
    setlistId,
    isLocal: _isLocal,
    initialSetlist,
    initialIndex,
    navigate,
    onNavigate: () => {
      setEditing(false);
    },
  });

  const { user: sessionUser } = useAuth();
  const session = useSetlistSession({
    setlistId,
    enabled: !!setlist && !setlist.isLocal && !!sessionUser,
    isOwner: !!setlist?.user_id && !!sessionUser && setlist.user_id === sessionUser.id,
    entries: setlist?.entries ?? [],
    index,
    goTo,
  });

  // Handle auto-fit logic
  useEffect(() => {
    setAutoFitActive(false);
  }, [index]);

  const content = entry ? entry.content_override || entry.content : '';
  const keyShortcut = useMemo(() => getKeyShortcut(content, entry?.content), [content, entry?.content]);

  const { user } = useAuth();
  const isOwner = setlist?.user_id && user && setlist.user_id === user.id;

  // Effective values for current entry
  const globalPrefs = useMemo(
    () => ({
      nashville: slNashville,
      twoCol: twoColState.twoCol,
      fontSize: fontScale.fontSize,
      hideYt: slHideYt,
    }),
    [slNashville, twoColState.twoCol, fontScale.fontSize, slHideYt],
  );

  const effectivePrefs = useSetlistPreferences(entry, globalPrefs);
  const effNum = effectivePrefs.nashville;
  const effTwoCol = effectivePrefs.twoCol;
  const effFont = effectivePrefs.fontSize;
  const hideYt = effectivePrefs.hideYt;
  const keyDisplay = entry ? getSongKey(content, entry.transpose) : '';

  const entryTranspose = entry?.transpose ?? 0;
  const renderedHtml = useMemo(() => {
    if (!entry) return '';
    return renderChordPro(content, entryTranspose, !!effNum);
  }, [content, effNum, entry, entryTranspose]);

  // Transpose
  const transpose = useCallback(
    (delta: number) => {
      if (!setlist || !entry) return;
      updateEntry({ transpose: normalizeTransposeOffset(entry.transpose + delta) });
    },
    [setlist, entry, updateEntry],
  );

  // Per-song overrides
  const toggleEntryNum = useCallback(
    (checked: boolean) => {
      if (!entry) return;
      const globalVal = slNashville;
      updateEntry({
        _num: checked === !!globalVal ? null : checked ? 1 : 0,
      });
    },
    [entry, slNashville, updateEntry],
  );

  const toggleEntryTwoCol = useCallback(() => {
    if (!entry) return;
    const prefs = resolveEffectivePreferences(entry, {
      nashville: slNashville,
      twoCol: twoColState.twoCol,
      fontSize: fontScale.fontSize,
      hideYt: slHideYt,
    });
    const nextVal = !prefs.twoCol;
    updateEntry({ _twoCol: nextVal === !!twoColState.twoCol ? null : nextVal });
  }, [entry, slNashville, twoColState.twoCol, fontScale.fontSize, slHideYt, updateEntry]);

  const changeEntryFont = useCallback(
    (delta: number) => {
      if (!entry) return;
      const prefs = resolveEffectivePreferences(entry, {
        nashville: slNashville,
        twoCol: twoColState.twoCol,
        fontSize: fontScale.fontSize,
        hideYt: slHideYt,
      });
      const nextVal = clampFontSize(prefs.fontSize + delta);
      updateEntry({ _font: nextVal === fontScale.fontSize ? null : nextVal });
    },
    [entry, slNashville, twoColState.twoCol, fontScale.fontSize, slHideYt, updateEntry],
  );

  // Key picker
  const pickKey = useCallback(
    (targetKey: string) => {
      if (!entry) return;
      const next = getTransposeForKeyTarget(entry.transpose, keyDisplay, targetKey);
      if (next !== entry.transpose) updateEntry({ transpose: next });
    },
    [entry, keyDisplay, updateEntry],
  );

  // Inline editor
  const openEditor = useCallback(() => {
    if (liveMode.active || !entry || setlist?.isLocal) return;
    setEditContent(entry.content_override || entry.content);
    setEditing(true);
  }, [entry, setlist, liveMode.active]);

  const saveEditorToSetlist = async () => {
    if (!setlist || !entry) return;
    try {
      await apiCall('PUT', `/api/setlists/${setlist.id}/entries/${entry.entry_id}`, { content_override: editContent });
      updateEntry({ content_override: editContent });
      setEditing(false);
      toast(t('setlist.editSaved'), 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const saveEditorAsVersion = async () => {
    if (!setlist || !entry) return;
    try {
      await apiCall('POST', `/api/songs/${entry.song_id}/version`, { content: editContent });
      await apiCall('PUT', `/api/setlists/${setlist.id}/entries/${entry.entry_id}`, { content_override: editContent });
      updateEntry({ content_override: editContent });
      setEditing(false);
      toast(t('setlist.versionCreated'), 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const selectSong = useCallback(
    (targetIndex: number) => {
      if (targetIndex === index) return;
      pauseAutoScroll();
      goTo(targetIndex);
    },
    [index, pauseAutoScroll, goTo],
  );

  const reveal = useRef<HTMLButtonElement>(null);
  const speed = useRef<HTMLButtonElement>(null);
  const leave = useRef<HTMLButtonElement>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const surface = confirmExit
    ? 'exit'
    : liveMode.controlsVisible
      ? 'controls'
      : autoScrollControlsVisible
        ? 'speed'
        : null;
  const previousSurface = useRef(surface);
  const dismiss = () => {
    setConfirmExit(false);
    liveMode.hideControls();
    setAutoScrollControlsVisible(false);
    setSlOptionsOpen(false);
  };
  useLayoutEffect(() => {
    const previous = previousSurface.current;
    previousSurface.current = surface;
    const target = surface
      ? containerRef.current?.querySelector<HTMLElement>(`[data-surface="${surface}"] button:not(:disabled)`)
      : previous === 'exit'
        ? leave.current
        : previous === 'speed'
          ? speed.current
          : previous
            ? reveal.current
            : null;
    target?.focus({ preventScroll: true });
  }, [surface]);
  const wasLive = useRef(false);
  useLayoutEffect(() => {
    if (liveMode.active) chartScrollRef.current?.focus({ preventScroll: true });
    else if (wasLive.current && document.activeElement === document.body)
      containerRef.current?.querySelector<HTMLElement>('.live-mode-button')?.focus({ preventScroll: true });
    wasLive.current = liveMode.active;
  }, [liveMode.active]);

  // Swipe
  useSwipe({
    onNext: next,
    onPrev: prev,
    enabled: !editing && !!setlist && !surface,
    containerRef:
      liveMode.active && !entry?.is_missing && !entry?.is_private_placeholder ? chartScrollRef : containerRef,
  });

  const liveNextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressLiveNextClickRef = useRef(false);
  const [liveNextHolding, setLiveNextHolding] = useState(false);

  const advanceLiveNext = useCallback(() => {
    autoScroll.pause();
    next();
  }, [autoScroll, next]);

  const startLiveNextHold = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!holdToAdvance || event.pointerType === 'mouse') return;
      if (liveNextTimerRef.current) clearTimeout(liveNextTimerRef.current);
      suppressLiveNextClickRef.current = false;
      setLiveNextHolding(true);
      liveNextTimerRef.current = setTimeout(() => {
        liveNextTimerRef.current = null;
        suppressLiveNextClickRef.current = true;
        setLiveNextHolding(false);
        advanceLiveNext();
      }, 450);
    },
    [advanceLiveNext, holdToAdvance],
  );

  const cancelLiveNextHold = useCallback(() => {
    if (liveNextTimerRef.current) {
      clearTimeout(liveNextTimerRef.current);
      liveNextTimerRef.current = null;
      suppressLiveNextClickRef.current = true;
    }
    setLiveNextHolding(false);
  }, []);

  const handleLiveNextClick = useCallback(() => {
    if (suppressLiveNextClickRef.current) {
      suppressLiveNextClickRef.current = false;
      return;
    }
    advanceLiveNext();
  }, [advanceLiveNext]);

  // Keyboard shortcuts
  const shortcuts = useMemo(
    () => ({
      ArrowLeft: (e: KeyboardEvent) => {
        e.preventDefault();
        autoScroll.pause();
        prev();
      },
      ArrowRight: (e: KeyboardEvent) => {
        e.preventDefault();
        autoScroll.pause();
        next();
      },
      ArrowUp: (e: KeyboardEvent) => {
        e.preventDefault();
        transpose(1);
      },
      ArrowDown: (e: KeyboardEvent) => {
        e.preventDefault();
        transpose(-1);
      },
      ' ': (e: KeyboardEvent) => {
        if (!liveMode.active) return;
        e.preventDefault();
        autoScroll.toggle();
      },
      n: () => {
        if (entry) toggleEntryNum(!entry.nashville);
      },
      N: () => {
        if (entry) toggleEntryNum(!entry.nashville);
      },
      e: () => openEditor(),
      E: () => openEditor(),
      Escape: () => {
        if (editing) setEditing(false);
        else if (liveMode.active) setConfirmExit(true);
        else exit();
      },
    }),
    [prev, next, transpose, entry, toggleEntryNum, openEditor, editing, exit, liveMode.active, autoScroll],
  );

  useKeyboardShortcuts(
    surface === 'speed' ? { ' ': shortcuts[' '] } : shortcuts,
    !!setlist && (!surface || surface === 'speed'),
  );

  useEffect(() => {
    pauseAutoScroll();
    if (chartScrollRef.current) chartScrollRef.current.scrollTop = 0;
  }, [index, pauseAutoScroll]);

  useEffect(
    () => () => {
      if (liveNextTimerRef.current) clearTimeout(liveNextTimerRef.current);
    },
    [],
  );

  const resetFont = () => {
    fontScale.resetFontSize();
    if (entry) updateEntry({ _font: null });
  };

  const handleExportAllPdf = async () => {
    if (!setlist || exportingPdf) return;
    setExportingPdf(true);
    try {
      const { exportSetlistPdf } = await import('../lib/pdf-export');
      const missing = await exportSetlistPdf(setlist, {
        nashville: slNashville,
        fontSize: fontScale.fontSize,
      });
      if (missing.length) {
        toast(`Setlist PDF exported, but these characters may be missing: ${missing.slice(0, 8).join(' ')}`, 'error');
      } else {
        toast('Setlist PDF exported', 'success');
      }
    } catch (e) {
      toast((e as Error).message || 'PDF export failed', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const doFit = () => {
    setAutoFitActive(true);
    // Use a small timeout to let the autoFit() calculation run with visual feedback
    setTimeout(() => {
      const result = autoFit();
      updateEntry({
        _font: result.fontSize === fontScale.fontSize ? null : result.fontSize,
        _twoCol: result.twoCol === !!twoColState.twoCol ? null : result.twoCol,
      });
      setAutoFitActive(false);
    }, 100);
  };

  if (!setlist) return <Loading />;
  if (!entry)
    return (
      <div className="empty">
        <div className="empty-text">{t('setlist.noSongsYet')}</div>
      </div>
    );

  // hideYt resolved in effectivePrefs above
  const nextEntry = setlist.entries[index + 1] || null;
  const nextSectionName =
    nextEntry?.section_name && nextEntry.section_id !== entry.section_id ? nextEntry.section_name : null;

  const notes =
    entry.song_notes || entry.transition_notes || (!liveMode.active && nextEntry) ? (
      <aside className={`setlist-live-notes${liveMode.active ? ' live' : ''}`} aria-label="Song preparation notes">
        {!liveMode.active && nextEntry && (
          <div>
            <strong>Up next</strong>
            <span>
              {nextEntry.title}
              {nextSectionName ? ` · ${nextSectionName}` : ''}
            </span>
          </div>
        )}
        {entry.song_notes && (
          <div>
            <strong>Song</strong>
            <span>{entry.song_notes}</span>
          </div>
        )}
        {entry.transition_notes && (
          <div>
            <strong>Next</strong>
            <span>{entry.transition_notes}</span>
          </div>
        )}
      </aside>
    ) : null;
  return (
    <div
      ref={containerRef}
      data-tone={liveMode.active ? tone : undefined}
      onKeyDown={(event) => {
        if (!liveMode.active) return;
        if (surface && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          dismiss();
          return;
        }
        if (confirmExit && event.key === 'Tab') {
          event.preventDefault();
          const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-surface="exit"] button');
          buttons[document.activeElement === buttons[0] ? 1 : 0]?.focus();
        }
        if (
          surface ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          (event.key === ' ' && (event.target as HTMLElement).closest('button, a, input, select, textarea'))
        )
          event.stopPropagation();
      }}
      data-testid="setlist-play-container"
      className={`setlist-play-container studio-play${liveMode.active ? ' live-mode' : ''}${liveMode.controlsVisible ? ' live-controls-visible' : ''}${highContrast ? ' high-contrast' : ''}`}
      style={{
        ...(liveMode.active
          ? {
              height: '100dvh',
              minHeight: 0,
              overflow: 'hidden',
            }
          : {}),
      }}
    >
      <div className="setlist-play-header" aria-hidden={liveMode.active || undefined}>
        <div className="setlist-play-header-left">
          <button className="btn-exit" onClick={exit}>
            &#8592; {t('setlist.exit').toUpperCase()}
          </button>
        </div>

        <div className="setlist-play-center">
          <button
            className={`nav-circle-btn${index === 0 ? ' disabled' : ''}`}
            onClick={index > 0 ? prev : undefined}
            title="Previous Song"
            aria-label="Previous song"
            disabled={index === 0}
          >
            &lt;
          </button>

          <span className="setlist-play-indicator">
            {entry.title} ({index + 1}/{total})
          </span>

          <button
            className={`nav-circle-btn${index === total - 1 ? ' disabled' : ''}`}
            onClick={index < total - 1 ? next : undefined}
            title="Next Song"
            aria-label="Next song"
            disabled={index === total - 1}
          >
            &gt;
          </button>
        </div>

        <div className="setlist-play-header-right">
          {!liveMode.active && (
            <SessionControl
              mode={session.mode}
              onModeChange={session.setMode}
              canLead={session.canLead}
              canFollow={session.canFollow}
              leaderPresent={session.leaderPresent}
              host={session.remote?.host}
              error={session.error}
            />
          )}
          {!liveMode.active && (
            <button
              className="live-mode-button"
              type="button"
              onClick={() => void liveMode.start()}
              aria-label="Start Live Mode"
            >
              LIVE
            </button>
          )}
          {entry.bpm && <span className="badge badge-bpm">{entry.bpm} bpm</span>}
          {!hideYt && entry.youtube_url && (
            <a href={entry.youtube_url} target="_blank" rel="noopener" className="yt-link" title="Watch on YouTube">
              &#9654; YT
            </a>
          )}
        </div>
      </div>

      {(offline || setlist.isStale) && (
        <div className="setlist-stale-banner" role="status">
          <span>{offline ? 'Offline' : 'Stale data'} — showing the last loaded version.</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={retry} disabled={offline}>
            Retry
          </button>
        </div>
      )}

      {!liveMode.active && <SongQueue entries={setlist.entries} currentIndex={index} onSelect={selectSong} />}
      {liveMode.active && (
        <header className="stage-head">
          {keyDisplay && (
            <strong className="stage-key" aria-label={`Key ${keyDisplay}`}>
              {keyDisplay}
            </strong>
          )}
          <div className="stage-cue" aria-live="polite">
            <strong title={entry.title}>{entry.title}</strong>
            <div>
              <span
                role="progressbar"
                aria-label="Setlist progress"
                aria-valuemin={1}
                aria-valuemax={total}
                aria-valuenow={index + 1}
                aria-valuetext={`Song ${index + 1} of ${total}: ${entry.title}`}
              >
                {index + 1} / {total}
              </span>
              {session.mode !== 'solo' && (
                <b>
                  {session.mode === 'lead'
                    ? ' · Leading'
                    : session.leaderPresent
                      ? ` · Following ${session.remote?.host ?? ''}`
                      : ' · Waiting for leader'}
                </b>
              )}
              {entry.bpm ? ` · ${entry.bpm} bpm` : ''}
              {entry.section_name ? ` · ${entry.section_name}` : ''}
              {nextEntry && (
                <>
                  {' '}
                  · Up next: {nextEntry.title}
                  {nextSectionName ? ` · ${nextSectionName}` : ''}
                </>
              )}
            </div>
          </div>
          <button
            ref={reveal}
            type="button"
            aria-expanded={liveMode.controlsVisible}
            aria-label={liveMode.controlsVisible ? 'Hide chart controls' : 'Show chart controls'}
            onClick={() => {
              dismiss();
              if (!liveMode.controlsVisible) liveMode.showControls();
            }}
          >
            Controls
          </button>
        </header>
      )}
      {(!liveMode.active || liveMode.controlsVisible) && (
        <div
          className={liveMode.active ? 'stage-panel' : 'stage-inline'}
          data-surface={liveMode.active ? 'controls' : undefined}
          role={liveMode.active ? 'region' : undefined}
          aria-label={liveMode.active ? 'Performance controls' : undefined}
        >
          {liveMode.active && (
            <div className="stage-row">
              <strong>Chart controls</strong>
              <button type="button" onClick={dismiss}>
                Done
              </button>
            </div>
          )}
          <div className="setlist-play-controls">
            <Toolbar
              currentKey={keyDisplay}
              nashville={!!effNum}
              nashvilleDisabled={!songHasKey(content, entry.transpose)}
              onNashvilleChange={toggleEntryNum}
              twoCol={!!effTwoCol}
              onTwoColToggle={toggleEntryTwoCol}
              fontSize={effFont || 0}
              onFontChange={changeEntryFont}
              onReset={() => {
                if (entry) {
                  updateEntry({ _font: null, _twoCol: null });
                }
                setAutoFitActive(false);
              }}
              onPickKey={pickKey}
              keyShortcutLabel={keyShortcut?.label}
              onKeyShortcut={keyShortcut ? () => updateEntry({ transpose: keyShortcut.transpose }) : undefined}
              onAutoFit={doFit}
              autoFitActive={autoFitActive}
              onSaveOnline={isOwner ? () => saveOnline(false) : undefined}
              onSaveLocal={() => saveLocal(false)}
              onExportPdf={handleExportAllPdf}
              onToggleSettings={() => setSlOptionsOpen((v) => !v)}
              settingsActive={slOptionsOpen}
              isModified={isModified}
              renderKey={index}
              overrides={{
                num: entry._num != null,
                twoCol: entry._twoCol != null,
                font: entry._font != null,
              }}
            />
          </div>

          {slOptionsOpen && (!liveMode.active || liveMode.controlsVisible) && (
            <SettingsPanel
              chartTone={tone}
              onChartToneChange={(value) => {
                if (tone !== value) toggleTone();
              }}
              nashville={slNashville}
              onNashvilleChange={setSlNashville}
              hideYt={slHideYt}
              onHideYtChange={setSlHideYt}
              twoCol={twoColState.twoCol}
              onTwoColChange={twoColState.setTwoColTo}
              fontSize={fontScale.fontSize}
              onFontChange={fontScale.changeFontSize}
              onFontReset={resetFont}
              lineSpacing={lineSpacing}
              onLineSpacingChange={changeLineSpacing}
              highContrast={highContrast}
              onHighContrastChange={changeHighContrast}
              holdToAdvance={holdToAdvance}
              onHoldToAdvanceChange={changeHoldToAdvance}
            />
          )}

          {liveMode.active && (
            <>
              <div className="stage-row">
                <button
                  type="button"
                  disabled={!liveMode.fullscreenSupported && !liveMode.fullscreenActive}
                  onClick={() => void liveMode.toggleFullscreen()}
                >
                  {liveMode.fullscreenActive
                    ? 'Exit fullscreen'
                    : liveMode.fullscreenSupported
                      ? 'Enter fullscreen'
                      : 'Fullscreen unavailable'}
                </button>
                <span role="status">
                  {liveMode.wakeLockActive
                    ? 'Screen awake'
                    : liveMode.wakeLockSupported
                      ? 'Wake lock inactive'
                      : 'Wake lock unavailable'}
                </span>
              </div>
              <SessionControl
                mode={session.mode}
                onModeChange={session.setMode}
                canLead={session.canLead}
                canFollow={session.canFollow}
                leaderPresent={session.leaderPresent}
                host={session.remote?.host}
                error={session.error}
              />
              {notes}
              <SongQueue
                entries={setlist.entries}
                currentIndex={index}
                onSelect={(i) => {
                  selectSong(i);
                  dismiss();
                }}
              />
            </>
          )}
        </div>
      )}
      {confirmExit && (
        <div className="stage-shield" onClick={dismiss}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Exit Live Mode?"
            data-surface="exit"
            onClick={(e) => e.stopPropagation()}
          >
            <strong>Exit Live Mode?</strong>
            <button type="button" onClick={dismiss}>
              Stay in Live Mode
            </button>
            <button
              type="button"
              onClick={() => {
                dismiss();
                void liveMode.stop();
              }}
            >
              Leave performance
            </button>
          </div>
        </div>
      )}
      {notes}

      {liveMode.active && !editing && !entry.is_missing && !entry.is_private_placeholder && (
        <LiveSectionTracker
          viewportRef={chartScrollRef}
          chartKey={`${index}:${renderedHtml}:${effTwoCol}:${effFont}:${lineSpacing}`}
          onNavigate={pauseAutoScroll}
        />
      )}

      {editing ? (
        <div className="setlist-editor">
          <textarea
            className="setlist-edit-textarea"
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            autoFocus
          />
          <div className="setlist-editor-actions">
            <button className="btn btn-sm" onClick={saveEditorToSetlist}>
              {t('setlist.saveToSetlist')}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={saveEditorAsVersion}>
              {t('setlist.saveAsVersion')}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>
              {t('songEdit.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <>
          {entry?.is_private_placeholder ? (
            <div className="empty" style={{ marginTop: 40 }}>
              <div className="empty-icon">&#128274;</div>
              <div className="empty-text">This song is private</div>
              <div style={{ color: 'var(--muted)', fontSize: 13, marginTop: 4 }}>
                The song owner has marked it as private.
              </div>
            </div>
          ) : entry.is_missing ? (
            <div className="empty setlist-missing-song" role="alert" style={{ marginTop: 40 }}>
              <div className="empty-icon">⚠</div>
              <div className="empty-text">{entry.title} is unavailable</div>
              <div style={{ color: 'var(--muted)', fontSize: 13, marginTop: 4 }}>
                {entry.load_error || 'This song was deleted or cannot be loaded.'}
              </div>
              <button className="btn btn-sm" type="button" onClick={() => window.location.reload()}>
                Retry loading
              </button>
              {setlist?.isLocal || setlist?.user_id === user?.id ? (
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 8 }}>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => void removeCurrentMissing()}>
                    Remove this song
                  </button>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => void removeAllMissing()}>
                    Remove all unavailable
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <div
              ref={chartScrollRef}
              tabIndex={liveMode.active ? 0 : undefined}
              role={liveMode.active ? 'region' : undefined}
              aria-label={liveMode.active ? 'Performance chart' : undefined}
              onPointerDown={() => {
                if (surface) dismiss();
              }}
              className={`live-mode-chart-viewport${liveMode.active ? ' active' : ''}`}
              data-testid="live-mode-chart-viewport"
            >
              <ChordSheet
                tone={liveMode.active ? tone : undefined}
                html={renderedHtml}
                twoCol={!!effTwoCol}
                fontSize={effFont || 0}
                lineSpacing={lineSpacing}
                autoFit={autoFitActive}
              />
            </div>
          )}
        </>
      )}

      {liveMode.active && (
        <nav className="live-mode-navigation" aria-label="Live song navigation">
          {autoScrollControlsVisible && (
            <div
              data-surface="speed"
              className="live-mode-scroll-dock"
              role="toolbar"
              aria-label="Auto-scroll controls"
            >
              <div className="live-mode-scroll-popover">
                <div className="live-mode-scroll-popover-head">
                  <strong>Auto-scroll</strong>
                  <span>Speed {autoScroll.speed}</span>
                  <button
                    type="button"
                    className="live-mode-scroll-close"
                    aria-label="Close auto-scroll controls"
                    onClick={() => setAutoScrollControlsVisible(false)}
                  >
                    ×
                  </button>
                </div>
                <div className="live-mode-scroll-popover-controls">
                  <button
                    type="button"
                    className="live-mode-speed-step"
                    onClick={() => autoScroll.setSpeed(autoScroll.speed - 1)}
                    disabled={autoScroll.speed <= 0.1}
                    aria-label="Decrease auto-scroll speed"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="live-mode-scroll-play"
                    onClick={autoScroll.toggle}
                    disabled={autoScroll.reducedMotion}
                    aria-describedby={autoScroll.reducedMotion ? 'auto-scroll-motion-help' : undefined}
                    aria-label={autoScroll.running ? 'Pause auto-scroll' : 'Start auto-scroll'}
                    aria-pressed={autoScroll.running}
                  >
                    <span aria-hidden="true">{autoScroll.running ? 'Ⅱ' : '▶'}</span>
                  </button>
                  <input
                    id="live-mode-speed-slider"
                    className="live-mode-speed-slider"
                    type="range"
                    min="0.1"
                    max="10"
                    step="0.1"
                    value={autoScroll.speed}
                    onChange={(event) => autoScroll.setSpeed(Number(event.target.value))}
                    aria-label="Auto-scroll speed"
                  />
                  <button
                    type="button"
                    className="live-mode-speed-step"
                    onClick={() => autoScroll.setSpeed(autoScroll.speed + 1)}
                    disabled={autoScroll.speed >= 10}
                    aria-label="Increase auto-scroll speed"
                  >
                    +
                  </button>
                </div>
                {autoScroll.reducedMotion && (
                  <p id="auto-scroll-motion-help" role="status">
                    Auto-scroll is paused because Reduce Motion is enabled in your device settings.
                  </p>
                )}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              autoScroll.pause();
              prev();
            }}
            disabled={index === 0}
            aria-label="Previous song"
          >
            <span aria-hidden="true">‹</span>
            <small>Prev</small>
          </button>
          <button
            type="button"
            className={`live-mode-nav-scroll${autoScroll.running ? ' active' : ''}`}
            ref={speed}
            onClick={() => {
              dismiss();
              if (!autoScrollControlsVisible) setAutoScrollControlsVisible(true);
            }}
            aria-expanded={autoScrollControlsVisible}
            aria-label={autoScrollControlsVisible ? 'Hide auto-scroll controls' : 'Show auto-scroll controls'}
          >
            <span aria-hidden="true">{autoScroll.running ? 'Ⅱ' : '↕'}</span>
            <small>{autoScroll.running ? 'Speed' : 'Scroll'}</small>
          </button>
          <button
            type="button"
            onPointerDown={startLiveNextHold}
            onPointerUp={cancelLiveNextHold}
            onPointerCancel={cancelLiveNextHold}
            onPointerLeave={cancelLiveNextHold}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') suppressLiveNextClickRef.current = false;
            }}
            onClick={handleLiveNextClick}
            disabled={index === total - 1}
            aria-label={liveNextHolding ? 'Hold to advance to next song' : 'Next song'}
          >
            <span aria-hidden="true">›</span>
            <small>
              {holdToAdvance && !liveNextHolding && <span className="stage-hold">Hold </span>}
              {liveNextHolding ? 'Hold…' : 'Next'}
            </small>
          </button>
          <button
            type="button"
            className="live-mode-exit"
            ref={leave}
            onClick={() => {
              dismiss();
              setConfirmExit(true);
            }}
            aria-label="Exit Live Mode"
          >
            <span aria-hidden="true">×</span>
            <small>Exit Live</small>
          </button>
        </nav>
      )}
    </div>
  );
}
