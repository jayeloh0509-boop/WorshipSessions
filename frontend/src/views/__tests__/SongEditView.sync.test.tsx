import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import { SongEditView } from '../SongEditView';

// ─── Mocks ──────────────────────────────────────────────────────────

// Mock CodeMirrorEditor as a textarea that fires onChange
vi.mock('../../components/CodeMirrorEditor', () => ({
  CodeMirrorEditor: ({
    value,
    onChange,
    placeholder,
  }: {
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
  }) => (
    <textarea data-testid="editor" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
  ),
}));

// Mock EditorPreview — not needed for sync tests
vi.mock('../../components/EditorPreview', () => ({
  EditorPreview: () => <div data-testid="preview" />,
}));

// Mock OcrModal — the merged component now has one flow (no `source` prop);
// the server's returned `method` drives Worship-Together-specific behavior
// (privacy default, x_source tag) instead of which button was clicked.
vi.mock('../../components/OcrModal', () => ({
  OcrModal: ({
    onResult,
    onClose,
  }: {
    onResult: (text: string, language?: string | null, method?: string) => void;
    onClose: () => void;
  }) => (
    <div role="dialog" aria-label="Import chart">
      <button
        onClick={() =>
          onResult(
            '{title: Downloaded Song}\n{artist: Worship Artist}\n{key: D}\n{x_language: en}\n\n[D]Downloaded [G]chart',
            'en',
            'worship-together-text',
          )
        }
      >
        Complete chart import
      </button>
      <button onClick={onClose}>Close import</button>
    </div>
  ),
}));

vi.mock('../../components/SongSearchModal', () => ({
  SongSearchModal: ({ onImport, onClose }: { onImport: (content: string) => void; onClose: () => void }) => (
    <div role="dialog" aria-label="Search song library">
      <button
        onClick={() =>
          onImport(
            '{title: Imported Song}\n{artist: Library Artist}\n{key: G}\n{x_language: en}\n\n[G]Imported [C]lyrics',
          )
        }
      >
        Import library song
      </button>
      <button onClick={onClose}>Close search</button>
    </div>
  ),
}));

// Mock hooks — stable references to avoid infinite re-renders from effect deps
const mockApiCall = vi.fn().mockImplementation((_method: string, path: string) => {
  if (path === '/api/settings/languages') return Promise.resolve({ languages: [] });
  return Promise.resolve({});
});
const mockUser = { id: 1, username: 'testuser', role: 'owner', token: 'fake' };
const mockLogin = vi.fn();
const mockLogout = vi.fn();
const mockToast = vi.fn();
const mockToggleTheme = vi.fn();
const mockT = (key: string) => key;
const mockTReplace = (key: string) => key;

vi.mock('../../hooks/useApi', () => ({
  useApi: () => mockApiCall,
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, isAdmin: true, login: mockLogin, logout: mockLogout }),
}));

vi.mock('../../context/I18nContext', () => ({
  useI18n: () => ({
    t: mockT,
    tReplace: mockTReplace,
    loaded: true,
  }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => mockToast,
}));

vi.mock('../../context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'dark', toggleTheme: mockToggleTheme }),
}));

// ─── Tests ──────────────────────────────────────────────────────────

