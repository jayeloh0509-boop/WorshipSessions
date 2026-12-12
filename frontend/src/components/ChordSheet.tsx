import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { layoutDenseChordWords } from '../lib/chordWordLayout';
import { fontScaleValue } from '../lib/chords';

interface ChordSheetProps {
  html: string;
  twoCol?: boolean;
  fontSize?: number;
  lineSpacing?: number;
  autoFit?: boolean; // Kept for class naming if needed
  tone?: 'default' | 'paper' | 'dark';
  outputId?: string;
  lyricsOnly?: boolean;
}

export function ChordSheet({
  html,
  twoCol,
  fontSize,
  lineSpacing = 1.45,
  autoFit,
  tone = 'dark',
  outputId = 'chord-output',
  lyricsOnly = false,
}: ChordSheetProps) {
  // Manual/Legacy Scaling Logic
  const manualScale = fontScaleValue(fontSize || 0);
  const output = useRef<HTMLDivElement>(null);
  const markup = useMemo(() => ({ __html: html }), [html]);
  useLayoutEffect(() => {
    const root = output.current;
    if (!root || lyricsOnly) return;
    const layout = () => layoutDenseChordWords(root);
    layout();
    let width = root.getBoundingClientRect().width;
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            const next = root.getBoundingClientRect().width;
            if (next === width) return;
            width = next;
            layout();
          });
    observer?.observe(root);
    window.addEventListener('resize', layout);
    document.fonts?.addEventListener('loadingdone', layout);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', layout);
      document.fonts?.removeEventListener('loadingdone', layout);
    };
  }, [html, manualScale, lineSpacing, tone, twoCol, autoFit, lyricsOnly]);

  const style = {
    ...(manualScale ? { '--font-scale': String(manualScale) } : {}),
    '--line-spacing': String(lineSpacing),
  } as React.CSSProperties;

  // Premium: chords briefly settle in when the rendered sheet changes (transpose, notation)
  const [settle, setSettle] = useState(false);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSettle(true);
    const t = setTimeout(() => setSettle(false), 360);
    return () => clearTimeout(t);
  }, [html]);

  const cls = `chord-sheet-wrap${twoCol ? ' two-col' : ''}${autoFit ? ' fitted-mode' : ''}${settle ? ' chord-settle' : ''}${tone === 'paper' ? ' chord-sheet-paper' : tone === 'dark' ? ' chord-sheet-dark' : ''}`;

  return (
    <div className={cls} style={style}>
      <div key={lyricsOnly ? 'lyrics' : 'chords'} ref={output} id={outputId} className="chord-output" dangerouslySetInnerHTML={markup} />
    </div>
  );
}
