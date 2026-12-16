import { useState, useMemo, useEffect, useRef } from 'react';
import { renderChordPro, songHasKey, getSongKey } from '../lib/chords';
import { ChordSheet } from './ChordSheet';
import { KeyPicker } from './KeyPicker';
import { normalizeKey, getTransposeDelta } from '../lib/keys';

interface EditorPreviewProps {
  content: string;
  debounceMs?: number;
  forceRender?: number;
  outputId?: string;
  studio?: boolean;
}

export function EditorPreview({ content, debounceMs = 300, forceRender, outputId, studio = false }: EditorPreviewProps) {
  const [debouncedContent, setDebouncedContent] = useState(content);
  const [transpose, setTranspose] = useState(0);
  const [nashville, setNashville] = useState(false);
  const [keyPickerVisible, setKeyPickerVisible] = useState(false);
  const [tone, setTone] = useState<'paper' | 'dark'>(() => {
    try { return localStorage.getItem('ws_studio_chart_tone') === 'paper' ? 'paper' : 'dark'; }
    catch { return 'dark'; }
  });
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const contentRef = useRef(content);
  useEffect(() => {
    contentRef.current = content;
  }, [content]);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDebouncedContent(content), debounceMs);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [content, debounceMs]);

  // Force immediate render on mobile tab switch
  useEffect(() => {
    if (forceRender !== undefined) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setDebouncedContent(contentRef.current);
    }
  }, [forceRender]);

  const nashvilleDisabled = !songHasKey(debouncedContent, transpose);
  const showNumbers = nashville && !nashvilleDisabled;
  const html = useMemo(
    () => renderChordPro(debouncedContent, transpose, showNumbers),
    [debouncedContent, transpose, showNumbers],
  );

  // Derive current key from {key:} directive
  const currentKey = useMemo(() => {
    const m = debouncedContent.match(/\{key:\s*([^}]+)\}/i);
    return m ? normalizeKey(m[1].trim()) : '';
  }, [debouncedContent]);

  useEffect(() => {
    if (studio && nashvilleDisabled) setNashville(false);
  }, [studio, nashvilleDisabled]);
  const previewKey = useMemo(() => currentKey && transpose ? getSongKey(debouncedContent, transpose) || currentKey : currentKey, [currentKey, debouncedContent, transpose]);

  // KeyPicker.onPickKey receives a key string — compute semitone delta from current key
  const handlePickKey = (pickedKey: string) => {
    if (!currentKey) return;
    setTranspose(getTransposeDelta(currentKey, pickedKey));
    if (studio) setKeyPickerVisible(false);
  };

  if (!debouncedContent.trim()) {
    return (
      <div className="editor-preview">
        <div className="editor-preview-empty">Start typing to see a live preview</div>
      </div>
    );
  }

  return (
    <div className="editor-preview">
      <div className={studio ? "editor-preview-toolbar studio-preview-toolbar" : "editor-preview-toolbar"}>
        {currentKey && (
          <button className="btn btn-ghost btn-sm" aria-expanded={keyPickerVisible} onClick={() => setKeyPickerVisible(!keyPickerVisible)}>
            {studio ? `Preview key: ${previewKey}` : `Key: ${currentKey}`}
          </button>
        )}
        <button
          className={`btn btn-ghost btn-sm${showNumbers ? ' active' : ''}`}
          onClick={() => setNashville(!nashville)}
          disabled={nashvilleDisabled}
          title="Nashville numbers"
          aria-label="Nashville numbers"
          aria-pressed={showNumbers}
        >
          {studio ? '# Numbers' : '#'}
        </button>
        {(studio || transpose !== 0) && (
          <button className="btn btn-ghost btn-sm" disabled={transpose === 0} onClick={() => setTranspose(0)} title="Reset transpose">
            {studio ? 'Reset' : '↶'}
          </button>
        )}
        {studio && <label className="studio-chart-tone">Chart tone <select value={tone} onChange={(e) => {
          const next = e.currentTarget.value === 'paper' ? 'paper' : 'dark';
          setTone(next);
          try { localStorage.setItem('ws_studio_chart_tone', next); } catch { /* still works in this session */ }
        }}><option value="dark">Dark</option><option value="paper">Paper</option></select></label>}
      </div>
      {currentKey && <KeyPicker currentKey={studio ? previewKey : currentKey} onPickKey={handlePickKey} visible={keyPickerVisible} />}
      {studio ? <div className="chart-reading-surface" role="region" aria-label="Chart preview scroll area" tabIndex={0}><ChordSheet html={html} outputId={outputId} tone={tone} /></div> : <ChordSheet html={html} outputId={outputId} />}
    </div>
  );
}
