import { useState, useEffect, useMemo, useRef, useId } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../context/ThemeContext';
import { useSongEditor } from '../hooks/useSongEditor';
import { TagPicker } from '../components/TagPicker';
import { LanguagePicker } from '../components/LanguagePicker';
import { OcrModal } from '../components/OcrModal';
import { SongSearchModal } from '../components/SongSearchModal';
import { CodeMirrorEditor } from '../components/CodeMirrorEditor';
import { EditorPreview } from '../components/EditorPreview';
import { detectFormat, prepareForPersist, extractDirective, updateDirective } from '../lib/chords';
import { reviewChart } from '../lib/import';
import { proposeNormalization } from '../lib/normalizer';
import type { Song } from '../types';
import { StudioSplitter } from '../components/StudioSplitter';
import '../styles/signature-chart-studio.css';

interface SongEditViewProps {
  songId?: number;
  registerLeaveGuard?: (guard: (() => boolean) | null) => void;
  navigate: (view: string, params?: Record<string, string>) => void;
}

function displayLanguage(code: string) {
  try { return code ? new Intl.DisplayNames(['en'], { type: 'language' }).of(code) : '—'; }
  catch { return code; }
}

export function SongEditView({ songId, navigate, registerLeaveGuard }: SongEditViewProps) {
  const apiCall = useApi({ keepSessionOnUnauthorized: true });
  const { user, isAdmin } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const [song, setSong] = useState<Song | null>(null);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [preferredLanguages, setPreferredLanguages] = useState<string[]>([]);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const { theme } = useTheme();
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('edit');
  const [forceRender, setForceRender] = useState(0);
  const [replacementPending, setReplacementPending] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [normalizationOpen, setNormalizationOpen] = useState(false);
  const [normalizationSnapshot, setNormalizationSnapshot] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<{ content: string; download: boolean } | null>(null);
  const backupFor = useRef<number | null>(null);
  const editor = useSongEditor();
  const { state, setInitialContent, handleContentChange, handleFieldChange, handleTagsChange, handleLanguageChange } =
    editor;
  const normalization = useMemo(() => reviewOpen ? proposeNormalization(normalizationSnapshot ?? state.content) : null, [reviewOpen, normalizationSnapshot, state.content]);
  const review = useMemo(() => reviewOpen ? reviewChart(state.content) : null, [reviewOpen, state.content]);
  const [baseline, setBaseline] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const savingRef = useRef(false);
  const leaveApproved = useRef(false);
  const commands = useRef<{ undo: () => void; redo: () => void }>(null);
  const [history, setHistory] = useState({ undo: false, redo: false });
  const [syntaxOpen, setSyntaxOpen] = useState(false);
  const syntaxId = useId();
  const root = useRef<HTMLDivElement>(null);
  const syntax = useRef<HTMLDialogElement>(null);
  const reviewPane = useRef<HTMLElement>(null);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const isDirty = state.content !== baseline || visibility !== (song?.visibility === 'private' ? 'private' : 'public');
  const chartKey = extractDirective(state.content, 'key') || '—';

  useEffect(() => {
    const allowLeave = () => leaveApproved.current || (!savingRef.current && (!isDirty || window.confirm('Discard unsaved chart changes?')));
    registerLeaveGuard?.(allowLeave);
    function beforeUnload(e: BeforeUnloadEvent) {
      if (!leaveApproved.current && (isDirty || savingRef.current)) { e.preventDefault(); e.returnValue = ''; }
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => { registerLeaveGuard?.(null); window.removeEventListener('beforeunload', beforeUnload); };
  }, [isDirty, registerLeaveGuard]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const desk = root.current;
      if (!desk) return;
      desk.style.setProperty('--studio-viewport', `${Math.round(viewport.height)}px`);
      desk.toggleAttribute('data-short-viewport', viewport.height < 560);
    };
    update();
    viewport.addEventListener('resize', update);
    return () => viewport.removeEventListener('resize', update);
  }, []);
  useEffect(() => { if (syntaxOpen && !syntax.current?.open) syntax.current?.showModal?.(); }, [syntaxOpen]);
  useEffect(() => { if (reviewOpen) reviewPane.current?.focus({ preventScroll: true }); }, [reviewOpen]);
  const mobileReview = useRef<HTMLButtonElement>(null);
  const closeReview = () => {
    setReviewOpen(false);
    const trigger = mobileReview.current?.getClientRects().length ? mobileReview.current : reviewTrigger.current;
    trigger?.focus();
  };


  useEffect(() => {
    if (songId) {
      apiCall<Song>('GET', `/api/songs/${songId}`)
        .then((s) => {
          setSong(s);
          setVisibility(s.visibility === 'private' ? 'private' : 'public');

          // Inject missing directives from DB columns into content for old songs
          let c = s.content;
          if (s.title && !extractDirective(c, 'title')) c = updateDirective(c, 'title', s.title);
          if (s.artist && !extractDirective(c, 'artist')) c = updateDirective(c, 'artist', s.artist);
          if (s.bpm && !extractDirective(c, 'tempo')) c = updateDirective(c, 'tempo', String(s.bpm));
          if (s.youtube_url && !extractDirective(c, 'x_youtube')) c = updateDirective(c, 'x_youtube', s.youtube_url);
          if (s.tags && !extractDirective(c, 'x_tags')) c = updateDirective(c, 'x_tags', s.tags);
          if (s.language && !extractDirective(c, 'x_language')) c = updateDirective(c, 'x_language', s.language);

          setBaseline(c.replace(/\r\n?/g, "\n"));
          setInitialContent(c);
        })
        .catch((e) => {
          toast(e.message, 'error');
          navigate('my-songs');
        });
    }
  }, [songId, apiCall, navigate, toast, setInitialContent]);

  useEffect(() => {
    if (user) {
      apiCall<{ languages: string[] }>('GET', '/api/settings/languages')
        .then((d) => setPreferredLanguages(d.languages))
        .catch(() => {});
    }
  }, [apiCall, user]);

  const applyImport = (content: string, download: boolean) => {
    if (download && !songId) setVisibility('private');
    setReplacementPending(download && !!songId);
    setInitialContent(content);
    setImportPreview(null);
  };
  const stageImport = (content: string, download = false) => {
    setNormalizationOpen(false);
    setNormalizationSnapshot(null);
    if (state.content.trim()) {
      setImportPreview({ content, download });
      setReviewOpen(true);
    } else {
      applyImport(content, download);
    }
  };
  const keepOriginal = () => {
    // Never roll back typing that happened after Apply.
    if (normalizationSnapshot !== null && state.content === normalization?.proposed) {
      handleContentChange(normalizationSnapshot);
    }
    setNormalizationOpen(false);
    setNormalizationSnapshot(null);
    setImportPreview(null);
    closeReview();
  };

  const save = async () => {
    if (savingRef.current || !isOwner || (songId && !song)) return;
    setSaveError(false);
    const { content } = state;
    if (!extractDirective(content, 'title')?.trim()) {
      toast(t('songEdit.titleRequired'), 'error');
      return;
    }
    if (!content.trim()) {
      toast(t('songEdit.contentRequired'), 'error');
      return;
    }
    if (content.length > 100000) {
      toast(t('songEdit.contentTooLarge'), 'error');
      return;
    }
    const bpmVal = extractDirective(content, 'tempo');
    if (bpmVal && (isNaN(parseInt(bpmVal, 10)) || parseInt(bpmVal, 10) < 1 || parseInt(bpmVal, 10) > 300)) {
      toast('BPM must be between 1 and 300', 'error');
      return;
    }
    const fmt = detectFormat(content);
    if (!fmt) {
      toast('No chords detected. Add chords in [brackets] before the syllable, e.g. [G]Amazing [C]grace', 'error');
      return;
    }
    if (!extractDirective(content, 'x_language')) {
      toast('Please select a language', 'error');
      return;
    }

    const finalContent = prepareForPersist(content);

    savingRef.current = true;
    setSaving(true);
    try {
      if (song) {
        if (replacementPending && backupFor.current !== song.id && song.content !== finalContent) {
          await apiCall('POST', `/api/songs/${song.id}/version`, { content: song.content });
          // Retry only the PUT after the server has acknowledged the version.
          backupFor.current = song.id;
        }
        await apiCall('PUT', `/api/songs/${song.id}`, {
          content: finalContent,
          format_detected: fmt,
          visibility,
        });
        leaveApproved.current = true;
        toast(t('songEdit.saved'), 'success');
        navigate('song-view', { id: String(song.id) });
      } else {
        const result = await apiCall<{ id: number }>('POST', '/api/songs', {
          content: finalContent,
          format_detected: fmt,
          visibility,
        });
        leaveApproved.current = true;
        toast(t('songEdit.created'), 'success');
        navigate('song-view', { id: String(result.id) });
      }
    } catch (e) {
      setSaveError(true);
      toast((e as Error).message, 'error');
    } finally { savingRef.current = false; setSaving(false); }
  };

  const deleteSong = async () => {
    if (!song || !confirm(t('songEdit.confirmDelete'))) return;
    try {
      await apiCall('DELETE', `/api/songs/${song.id}`);
      leaveApproved.current = true;
      toast(t('songEdit.deleted'));
      navigate('my-songs');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const cancel = () => {
    if (!registerLeaveGuard && isDirty && !window.confirm('Discard unsaved chart changes?')) return;
    if (song) navigate('song-view', { id: String(song.id) });
    else navigate('my-songs');
  };

  const isOwner = !song || (user && song && user.id === song.user_id);

  const saveAsVersion = async () => {
    if (savingRef.current) return;
    setSaveError(false);
    const { content } = state;
    const targetId = songId || song?.id;
    if (!targetId) return;
    if (!extractDirective(content, 'title')?.trim()) {
      toast(t('songEdit.titleRequired'), 'error');
      return;
    }
    if (!content.trim()) {
      toast(t('songEdit.contentRequired'), 'error');
      return;
    }
    const fmt = detectFormat(content);
    if (!fmt) {
      toast('No chords detected. Add chords in [brackets] before the syllable, e.g. [G]Amazing [C]grace', 'error');
      return;
    }
    if (!extractDirective(content, 'x_language')) {
      toast('Please select a language', 'error');
      return;
    }

    const finalContent = prepareForPersist(content);

    savingRef.current = true;
    setSaving(true);
    try {
      const result = await apiCall<{ id: number }>('POST', `/api/songs/${targetId}/version`, {
        content: finalContent,
      });
      leaveApproved.current = true;
      toast('Version created successfully', 'success');
      navigate('song-view', { id: String(result.id) });
    } catch (e) {
      setSaveError(true);
      toast((e as Error).message, 'error');
    } finally { savingRef.current = false; setSaving(false); }
  };

  return (
    <div ref={root} className="studio-page studio-editor sig-chart-studio" data-mode={editorTab} onKeyDown={(e) => {
      if (!syntaxOpen && !ocrOpen && !searchOpen && !e.nativeEvent.isComposing && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault(); if (!saving) void (isOwner ? save() : saveAsVersion());
      }
    }}>
      <header className="studio-author-head">
        <button type="button" className="btn btn-ghost btn-sm studio-author-back" onClick={cancel}>← {songId ? t('songEdit.cancel') : 'My Songs'}</button>
        <div className="studio-author-identity">
          <p className="studio-eyebrow">Chart studio</p>
          <h1 className="song-view-title">
            {state.title || (songId ? (isOwner ? t('songEdit.editSong') : 'Create Version') : t('songEdit.newSong'))}
          </h1>
          <p>{state.artist || 'Untitled artist'} <span aria-hidden="true">·</span> {visibility === 'private' ? 'Private' : 'Public'}</p>
        </div>
        <div className="studio-author-save">
          <span role="status" data-dirty={isDirty}>{saving ? 'Saving…' : saveError ? 'Save failed · draft kept' : isDirty ? 'Unsaved changes' : song ? 'Saved' : 'New draft'}</span>
          <button type="button" className="btn studio-save-button" disabled={saving || (!!songId && !song)} onClick={() => void (isOwner ? save() : saveAsVersion())}>
            {isOwner ? t('songEdit.save') : isAdmin ? 'Save as My Version' : 'Save as Private Version'}
          </button>
          {songId && song && isOwner && <details className="studio-author-menu">
            <summary aria-label="More chart actions">•••</summary>
            <div className="studio-author-menu-items">
              <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => void saveAsVersion()}>{isAdmin ? 'Save as New Version' : 'Save as Private Version'}</button>
              {isOwner && (isAdmin || song.visibility === 'private') && <button type="button" className="btn btn-danger" disabled={saving} onClick={() => void deleteSong()}>{t('songEdit.deleteSong')}</button>}
            </div>
          </details>}
        </div>
      </header>
      <section className="studio-editor-details" aria-label="Song details">
      <details className="studio-author-details">
        <summary className="studio-author-meta">
          <strong>Song details</strong><span>Chart key <b>{chartKey}</b></span><span>Recording key <b>{state.originalKey || '—'}</b></span><span>Tempo <b>{state.bpm ? `${state.bpm} BPM` : '—'}</b></span><span>Language <b>{displayLanguage(state.language)}</b></span>
        </summary>
      <div className="studio-author-fields" inert={saving || (!!songId && !song)}>
      <div className="edit-cols">
        <div className="field">
          <label htmlFor="studio-field-title">{t('songEdit.titleLabel')}</label>
          <input
            type="text"
            id="studio-field-title"
            value={state.title}
            onChange={(e) => handleFieldChange('title', e.target.value, editor.setTitle)}
            placeholder={t('songEdit.titlePlaceholder')}
          />
        </div>
        <div className="field">
          <label htmlFor="studio-field-artist">{t('songEdit.artistLabel')}</label>
          <input
            type="text"
            id="studio-field-artist"
            value={state.artist}
            onChange={(e) => handleFieldChange('artist', e.target.value, editor.setArtist)}
            placeholder={t('songEdit.artistPlaceholder')}
          />
        </div>
        <div className="field">
          <label>Language</label>
          <LanguagePicker
            value={state.language}
            onChange={handleLanguageChange}
            preferredLanguages={preferredLanguages}
          />
        </div>
        <div className="field">
          <label htmlFor="studio-field-bpm">BPM</label>
          <input
            type="number"
            id="studio-field-bpm"
            value={state.bpm}
            onChange={(e) => handleFieldChange('tempo', e.target.value, editor.setBpm)}
            placeholder="e.g. 120"
            min="1"
            max="300"
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="song-original-key">Original key (optional)</label>
        <input
          id="song-original-key"
          type="text"
          value={state.originalKey}
          onChange={(e) => handleFieldChange('original_key', e.target.value, editor.setOriginalKey)}
          placeholder="Recording key, e.g. Bb or F#m"
        />
      </div>
      <div className="field">
        <label htmlFor="studio-field-youtube">YouTube URL</label>
        <input
          type="url"
          id="studio-field-youtube"
            value={state.youtubeUrl}
          onChange={(e) => handleFieldChange('x_youtube', e.target.value, editor.setYoutubeUrl)}
          placeholder="https://youtube.com/watch?v=..."
        />
      </div>
      <div className="field">
        <label>Tags</label>
        <TagPicker selected={state.tags} onChange={handleTagsChange} />
      </div>
      <div className="field">
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <span className="toggle">
            <input
              type="checkbox"
              disabled={!isOwner || !isAdmin}
              checked={visibility === 'public'}
              onChange={(e) => setVisibility(e.target.checked ? 'public' : 'private')}
            />
            <span className="toggle-slider" />
          </span>
          Public{' '}
          {visibility === 'private' && (
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>&#128274; Only you can see this song</span>
          )}
        </label>
      </div>
      </div></details>
      </section>
      <section className="studio-editor-chart" aria-label="Chart editor" inert={saving || (!!songId && !song)}>
        <div className="studio-mobile-modes" role="group" aria-label="Chart workspace mode">
          <button type="button" className="btn btn-ghost" aria-pressed={editorTab === 'edit'} onClick={() => setEditorTab('edit')}>Edit</button>
          <button type="button" className="btn btn-ghost" aria-pressed={editorTab === 'preview'} onClick={() => { setEditorTab('preview'); setForceRender((n) => n + 1); }}>Preview</button>
          <button type="button" ref={mobileReview} className="btn btn-ghost studio-mobile-review" aria-expanded={reviewOpen} aria-controls="studio-chart-review" onClick={() => reviewOpen ? closeReview() : setReviewOpen(true)}>Chart Review</button>
        </div>
        {reviewOpen && review && normalization && (
          <section ref={reviewPane} id="studio-chart-review" tabIndex={-1} aria-label="Chart review" className="chart-review-panel" data-testid="chart-review-panel">
            <div className="chart-review-panel-head">
              <strong>Chart review</strong>
              <span className={review.status === 'verified' ? 'text-success' : 'text-warning'}>
                {review.status === 'verified' ? 'No structural warnings' : 'Needs review'}
              </span>
            </div>
            <p className="muted-text">Review the source below. Nothing changes until you edit and save.</p>
            {review.warnings.length > 0 && (
              <ul className="chart-review-warnings">
                {review.warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            )}
            <div className="chart-review-actions">
              <button className="btn btn-sm" onClick={() => { setNormalizationSnapshot(state.content); setNormalizationOpen(true); }} disabled={!normalization.changes.length}>Propose normalization{normalization.changes.length ? ` (${normalization.changes.length})` : ''}</button>
              <button className="btn btn-ghost btn-sm" onClick={keepOriginal}>Keep original</button>
              <button className="btn btn-sm" onClick={closeReview}>Continue editing</button>
            </div>
            {normalizationOpen && (
              <div className="chart-normalization-workspace" data-testid="normalization-workspace">
                <strong>Conservative normalization</strong>
                <p className="muted-text">Only explicit, unambiguous section labels are proposed. Nothing is saved.</p>
                <div className="studio-author-compare">
                  <div><strong>Original draft</strong><pre aria-label="Original draft">{normalizationSnapshot ?? state.content}</pre></div>
                  <div><strong>Proposed draft</strong><pre aria-label="Proposed draft">{normalization.proposed}</pre></div>
                </div>
                <ul>{normalization.changes.map((change) => <li key={change.line}>Line {change.line}: <code>{change.from}</code> → <code>{change.to}</code></li>)}</ul>
                <div className="chart-review-actions">
                  <button className="btn btn-sm" disabled={state.content !== normalizationSnapshot} onClick={() => { handleContentChange(normalization.proposed); }}>Apply to draft</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => { if (normalizationSnapshot !== null && state.content === normalization.proposed) handleContentChange(normalizationSnapshot); setNormalizationOpen(false); setNormalizationSnapshot(null); }}>Undo / Cancel</button>
                </div>
              </div>
            )}
            {importPreview !== null && (
              <div className="chart-import-preview" data-testid="chart-import-preview">
                <strong>Imported chart preview</strong>
                <p className="muted-text">Compare the imported source before applying it. Your current draft remains unchanged.</p>
                <div className="studio-author-compare">
                  <div><strong>Current draft</strong><pre aria-label="Current draft">{state.content}</pre></div>
                  <div><strong>Imported draft</strong><pre aria-label="Imported draft">{importPreview.content}</pre></div>
                </div>
                <div className="chart-review-actions">
                  <button className="btn btn-sm" onClick={() => { applyImport(importPreview.content, importPreview.download); closeReview(); }}>Apply import to draft</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setImportPreview(null)}>Discard import</button>
                </div>
              </div>
            )}
          </section>
        )}
        <div className="studio-author-panes">
          <section className="studio-source-pane cm-editor-wrap" aria-label="Chart source">
        <div className="studio-author-tools" role="group" aria-label="Chart editing tools">
          {isAdmin && <button type="button" className="btn btn-ghost btn-sm" aria-label={songId ? 'Replace from image, PDF or text' : 'Import from image, PDF or text'} onClick={() => setOcrOpen(true)}>↑ {songId ? 'Replace' : 'Import'}</button>}
          {isAdmin && !songId && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSearchOpen(true)}>Search song library</button>}
          <button type="button" className="btn btn-ghost btn-sm" disabled={!history.undo} onClick={() => commands.current?.undo()}>Undo</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!history.redo} onClick={() => commands.current?.redo()}>Redo</button>
          <button type="button" className="btn btn-ghost btn-sm" aria-haspopup="dialog" onClick={() => setSyntaxOpen(true)}>Syntax help</button>
          <button ref={reviewTrigger} type="button" className="btn btn-ghost btn-sm studio-desktop-review" aria-expanded={reviewOpen} aria-controls="studio-chart-review" onClick={() => reviewOpen ? closeReview() : setReviewOpen(true)}>Review</button>
        </div>
            {songId && !song ? <p role="status">Loading chart…</p> :
            <CodeMirrorEditor
              ref={commands}
              onHistoryChange={(undo, redo) => setHistory({ undo, redo })}
              value={state.content}
              onChange={handleContentChange}
              darkMode={theme === 'dark'}
              placeholder={
                'Paste any format:\n\nChordPro:  [G]Let it [D]be\n\nOr chords over lyrics:\n  G        D\n  Let it be'
              }
            />}
          </section>
          <StudioSplitter />
          <section className="studio-preview-pane editor-preview-wrap" aria-label="Rendered chart preview">
            <EditorPreview content={state.content} forceRender={forceRender} studio />
          </section>
        </div>
        <footer className="studio-author-status"><span>ChordPro</span><span>{state.formatBadge?.text === 'ChordPro' ? (isDirty ? 'Draft not saved' : 'Source chart') : state.formatBadge?.text || 'Add chords and lyrics to begin'}</span></footer>
      {isAdmin && ocrOpen && (
        <OcrModal
          keepSessionOnUnauthorized
          onResult={(text, lang, method) => {
            let c = text.replace(/\r\n?/g, '\n');
            const preservedDirectives = [
              'title',
              'artist',
              'key',
              'original_key',
              'tempo',
              'x_language',
              'x_youtube',
              'x_tags',
            ];
            for (const directive of preservedDirectives) {
              const existingValue = extractDirective(state.content, directive);
              if (existingValue && !extractDirective(c, directive)) {
                c = updateDirective(c, directive, existingValue);
              }
            }
            if (lang && !extractDirective(c, 'x_language')) c = updateDirective(c, 'x_language', lang);
            // The server only reaches this method by successfully running its
            // Worship-Together-specific parser — a reliable signal that this
            // really is a Worship Together download, without the user having
            // to tell us via a separate button.
            if (method === 'worship-together-text') {
              c = updateDirective(c, 'x_source', 'Worship Together download');
            }
            stageImport(c, method === 'worship-together-text');
          }}
          onClose={() => setOcrOpen(false)}
        />
      )}
      </section>
      {syntaxOpen && <dialog ref={syntax} className="studio-author-overlay" aria-labelledby={syntaxId} onCancel={(e) => { e.preventDefault(); setSyntaxOpen(false); }}>
        <h2 id={syntaxId}>ChordPro syntax</h2>
        <p>Put metadata at the top and a bracketed chord just before the word or syllable it belongs to.</p>
        <pre>{'{title: Harbour Lantern}\n{key: Eb}\n\nVerse 1\n[Eb]Before the [Bb/D]harbour wakes\n\nIntro\n| [Ebadd9] / / / | [Bb/D] / [Cm7] / |\n\nRepeat Verse 1 x2'}</pre>
        <p>Use plain section headings. The editor also accepts pasted chords-over-lyrics and compact bar groups.</p>
        <button type="button" className="btn" autoFocus onClick={() => setSyntaxOpen(false)}>Close help</button>
      </dialog>}
      {isAdmin && searchOpen && (
        <SongSearchModal keepSessionOnUnauthorized onImport={(content) => stageImport(content)} onClose={() => setSearchOpen(false)} />
      )}
    </div>
  );
}
