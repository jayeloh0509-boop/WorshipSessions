import { useEffect, useMemo, useRef, useState } from 'react';
import { ChordSheet } from '../components/ChordSheet';
import { Loading } from '../components/Loading';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { clampFontSize, getSongKey, renderChordPro, songHasKey } from '../lib/chords';
import { normalizeTransposeOffset } from '../lib/keys';
import type { Setlist, SetlistEntry } from '../types';
import '../styles/shared-setlist.css';

const chartContent = (entry: SetlistEntry) => (entry.content_override || entry.content || '').trim();
const unavailable = (entry: SetlistEntry) => entry.is_missing || entry.is_private_placeholder || !chartContent(entry);
const displayKey = (entry: SetlistEntry) =>
  unavailable(entry) ? '' : entry.performance_key || getSongKey(chartContent(entry), entry.transpose);

export function SharedSetlistView({ setlistId, onBack, onOpenPlayer }: {
  setlistId: string;
  onBack: () => void;
  onOpenPlayer?: (index: number) => void;
}) {
  const api = useApi();
  const toast = useToast();
  const [result, setResult] = useState<{ setlist: Setlist | null; error: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [index, setIndex] = useState(0);
  const [lyricsOnly, setLyricsOnly] = useState(false);
  const [fontSize, setFontSize] = useState(0);
  const [transpositions, setTranspositions] = useState<Record<number, number>>({});
  const [notation, setNotation] = useState<boolean | null>(null);
  const reader = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    api<Setlist>('GET', `/api/setlists/public/${setlistId}`)
      .then((setlist) => { if (active) setResult({ setlist, error: false }); })
      .catch(() => { if (active) setResult({ setlist: null, error: true }); });
    return () => { active = false; };
  }, [api, attempt, setlistId]);

  const setlist = result?.setlist;
  const entries = setlist?.entries;
  const keys = useMemo(() => entries?.map(displayKey) ?? [], [entries]);
  const selected = entries?.[index];
  const content = selected && !unavailable(selected) ? chartContent(selected) : '';
  const shift = transpositions[index] ?? 0;
  const transpose = (selected?.transpose ?? 0) + shift;
  const hasKey = content !== '' && songHasKey(content, transpose);
  const numbers = hasKey && (notation ?? !!selected?.nashville);
  const key = selected && content ? shift ? getSongKey(content, transpose) : keys[index] : '';
  const html = useMemo(() => content ? renderChordPro(content, transpose, numbers) : '', [content, transpose, numbers]);

  const select = (next: number) => {
    if (!entries?.[next] || next === index) return;
    setIndex(next);
    reader.current?.focus({ preventScroll: true });
    reader.current?.scrollIntoView?.({ block: 'start' });
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}#setlist/${setlistId}/shared`);
      toast('Shared setlist link copied', 'success');
    } catch {
      toast('Could not copy the link', 'error');
    }
  };

  return (
    <div className="studio-page shared-setlist">
      <button className="btn btn-ghost btn-sm" onClick={onBack}>← Shared setlists</button>
      {!result ? <Loading /> : !setlist || result.error ? (
        <section role="alert" className="shared-setlist-empty">
          <h1>Setlist unavailable</h1>
          <p>This setlist may no longer be shared, or it couldn’t be loaded.</p>
          <button className="btn btn-ghost" onClick={() => { setResult(null); setAttempt(attempt + 1); }}>Try again</button>
        </section>
      ) : (
        <>
          <header className="shared-setlist-header">
            <div>
              <p className="studio-eyebrow">Shared setlist</p>
              <h1>{setlist.name}</h1>
              {setlist.event_date && <time dateTime={setlist.event_date}>{new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(setlist.event_date))}</time>}
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => void copyLink()}>Copy link</button>
          </header>
          {!entries?.length || !selected ? <p className="shared-setlist-empty">No songs in this setlist yet.</p> : (
            <>
              <ol className="shared-setlist-order" aria-label="Song order">
                {entries.map((entry, i) => (
                  <li key={entry.entry_id}>
                    <button type="button" className="shared-setlist-song" aria-current={index === i ? 'true' : undefined} onClick={() => select(i)}>
                      <span className="shared-setlist-number" aria-hidden="true">{i + 1}</span>
                      <span>{entry.title}</span>
                      {keys[i] && <span className="shared-setlist-key">{keys[i]}</span>}
                    </button>
                  </li>
                ))}
              </ol>
              <section aria-labelledby="shared-song-title" className="shared-setlist-reader">
                <div className="shared-setlist-reader-head">
                  <div>
                    <p className="studio-eyebrow">Song {index + 1} of {entries.length}</p>
                    <h2 id="shared-song-title" ref={reader} tabIndex={-1}>{selected.title}</h2>
                    {selected.artist && !unavailable(selected) && <p>{selected.artist}</p>}
                  </div>
                  {!unavailable(selected) && <div role="group" aria-label="Chart display" className="shared-setlist-mode">
                    <button className="btn btn-ghost btn-sm" aria-pressed={!lyricsOnly} onClick={() => setLyricsOnly(false)}>Chords</button>
                    <button className="btn btn-ghost btn-sm" aria-pressed={lyricsOnly} onClick={() => setLyricsOnly(true)}>Lyrics</button>
                  </div>}
                </div>
                {unavailable(selected) ? <p className="shared-setlist-empty">This chart is unavailable in the shared view.</p> : (
                  <>
                    <div className="shared-setlist-actions">
                      <details className="shared-setlist-controls">
                        <summary className="btn btn-ghost btn-sm">Chart controls{!lyricsOnly && key ? ` · ${key}` : ''}</summary>
                        <div className="shared-setlist-tools">
                          <div role="group" aria-label="Text size">
                            <span>Text size</span>
                            <button type="button" className="btn btn-ghost btn-sm" aria-label="Decrease text size" disabled={fontSize === clampFontSize(fontSize - 1)} onClick={() => setFontSize(clampFontSize(fontSize - 1))}>A−</button>
                            <button type="button" className="btn btn-ghost btn-sm" aria-label="Increase text size" disabled={fontSize === clampFontSize(fontSize + 1)} onClick={() => setFontSize(clampFontSize(fontSize + 1))}>A+</button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFontSize(0)}>Reset size</button>
                          </div>
                          {!lyricsOnly && <div role="group" aria-label="Transpose chart">
                            <span aria-live="polite">{key ? `Key ${key}` : 'Transpose'}</span>
                            <button type="button" className="btn btn-ghost btn-sm" aria-label="Transpose down a semitone" onClick={() => setTranspositions({ ...transpositions, [index]: normalizeTransposeOffset(shift - 1) })}>−½</button>
                            <button type="button" className="btn btn-ghost btn-sm" aria-label="Transpose up a semitone" onClick={() => setTranspositions({ ...transpositions, [index]: normalizeTransposeOffset(shift + 1) })}>+½</button>
                            <button type="button" className="btn btn-ghost btn-sm" disabled={!shift} onClick={() => setTranspositions({ ...transpositions, [index]: 0 })}>Reset key</button>
                          </div>}
                          {!lyricsOnly && hasKey && <button type="button" className="btn btn-ghost btn-sm" aria-pressed={numbers} onClick={() => setNotation(!numbers)}>Nashville numbers</button>}
                        </div>
                      </details>
                      {onOpenPlayer && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenPlayer(index)}>Open full player</button>}
                    </div>
                    <div className={`chart-reading-surface shared-setlist-chart${lyricsOnly ? ' shared-setlist-lyrics-only' : ''}`}>
                      <ChordSheet html={html} fontSize={fontSize} lyricsOnly={lyricsOnly} outputId="shared-setlist-chart" />
                    </div>
                  </>
                )}
                <nav aria-label="Setlist playback order" className="shared-setlist-step">
                  <button className="btn btn-ghost" disabled={index === 0} onClick={() => select(index - 1)}>← Previous</button>
                  <button className="btn btn-ghost" disabled={index + 1 === entries.length} onClick={() => select(index + 1)}>Next →</button>
                </nav>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
