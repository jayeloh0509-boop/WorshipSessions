import { useRef, useEffect, useImperativeHandle } from 'react';
import type { Ref } from 'react';
import { Compartment, EditorState, Transaction } from '@codemirror/state';
import { EditorView, highlightActiveLine, keymap, lineNumbers, placeholder as cmPlaceholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { bracketMatching } from '@codemirror/language';
import { chordProLanguage, chordProHighlightStyle } from '../lib/chordpro-lang';

interface CodeMirrorEditorProps {
  value: string;
  onChange: (value: string) => void;
  darkMode: boolean;
  placeholder?: string;
  ref?: Ref<{ undo: () => void; redo: () => void }>;
  onHistoryChange?: (undoable: boolean, redoable: boolean) => void;
}

const appearance = new Compartment();
const externalEdit = Transaction.userEvent.of('input.studio');

const cvTheme = EditorView.theme({
  '&': {
    fontSize: '15px',
    fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', monospace",
  },
  '.cm-content': { padding: '12px 0', minHeight: '300px' },
  '.cm-focused': { outline: 'none' },
  '.cm-scroller': { overflow: 'auto' },

  '&.cm-focused .cm-cursor': { borderLeftColor: 'var(--accent)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
    background: 'var(--accent-bg) !important',
  },
  '.cm-activeLine': { backgroundColor: 'var(--ghost-bg)' },
});

const darkTheme = EditorView.theme(
  {
    '&': { backgroundColor: 'var(--surface)', color: 'var(--text)' },
  },
  { dark: true },
);

const lightTheme = EditorView.theme(
  {
    '&': { backgroundColor: 'var(--surface)', color: 'var(--text)' },
  },
  { dark: false },
);

export function CodeMirrorEditor({ value, onChange, darkMode, placeholder, ref, onHistoryChange }: CodeMirrorEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const placeholderRef = useRef(placeholder);
  const historyRef = useRef(onHistoryChange);
  const initialDark = useRef(darkMode);
  useEffect(() => { historyRef.current = onHistoryChange; }, [onHistoryChange]);

  useImperativeHandle(ref, () => ({
    undo: () => { if (viewRef.current) undo(viewRef.current); },
    redo: () => { if (viewRef.current) redo(viewRef.current); },
  }), []);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  useEffect(() => {
    placeholderRef.current = placeholder;
  }, [placeholder]);

  useEffect(() => {
    if (!containerRef.current) return;

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged && !update.transactions.some((tr) => tr.annotation(Transaction.userEvent) === 'input.studio')) {
        onChangeRef.current(update.state.doc.toString());
      }
      if (update.docChanged) historyRef.current?.(undoDepth(update.state) > 0, redoDepth(update.state) > 0);
    });

    const extensions = [
      cvTheme,
      appearance.of(initialDark.current ? darkTheme : lightTheme),
      chordProLanguage,
      chordProHighlightStyle,
      bracketMatching(),
      history(),
      lineNumbers(),
      highlightActiveLine(),
      EditorView.contentAttributes.of({ 'aria-label': 'ChordPro source', tabindex: '0', spellcheck: 'false', autocapitalize: 'off' }),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      updateListener,
      EditorView.lineWrapping,
    ];
    if (placeholderRef.current) extensions.push(cmPlaceholder(placeholderRef.current));

    const state = EditorState.create({ doc: valueRef.current, extensions });
    const view = new EditorView({ state, parent: containerRef.current });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);
  useEffect(() => {
    viewRef.current?.dispatch({ effects: appearance.reconfigure(darkMode ? darkTheme : lightTheme) });
  }, [darkMode]);

  // Sync external value changes (OCR import, initial load) into CodeMirror
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    const nextDoc = value.replace(/\r\n?/g, '\n');
    // Skip if value matches what's already in the editor (avoids cursor jump on typing)
    if (nextDoc === currentDoc) return;
    let from = 0;
    while (from < currentDoc.length && from < nextDoc.length && currentDoc[from] === nextDoc[from]) from++;
    let to = currentDoc.length;
    let end = nextDoc.length;
    while (to > from && end > from && currentDoc[to - 1] === nextDoc[end - 1]) { to--; end--; }
    view.dispatch({ changes: { from, to, insert: nextDoc.slice(from, end) }, annotations: externalEdit });
  }, [value]);

  return <div ref={containerRef} className="cm-editor-container" />;
}