describe('SongEditView two-way sync', () => {
  const navigate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockApiCall.mockImplementation((_method: string, path: string) => {
      if (path === '/api/settings/languages') return Promise.resolve({ languages: [] });
      return Promise.resolve({});
    });
  });

  async function renderEditor() {
    let result: ReturnType<typeof render>;
    await act(async () => {
      result = render(<SongEditView navigate={navigate} />);
    });
    return result!;
  }

  function getEditor(): HTMLTextAreaElement {
    return screen.getByTestId('editor') as HTMLTextAreaElement;
  }

  const original = '{title: QA}\n{key: G}\n{x_language: en}\n[verse]\n[G]Original lyric';
  const click = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  async function existing(owner = 1) {
    let attempts = 0;
    mockApiCall.mockImplementation(async (method: string, path: string) => {
      if (method === 'PUT' && !attempts++) throw new Error('retry');
      if (path === '/api/songs/7') return { id: 7, user_id: owner, content: original, visibility: 'public' };
      return { id: 8, languages: [] };
    });
    await act(async () => { render(<SongEditView songId={7} navigate={navigate} />); });
  }
  const versions = () => mockApiCall.mock.calls.filter(([m,p]) => m === 'POST' && p === '/api/songs/7/version');

  it.each([[/^Import from image/i, /complete chart import/i], [/Search song library/i, /Import library song/i]])('compares %s before replacing a new draft', async (open, finish) => {
    await renderEditor();
    fireEvent.change(getEditor(), { target: { value: original } });
    click(open); click(finish);
    expect(getEditor().value).toBe(original);
    click(/Discard import/i);
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(getEditor().value).toBe(original);
  });

  it('Keep original restores an applied proposal', async () => {
    await renderEditor();
    fireEvent.change(getEditor(), { target: { value: original } });
    click(/^Review$/); click(/Propose normalization/); click(/Apply to draft/);
    expect(getEditor().value).not.toBe(original);
    click(/Keep original/);
    expect(getEditor().value).toBe(original);
  });

  it.each([true,false])('replacement backups follow acceptance and survive retry: %s', async apply => {
    await existing();
    click(/replace from image/i); click(/complete chart import/i);
    click(apply ? /apply import to draft/i : /discard import/i);
    fireEvent.change(getEditor(), {target:{value: getEditor().value + ' revised'}});
    await act(async () => { click(/^songEdit.save$/); });
    expect(screen.getByText(/Save failed/)).toBeInTheDocument();
    await act(async () => { click(/^songEdit.save$/); });
    expect(mockApiCall.mock.calls.filter(([m])=>m==='PUT')).toHaveLength(2);
    expect(versions()).toHaveLength(apply ? 1 : 0);
  });

  it('offers non-owner version save and routes Ctrl+S without PUT', async () => {
    await existing(2);
    expect(document.querySelector('.studio-save-button')).toHaveTextContent(/Version/);
    await act(async () => { fireEvent.keyDown(getEditor(), {key:'s',ctrlKey:true}); });
    expect(versions()).toHaveLength(1);
    expect(mockApiCall.mock.calls.some(([m])=>m==='PUT')).toBe(false);
  });

  it('separates song details from the chart editor without changing save behaviour', async () => {
    await renderEditor();
    const details = screen.getByRole('region', { name: 'Song details' });
    const chart = screen.getByRole('region', { name: 'Chart editor' });
    expect(details).toBeInTheDocument();
    expect(chart).toBeInTheDocument();
    expect(within(details).getByPlaceholderText('songEdit.titlePlaceholder')).toBeInTheDocument();
    expect(within(chart).getByTestId('editor')).toBeInTheDocument();
    // The chart stays outside the metadata block.
    expect(details.querySelector('[data-testid="editor"]')).toBeNull();
  });

  it('undo restores the pre-proposal draft without saving', async () => {
    await renderEditor();
    const draft = '{title: QA}\n{key: G}\n[verse]\n[G]Original lyric';
    fireEvent.change(getEditor(), { target: { value: draft } });
    fireEvent.click(screen.getByRole('button', { name: /^Review$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Propose normalization/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply to draft' }));
    expect(getEditor().value).not.toBe(draft);
    fireEvent.click(screen.getByRole('button', { name: 'Undo / Cancel' }));
    expect(getEditor().value).toBe(draft);
    expect(mockApiCall.mock.calls.some(([method]) => method === 'POST' || method === 'PUT')).toBe(false);
  });

  it('keeping the original does not discard an unsaved draft', async () => {
    mockApiCall.mockImplementation((_method: string, path: string) => {
      if (path === '/api/songs/7') return Promise.resolve({ id: 7, user_id: 1, content: '{title: QA}\n{key: G}\n[G]Saved lyric', visibility: 'private' });
      return Promise.resolve({ languages: [] });
    });
    await act(async () => { render(<SongEditView songId={7} navigate={navigate} />); });
    const draft = '{title: QA}\n{key: G}\n[verse]\n[G]Unsaved lyric';
    fireEvent.change(getEditor(), { target: { value: draft } });
    fireEvent.click(screen.getByRole('button', { name: /^Review$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep original' }));
    expect(getEditor().value).toBe(draft);
    expect(mockApiCall.mock.calls.some(([method]) => method === 'POST' || method === 'PUT')).toBe(false);
  });

  function getTitleInput(): HTMLInputElement {
    return screen.getByPlaceholderText('songEdit.titlePlaceholder') as HTMLInputElement;
  }

  function getArtistInput(): HTMLInputElement {
    return screen.getByPlaceholderText('songEdit.artistPlaceholder') as HTMLInputElement;
  }

  function getBpmInput(): HTMLInputElement {
    return screen.getByPlaceholderText('e.g. 120') as HTMLInputElement;
  }

  // ─── Field → Editor sync ──────────────────────────────────────

  it('typing in title field adds {title:} directive to editor content', async () => {
    await renderEditor();
    const titleInput = getTitleInput();

    fireEvent.change(titleInput, { target: { value: 'Amazing Grace' } });

    const editor = getEditor();
    expect(editor.value).toContain('{title: Amazing Grace}');
  });

  it('typing in artist field adds {artist:} directive to editor content', async () => {
    await renderEditor();
    const artistInput = getArtistInput();

    fireEvent.change(artistInput, { target: { value: 'John Newton' } });

    const editor = getEditor();
    expect(editor.value).toContain('{artist: John Newton}');
  });

  it('changing BPM field adds {tempo:} directive to editor content', async () => {
    await renderEditor();
    const bpmInput = getBpmInput();

    fireEvent.change(bpmInput, { target: { value: '120' } });

    const editor = getEditor();
    expect(editor.value).toContain('{tempo: 120}');
  });

  it('clearing a field removes the directive from content', async () => {
    await renderEditor();
    const titleInput = getTitleInput();

    // First add a title
    fireEvent.change(titleInput, { target: { value: 'Test Song' } });
    expect(getEditor().value).toContain('{title: Test Song}');

    // Then clear it
    fireEvent.change(titleInput, { target: { value: '' } });
    expect(getEditor().value).not.toContain('{title:');
  });

  it('multiple fields sync independently', async () => {
    await renderEditor();

    fireEvent.change(getTitleInput(), { target: { value: 'My Song' } });
    fireEvent.change(getArtistInput(), { target: { value: 'Artist Name' } });
    fireEvent.change(getBpmInput(), { target: { value: '90' } });

    const content = getEditor().value;
    expect(content).toContain('{title: My Song}');
    expect(content).toContain('{artist: Artist Name}');
    expect(content).toContain('{tempo: 90}');
  });

  it('opens library search and imports the selected song into the editor', async () => {
    await renderEditor();

    fireEvent.click(screen.getByRole('button', { name: /search song library/i }));
    expect(screen.getByRole('dialog', { name: /search song library/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /import library song/i }));

    await waitFor(() => {
      expect(getTitleInput().value).toBe('Imported Song');
      expect(getArtistInput().value).toBe('Library Artist');
      expect(getEditor().value).toContain('[G]Imported [C]lyrics');
    });
  });

  it('imports an officially downloaded Worship Together chart and defaults it to private', async () => {
    await renderEditor();

    fireEvent.click(screen.getByRole('button', { name: /image, pdf or text/i }));
    expect(screen.getByRole('dialog', { name: /import chart/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /complete chart import/i }));

    await waitFor(() => {
      expect(getTitleInput().value).toBe('Downloaded Song');
      expect(getEditor().value).toContain('{x_source: Worship Together download}');
      expect(getEditor().value).toContain('[D]Downloaded [G]chart');
    });
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });

  it('replaces an existing song from Worship Together while preserving privacy and absent metadata', async () => {
    mockApiCall.mockImplementation((_method: string, path: string) => {
      if (path === '/api/settings/languages') return Promise.resolve({ languages: [] });
      if (path === '/api/songs/42') {
        return Promise.resolve({
          id: 42,
          user_id: 1,
          username: 'testuser',
          title: 'Existing Song',
          artist: 'Existing Artist',
          content:
            '{title: Existing Song}\n{artist: Existing Artist}\n{x_language: en}\n{x_tags: worship}\n{x_youtube: https://youtube.com/watch?v=abc}\n\n[G]Old chart',
          visibility: 'public',
          language: 'en',
          tags: 'worship',
          youtube_url: 'https://youtube.com/watch?v=abc',
        });
      }
      return Promise.resolve({});
    });

    await act(async () => {
      render(<SongEditView songId={42} navigate={navigate} />);
    });
    await waitFor(() => expect(getTitleInput().value).toBe('Existing Song'));

    fireEvent.click(screen.getByRole('button', { name: /replace from image, pdf or text/i }));
    fireEvent.click(screen.getByRole('button', { name: /complete chart import/i }));

    await waitFor(() => expect(screen.getByTestId('chart-import-preview')).toBeInTheDocument());
    expect(getEditor().value).toContain('{title: Existing Song}');
    fireEvent.click(screen.getByRole('button', { name: /apply import to draft/i }));

    await waitFor(() => {
      expect(getEditor().value).toContain('[D]Downloaded [G]chart');
      expect(getEditor().value).toContain('{x_tags: worship}');
      expect(getEditor().value).toContain('{x_youtube: https://youtube.com/watch?v=abc}');
    });
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  // ─── Editor → Field sync ──────────────────────────────────────

  it('typing {artist:} in editor updates artist field (debounced)', async () => {
    await renderEditor();
    const editor = getEditor();

    fireEvent.change(editor, { target: { value: '{artist: John Smith}\n[G]Lyrics' } });

    // The sync is debounced at 150ms — wait for it
    await waitFor(
      () => {
        expect(getArtistInput().value).toBe('John Smith');
      },
      { timeout: 500 },
    );
  });

  it('typing {tempo:} in editor updates BPM field', async () => {
    await renderEditor();
    const editor = getEditor();

    fireEvent.change(editor, { target: { value: '{tempo: 140}\n[G]Lyrics' } });

    await waitFor(
      () => {
        expect(getBpmInput().value).toBe('140');
      },
      { timeout: 500 },
    );
  });

  it('typing {title:} in editor updates title field', async () => {
    await renderEditor();
    const editor = getEditor();

    fireEvent.change(editor, { target: { value: '{title: From Editor}\n[G]Lyrics' } });

    await waitFor(
      () => {
        expect(getTitleInput().value).toBe('From Editor');
      },
      { timeout: 500 },
    );
  });

  it('editor content with multiple directives populates all fields', async () => {
    await renderEditor();
    const editor = getEditor();

    const content = '{title: Test Song}\n{artist: Test Artist}\n{tempo: 100}\n[G]Lyrics here';
    fireEvent.change(editor, { target: { value: content } });

    await waitFor(
      () => {
        expect(getTitleInput().value).toBe('Test Song');
        expect(getArtistInput().value).toBe('Test Artist');
        expect(getBpmInput().value).toBe('100');
      },
      { timeout: 500 },
    );
  });

  // ─── Tag sync ─────────────────────────────────────────────────

  it('clicking a tag adds {x_tags:} directive to content', async () => {
    await renderEditor();

    // TagPicker renders buttons for each preset tag
    const worshipBtn = screen.getByText('worship');
    fireEvent.click(worshipBtn);

    expect(getEditor().value).toContain('{x_tags: worship}');
  });

  it('clicking multiple tags creates comma-separated {x_tags:}', async () => {
    await renderEditor();

    fireEvent.click(screen.getByText('worship'));
    fireEvent.click(screen.getByText('praise'));

    expect(getEditor().value).toContain('{x_tags: worship,praise}');
  });

  it('toggling a tag off removes it from {x_tags:}', async () => {
    await renderEditor();

    // Add two tags
    fireEvent.click(screen.getByText('worship'));
    fireEvent.click(screen.getByText('praise'));
    expect(getEditor().value).toContain('{x_tags: worship,praise}');

    // Remove worship
    fireEvent.click(screen.getByText('worship'));
    expect(getEditor().value).toContain('{x_tags: praise}');
    expect(getEditor().value).not.toContain('worship');
  });

  // ─── Directive ordering ───────────────────────────────────────

  it('directives are inserted in correct order (title before artist before tempo)', async () => {
    await renderEditor();

    // Add in reverse order
    fireEvent.change(getBpmInput(), { target: { value: '120' } });
    fireEvent.change(getArtistInput(), { target: { value: 'Bob' } });
    fireEvent.change(getTitleInput(), { target: { value: 'Song' } });

    const content = getEditor().value;
    const titlePos = content.indexOf('{title:');
    const artistPos = content.indexOf('{artist:');
    const tempoPos = content.indexOf('{tempo:');

    expect(titlePos).toBeLessThan(artistPos);
    expect(artistPos).toBeLessThan(tempoPos);
  });
});
