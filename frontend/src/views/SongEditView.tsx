import { useState, useEffect } from 'react';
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

interface SongEditViewProps {
  songId?: number;
  navigate: (view: string, params?: Record<string, string>) => void;
}

export function SongEditView({ songId, navigate }: SongEditViewProps) {
  const apiCall = useApi();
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
  const [importPreview, setImportPreview] = useState<string | null>(null);
  const editor = useSongEditor();
  const { state, setInitialContent, handleContentChange, handleFieldChange, handleTagsChange, handleLanguageChange } =
    editor;
  const normalization = proposeNormalization(normalizationSnapshot ?? state.content);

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

  const save = async () => {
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

    try {
      if (song) {
        if (replacementPending && song.content !== finalContent) {
          await apiCall('POST', `/api/songs/${song.id}/version`, { content: song.content });
        }
        await apiCall('PUT', `/api/songs/${song.id}`, {
          content: finalContent,
          format_detected: fmt,
          visibility,
        });
        toast(t('songEdit.saved'), 'success');
        navigate('song-view', { id: String(song.id) });
      } else {
        const result = await apiCall<{ id: number }>('POST', '/api/songs', {
          content: finalContent,
          format_detected: fmt,
          visibility,
        });
        toast(t('songEdit.created'), 'success');
        navigate('song-view', { id: String(result.id) });
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const deleteSong = async () => {
    if (!song || !confirm(t('songEdit.confirmDelete'))) return;
    try {
      await apiCall('DELETE', `/api/songs/${song.id}`);
      toast(t('songEdit.deleted'));
      navigate('my-songs');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const cancel = () => {
    if (song) navigate('song-view', { id: String(song.id) });
    else navigate('my-songs');
  };

  const isOwner = !song || (user && song && user.id === song.user_id);

  const saveAsVersion = async () => {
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

    try {
      const result = await apiCall<{ id: number }>('POST', `/api/songs/${targetId}/version`, {
        content: finalContent,
      });
      toast('Version created successfully', 'success');
      navigate('song-view', { id: String(result.id) });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div className="studio-page studio-editor">
      <div className="song-view-header">
        <div className="song-view-nav">
          <button className="btn btn-ghost btn-sm" onClick={cancel}>
            &#8592; {t('songEdit.cancel')}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            {isOwner && (
              <button className="btn btn-sm" onClick={save}>
                {t('songEdit.save')}
              </button>
            )}
            {songId && (
              <button
                className="btn btn-sm"
                style={{ borderColor: 'var(--chord)' }}
                onClick={saveAsVersion}
              >
                {isAdmin && isOwner ? 'Save as New Version' : isAdmin ? 'Save as My Version' : 'Save as Private Version'}
              </button>
            )}
          </div>
        </div>
        <p className="studio-eyebrow">Chart studio</p>
        <h1 className="song-view-title">
          {songId ? (isOwner ? t('songEdit.editSong') : 'Create Version') : t('songEdit.newSong')}
        </h1>
        <p className="studio-page-description">
          Details first, then the chart. Nothing is written until you save.
        </p>
      </div>
      <section className="studio-editor-details" aria-label="Song details">
        <h2 className="studio-section-heading">Song details</h2>
      <div className="edit-cols">
        <div className="field">
          <label>{t('songEdit.titleLabel')}</label>
          <input
            type="text"
            value={state.title}
            onChange={(e) => handleFieldChange('title', e.target.value, editor.setTitle)}
            placeholder={t('songEdit.titlePlaceholder')}
          />
        </div>
        <div className="field">
          <label>{t('songEdit.artistLabel')}</label>
          <input
            type="text"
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
          <label>BPM</label>
          <input
            type="number"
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
        <label>YouTube URL</label>
        <input
          type="url"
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
      </section>
      <section className="studio-editor-chart" aria-label="Chart editor">
        <h2 className="studio-section-heading">Chart</h2>
      <div className="field">
        <div className="chordpro-hint-row">
          <p
            className="chordpro-hint"
            dangerouslySetInnerHTML={{
              __html:
                t('songEdit.chordproHint') +
                ' You can also paste chords-over-lyrics or Ultimate Guitar format — it will be auto-converted.' +
                ' For a run of bars, compact notation like <code>[| G D | Em C |]</code> expands each chord automatically.',
            }}
          />
          {state.formatBadge && (
            <span className={`format-badge ${state.formatBadge.cls}`}>{state.formatBadge.text}</span>
          )}
        </div>
        {isAdmin && (
          <div className="ocr-row">
            {!songId && (
              <button className="btn btn-sm" onClick={() => setSearchOpen(true)}>
                &#128269; Search song library
              </button>
            )}
            <button className="btn btn-sm" onClick={() => setOcrOpen(true)}>
              &#128247; {songId ? 'Replace from image, PDF or text' : 'Import from image, PDF or text'}
            </button>
          </div>
        )}
        <div className="editor-tabs" role="tablist">
          <button
            className={`editor-tab${editorTab === 'edit' ? ' active' : ''}`}
            role="tab"
            aria-selected={editorTab === 'edit'}
            onClick={() => setEditorTab('edit')}
          >
            Edit
          </button>
          <button
            className={`editor-tab${editorTab === 'preview' ? ' active' : ''}`}
            role="tab"
            aria-selected={editorTab === 'preview'}
            onClick={() => {
              setEditorTab('preview');
              setForceRender((n) => n + 1);
            }}
          >
            Preview
          </button>
          <button
            className="editor-tab"
            role="tab"
            onClick={() => setReviewOpen((open) => !open)}
            aria-selected={reviewOpen}
          >
            Review
          </button>
        </div>
        {reviewOpen && (
          <div className="chart-review-panel" data-testid="chart-review-panel">
            <div className="chart-review-panel-head">
              <strong>Chart review</strong>
              <span className={reviewChart(state.content).status === 'verified' ? 'text-success' : 'text-warning'}>
                {reviewChart(state.content).status === 'verified' ? 'No structural warnings' : 'Needs review'}
              </span>
            </div>
            <p className="muted-text">Review the source below. Nothing changes until you edit and save.</p>
            {reviewChart(state.content).warnings.length > 0 && (
              <ul className="chart-review-warnings">
                {reviewChart(state.content).warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            )}
            <div className="chart-review-actions">
              <button className="btn btn-sm" onClick={() => { setNormalizationSnapshot(state.content); setNormalizationOpen(true); }} disabled={!normalization.changes.length}>Propose normalization{normalization.changes.length ? ` (${normalization.changes.length})` : ''}</button>
              <button className="btn btn-ghost btn-sm" onClick={() => { setNormalizationOpen(false); setNormalizationSnapshot(null); setReviewOpen(false); }}>Keep original</button>
              <button className="btn btn-sm" onClick={() => setReviewOpen(false)}>Continue editing</button>
            </div>
            {normalizationOpen && (
              <div className="chart-normalization-workspace" data-testid="normalization-workspace">
                <strong>Conservative normalization</strong>
                <p className="muted-text">Only explicit, unambiguous section labels are proposed. Nothing is saved.</p>
                <div className="editor-split">
                  <pre aria-label="Original draft">{normalizationSnapshot ?? state.content}</pre>
                  <pre aria-label="Proposed draft">{normalization.proposed}</pre>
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
                <div className="editor-split">
                  <pre aria-label="Current draft">{state.content}</pre>
                  <pre aria-label="Imported draft">{importPreview}</pre>
                </div>
                <div className="chart-review-actions">
                  <button className="btn btn-sm" onClick={() => { handleContentChange(importPreview); setImportPreview(null); setReviewOpen(false); }}>Apply import to draft</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setImportPreview(null)}>Discard import</button>
                </div>
              </div>
            )}
          </div>
        )}
        <div className="editor-split">
          <div className={`cm-editor-wrap${editorTab === 'preview' ? ' editor-hidden' : ''}`} role="tabpanel">
            <CodeMirrorEditor
              value={state.content}
              onChange={handleContentChange}
              darkMode={theme === 'dark'}
              placeholder={
                'Paste any format:\n\nChordPro:  [G]Let it [D]be\n\nOr chords over lyrics:\n  G        D\n  Let it be'
              }
            />
          </div>
          <div className={`editor-preview-wrap${editorTab === 'edit' ? ' editor-hidden' : ''}`} role="tabpanel">
            <EditorPreview content={state.content} forceRender={forceRender} />
          </div>
        </div>
      </div>
      {song && isOwner && (isAdmin || song.visibility === 'private') && (
        <>
          <hr className="divider" />
          <button className="btn btn-danger btn-sm" onClick={deleteSong}>
            {t('songEdit.deleteSong')}
          </button>
        </>
      )}
      {isAdmin && ocrOpen && (
        <OcrModal
          onResult={(text, lang, method) => {
            let c = text;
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
              if (!songId) setVisibility('private');
              else setReplacementPending(true);
            }
            if (songId && state.content.trim()) {
              setImportPreview(c);
              setReviewOpen(true);
            } else {
              setInitialContent(c);
            }
          }}
          onClose={() => setOcrOpen(false)}
        />
      )}
      </section>
      {isAdmin && searchOpen && (
        <SongSearchModal onImport={(content) => setInitialContent(content)} onClose={() => setSearchOpen(false)} />
      )}
    </div>
  );
}
