import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { Mock } from 'vitest';
import { SetlistPlayView } from '../SetlistPlayView';
import { useSetlistPlayer } from '../../hooks/useSetlistPlayer';

// ─── Mocks ──────────────────────────────────────────────────────────

vi.mock('../../lib/chords', async () => {
  const actual = await vi.importActual('../../lib/chords');
  return {
    ...actual,
    autoFit: vi.fn().mockReturnValue({ fontSize: -1, twoCol: true }),
    renderChordPro: vi.fn().mockReturnValue('<div id="chord-output">Song Content</div>'),
  };
});

vi.mock('../../hooks/useSetlistPlayer', () => ({
  useSetlistPlayer: vi.fn(),
}));

vi.mock('../../hooks/useApi', () => ({
  useApi: () => vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1 } }),
}));

vi.mock('../../context/I18nContext', () => ({
  useI18n: () => ({ t: (k: string) => k }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => vi.fn(),
}));

vi.mock('../../hooks/useSwipe', () => ({
  useSwipe: vi.fn(),
}));

describe('SetlistPlayView', () => {
  const navigate = vi.fn();
  const mockUpdateEntry = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn();
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    localStorage.removeItem('worshipsessions-live-mode');
    localStorage.removeItem('worshipsessions-autoscroll-speed');
    localStorage.removeItem('worshipsessions-high-contrast');
    localStorage.removeItem('worshipsessions-hold-to-advance');
    (useSetlistPlayer as Mock).mockReturnValue({
      setlist: {
        id: 1,
        title: 'Test Setlist',
        entries: [
          { entry_id: 1, title: 'Song 1', content: 'C G' },
          { entry_id: 2, title: 'Song 2', content: 'D A' },
        ],
      },
      entry: { entry_id: 1, title: 'Song 1', content: 'C G', transpose: 0 },
      index: 0,
      total: 2,
      goTo: vi.fn(),
      prev: vi.fn(),
      next: vi.fn(),
      exit: vi.fn(),
      updateEntry: mockUpdateEntry,
      isModified: false,
      saveOnline: vi.fn(),
      saveLocal: vi.fn(),
    });
  });

  it('does not accumulate past the save range when picking D → C → E', () => {
    const player = (useSetlistPlayer as Mock)();
    (useSetlistPlayer as Mock).mockReturnValue({
      ...player,
      entry: { ...player.entry, content: '{key: D}\n[D]Sing', transpose: 10 },
    });
    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /change key, currently C/i }));
    fireEvent.click(screen.getByRole('button', { name: 'E' }));
    expect(mockUpdateEntry).toHaveBeenCalledWith({ transpose: 2 });
  });

  it('sets the absolute recording-key offset without saving the setlist', () => {
    const player = (useSetlistPlayer as Mock)();
    (useSetlistPlayer as Mock).mockReturnValue({
      ...player,
      entry: { ...player.entry, content: '{key: D}\n{original_key: G}\n[D]Sing', transpose: 2 },
    });
    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /change key/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Original key (G)' }));
    expect(mockUpdateEntry).toHaveBeenCalledWith({ transpose: 5 });
    expect(player.saveOnline).not.toHaveBeenCalled();
    expect(player.saveLocal).not.toHaveBeenCalled();
  });

  it('performs a one-time Auto-fit action', async () => {
    render(<SetlistPlayView setlistId={1} navigate={navigate} />);

    const fitBtn = screen.getByTitle(/Auto-fit for this screen/);
    fireEvent.click(fitBtn);

    // Button should briefly show "active" class
    expect(fitBtn).toHaveClass('active');

    // After timeout it should be back to OFF
    await waitFor(() => expect(fitBtn).not.toHaveClass('active'), { timeout: 2000 });
    expect(mockUpdateEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        _font: expect.any(Number),
      }),
    );
  });

  it('enters distraction-free Live Mode and requests a wake lock', async () => {
    const request = vi.fn().mockResolvedValue({ release: vi.fn(), addEventListener: vi.fn() });
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });

    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));

    await waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
    expect(screen.getByTestId('setlist-play-container')).toHaveClass('live-mode');
    const viewport = screen.getByTestId('live-mode-chart-viewport');
    expect(viewport).toHaveClass('active');
    expect(screen.getByTestId('setlist-play-container')).toHaveStyle('overflow: hidden');
    expect(screen.getByRole('button', { name: /show chart controls/i })).toBeInTheDocument();
    const exits = screen.getAllByRole('button', { name: 'Exit Live Mode' });
    expect(exits).toHaveLength(1);
    expect(exits[0]).toBeVisible();
    fireEvent.click(await screen.findByRole('button', { name: /show chart controls/i }));
    const revealedExits = screen.getAllByRole('button', { name: 'Exit Live Mode' });
    expect(revealedExits).toHaveLength(1);
    expect(revealedExits[0]).toBeVisible();
    fireEvent.click(revealedExits[0]);
    fireEvent.click(screen.getByRole('button', { name: /leave performance/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /start live mode/i })).toBeInTheDocument());
  });

  it('shows accessible setlist progress in Live Mode', async () => {
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn().mockResolvedValue({ release: vi.fn(), addEventListener: vi.fn() }) },
    });

    const { rerender } = render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    expect(screen.queryByRole('progressbar', { name: /setlist progress/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));
    const progress = await screen.findByRole('progressbar', { name: /setlist progress/i });
    expect(progress).toHaveAttribute('aria-valuemin', '1');
    expect(progress).toHaveAttribute('aria-valuemax', '2');
    expect(progress).toHaveAttribute('aria-valuenow', '1');
    expect(progress).toHaveAttribute('aria-valuetext', 'Song 1 of 2: Song 1');
    expect(progress).toHaveTextContent('1 / 2');

    (useSetlistPlayer as Mock).mockReturnValue({
      setlist: { id: 1, title: 'Test Setlist', entries: [{ entry_id: 1 }, { entry_id: 2 }] },
      entry: { entry_id: 2, title: 'Song 2', content: 'D A', transpose: 0 },
      index: 1,
      total: 2,
      goTo: vi.fn(),
      prev: vi.fn(),
      next: vi.fn(),
      exit: vi.fn(),
      updateEntry: mockUpdateEntry,
      isModified: false,
      saveOnline: vi.fn(),
      saveLocal: vi.fn(),
    });
    rerender(<SetlistPlayView setlistId={1} navigate={navigate} />);
    expect(progress).toHaveAttribute('aria-valuenow', '2');
    expect(progress).toHaveAttribute('aria-valuetext', 'Song 2 of 2: Song 2');
    expect(progress).toHaveTextContent('2 / 2');
  });

  it('reveals the toolbar while Live Mode is active', async () => {
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn().mockResolvedValue({ release: vi.fn(), addEventListener: vi.fn() }) },
    });

    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));
    fireEvent.click(await screen.findByRole('button', { name: /show chart controls/i }));

    expect(screen.getByRole('button', { name: /hide chart controls/i })).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Settings'));
    expect(screen.getByText('Line spacing')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /increase line spacing/i }));
    expect(localStorage.getItem('worshipsessions-line-spacing')).toBe('1.6');
    const highContrast = screen.getByRole('checkbox', { name: /high contrast/i });
    fireEvent.click(highContrast);
    expect(highContrast).toBeChecked();
    expect(screen.getByTestId('setlist-play-container')).toHaveClass('high-contrast');
    expect(localStorage.getItem('worshipsessions-high-contrast')).toBe('true');
    const holdToAdvance = screen.getByRole('checkbox', { name: /hold next on touch/i });
    expect(holdToAdvance).toBeChecked();
    fireEvent.click(holdToAdvance);
    expect(holdToAdvance).not.toBeChecked();
    expect(localStorage.getItem('worshipsessions-hold-to-advance')).toBe('false');
    expect(screen.getByRole('button', { name: /decrease line spacing/i })).toBeInTheDocument();
    expect(screen.getByTitle(/Auto-fit for this screen/)).toBeInTheDocument();
  });

  it('keeps next-song navigation available in Live Mode', async () => {
    const next = vi.fn();
    (useSetlistPlayer as Mock).mockReturnValue({
      setlist: { id: 1, title: 'Test Setlist', entries: [{ entry_id: 1 }, { entry_id: 2 }] },
      entry: { entry_id: 1, title: 'Song 1', content: 'C G', transpose: 0 },
      index: 0,
      total: 2,
      goTo: vi.fn(),
      prev: vi.fn(),
      next,
      exit: vi.fn(),
      updateEntry: mockUpdateEntry,
      isModified: false,
      saveOnline: vi.fn(),
      saveLocal: vi.fn(),
    });
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn().mockResolvedValue({ release: vi.fn(), addEventListener: vi.fn() }) },
    });

    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));
    fireEvent.click(await screen.findByRole('button', { name: /next song/i }));

    expect(next).toHaveBeenCalledOnce();
  });

  it('requires a short hold for touch next-song advances', async () => {
    vi.useFakeTimers();
    try {
      const next = vi.fn();
      (useSetlistPlayer as Mock).mockReturnValue({
        setlist: { id: 1, title: 'Test Setlist', entries: [{ entry_id: 1 }, { entry_id: 2 }] },
        entry: { entry_id: 1, title: 'Song 1', content: 'C G', transpose: 0 },
        index: 0,
        total: 2,
        goTo: vi.fn(),
        prev: vi.fn(),
        next,
        exit: vi.fn(),
        updateEntry: mockUpdateEntry,
        isModified: false,
        saveOnline: vi.fn(),
        saveLocal: vi.fn(),
      });

      render(<SetlistPlayView setlistId={1} navigate={navigate} />);
      fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));
      const nextButton = screen.getByRole('button', { name: /next song/i });
      fireEvent.pointerDown(nextButton, { pointerType: 'touch' });
      fireEvent.pointerUp(nextButton, { pointerType: 'touch' });
      fireEvent.click(nextButton);
      expect(next).not.toHaveBeenCalled();

      fireEvent.pointerDown(nextButton, { pointerType: 'touch' });
      vi.advanceTimersByTime(450);
      expect(next).toHaveBeenCalledOnce();
      fireEvent.pointerUp(nextButton, { pointerType: 'touch' });
      fireEvent.click(nextButton);
      expect(next).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts, pauses, and persists Live Mode auto-scroll controls', async () => {
    localStorage.removeItem('worshipsessions-autoscroll-speed');
    localStorage.removeItem('worshipsessions-high-contrast');
    localStorage.removeItem('worshipsessions-hold-to-advance');
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn().mockResolvedValue({ release: vi.fn(), addEventListener: vi.fn() }) },
    });

    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));

    expect(screen.getByRole('button', { name: /show auto-scroll controls/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /show auto-scroll controls/i }));
    expect(screen.getByRole('button', { name: /hide auto-scroll controls/i })).toBeInTheDocument();
    const slider = screen.getByRole('slider', { name: /auto-scroll speed/i });
    expect(slider).toHaveAttribute('min', '0.1');
    expect(slider).toHaveAttribute('max', '10');
    fireEvent.change(slider, { target: { value: '5' } });
    expect(slider).toHaveValue('5');
    expect(localStorage.getItem('worshipsessions-autoscroll-speed')).toBe('5');
    fireEvent.click(screen.getByRole('button', { name: /hide auto-scroll controls/i }));
    fireEvent.click(screen.getByRole('button', { name: /show auto-scroll controls/i }));
    const start = await screen.findByRole('button', { name: /start auto-scroll/i });
    fireEvent.click(start);

    const faster = screen.getByRole('button', { name: /increase auto-scroll speed/i });
    fireEvent.click(faster);
    fireEvent.click(faster);
    expect(localStorage.getItem('worshipsessions-autoscroll-speed')).toBe('7');

    fireEvent.keyDown(document, { key: ' ' });
    expect(screen.getByRole('button', { name: /start auto-scroll/i })).toHaveAttribute('aria-pressed', 'false');
  });

  it('places the scroll popup inside its navigation anchor with an explicit close action', async () => {
    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));
    fireEvent.click(screen.getByRole('button', { name: /show auto-scroll controls/i }));
    const navigation = screen.getByRole('navigation', { name: /live song navigation/i });
    const scroll = within(navigation).getByRole('toolbar', { name: /auto-scroll controls/i });
    fireEvent.click(within(scroll).getByRole('button', { name: /close auto-scroll controls/i }));
    expect(screen.queryByRole('toolbar', { name: /auto-scroll controls/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /show auto-scroll controls/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(within(navigation).getByRole('button', { name: /exit live mode/i })).toBeInTheDocument();
  });

  it('pauses auto-scroll when changing songs', async () => {
    const next = vi.fn();
    (useSetlistPlayer as Mock).mockReturnValue({
      setlist: { id: 1, title: 'Test Setlist', entries: [{ entry_id: 1 }, { entry_id: 2 }] },
      entry: { entry_id: 1, title: 'Song 1', content: 'C G', transpose: 0 },
      index: 0,
      total: 2,
      goTo: vi.fn(),
      prev: vi.fn(),
      next,
      exit: vi.fn(),
      updateEntry: mockUpdateEntry,
      isModified: false,
      saveOnline: vi.fn(),
      saveLocal: vi.fn(),
    });
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn().mockResolvedValue({ release: vi.fn(), addEventListener: vi.fn() }) },
    });

    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));
    fireEvent.click(await screen.findByRole('button', { name: /show auto-scroll controls/i }));
    fireEvent.click(screen.getByRole('button', { name: /start auto-scroll/i }));
    fireEvent.click(screen.getByRole('button', { name: /next song/i }));

    expect(next).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: /start auto-scroll/i })).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows song and transition notes during playback', () => {
    (useSetlistPlayer as Mock).mockReturnValue({
      setlist: { id: 1, title: 'Test Setlist', entries: [] },
      entry: {
        entry_id: 1,
        title: 'Song 1',
        content: 'C G',
        transpose: 0,
        song_notes: 'Start with acoustic guitar.',
        transition_notes: 'Hold the final chord into prayer.',
      },
      index: 0,
      total: 1,
      goTo: vi.fn(),
      prev: vi.fn(),
      next: vi.fn(),
      exit: vi.fn(),
      updateEntry: mockUpdateEntry,
      isModified: false,
      saveOnline: vi.fn(),
      saveLocal: vi.fn(),
    });

    render(<SetlistPlayView setlistId={1} navigate={navigate} />);

    expect(screen.getByRole('complementary', { name: /song preparation notes/i })).toHaveTextContent(
      'Start with acoustic guitar.',
    );
    expect(screen.getByRole('complementary', { name: /song preparation notes/i })).toHaveTextContent(
      'Hold the final chord into prayer.',
    );
  });

  describe('song queue', () => {
    it('shows current and next labels for the queued songs', () => {
      render(<SetlistPlayView setlistId={1} navigate={navigate} />);

      const queue = screen.getByRole('list', { name: /song queue/i });
      const items = within(queue).getAllByRole('button');
      expect(items).toHaveLength(2);
      expect(within(items[0]).getByText('Now')).toBeInTheDocument();
      expect(within(items[1]).getByText('Next')).toBeInTheDocument();
    });

    it('navigates to the selected song and pauses auto-scroll', () => {
      const goTo = vi.fn();
      (useSetlistPlayer as Mock).mockReturnValue({
        setlist: {
          id: 1,
          title: 'Test Setlist',
          entries: [
            { entry_id: 1, title: 'Song 1', content: 'C G' },
            { entry_id: 2, title: 'Song 2', content: 'D A' },
          ],
        },
        entry: { entry_id: 1, title: 'Song 1', content: 'C G', transpose: 0 },
        index: 0,
        total: 2,
        goTo,
        prev: vi.fn(),
        next: vi.fn(),
        exit: vi.fn(),
        updateEntry: mockUpdateEntry,
        isModified: false,
        saveOnline: vi.fn(),
        saveLocal: vi.fn(),
      });

      render(<SetlistPlayView setlistId={1} navigate={navigate} />);
      fireEvent.click(screen.getByTitle('Song 2'));

      expect(goTo).toHaveBeenCalledWith(1);
    });

    it('does not re-navigate when the already-current song is clicked', () => {
      const goTo = vi.fn();
      (useSetlistPlayer as Mock).mockReturnValue({
        setlist: {
          id: 1,
          title: 'Test Setlist',
          entries: [
            { entry_id: 1, title: 'Song 1', content: 'C G' },
            { entry_id: 2, title: 'Song 2', content: 'D A' },
          ],
        },
        entry: { entry_id: 1, title: 'Song 1', content: 'C G', transpose: 0 },
        index: 0,
        total: 2,
        goTo,
        prev: vi.fn(),
        next: vi.fn(),
        exit: vi.fn(),
        updateEntry: mockUpdateEntry,
        isModified: false,
        saveOnline: vi.fn(),
        saveLocal: vi.fn(),
      });

      render(<SetlistPlayView setlistId={1} navigate={navigate} />);
      fireEvent.click(screen.getByTitle('Song 1'));

      expect(goTo).not.toHaveBeenCalled();
    });

    it('hides the queue for a single-song setlist', () => {
      (useSetlistPlayer as Mock).mockReturnValue({
        setlist: {
          id: 1,
          title: 'Test Setlist',
          entries: [{ entry_id: 1, title: 'Song 1', content: 'C G' }],
        },
        entry: { entry_id: 1, title: 'Song 1', content: 'C G', transpose: 0 },
        index: 0,
        total: 1,
        goTo: vi.fn(),
        prev: vi.fn(),
        next: vi.fn(),
        exit: vi.fn(),
        updateEntry: mockUpdateEntry,
        isModified: false,
        saveOnline: vi.fn(),
        saveLocal: vi.fn(),
      });

      render(<SetlistPlayView setlistId={1} navigate={navigate} />);

      expect(screen.queryByRole('list', { name: /song queue/i })).not.toBeInTheDocument();
    });

    it('hides the queue in Live Mode until chart controls are revealed', async () => {
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: { request: vi.fn().mockResolvedValue({ release: vi.fn(), addEventListener: vi.fn() }) },
      });

      render(<SetlistPlayView setlistId={1} navigate={navigate} />);
      expect(screen.getByRole('list', { name: /song queue/i })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));
      expect(screen.queryByRole('list', { name: /song queue/i })).not.toBeInTheDocument();

      fireEvent.click(await screen.findByRole('button', { name: /show chart controls/i }));
      expect(screen.getByRole('list', { name: /song queue/i })).toBeInTheDocument();
    });
  });

  it('preserves the reading viewport scroll position when chart controls are hidden again', async () => {
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn().mockResolvedValue({ release: vi.fn(), addEventListener: vi.fn() }) },
    });

    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));

    const viewport = await screen.findByTestId('live-mode-chart-viewport');
    // jsdom does no layout, so back scrollTop with a real accessor.
    let scrollTop = 268;
    Object.defineProperty(viewport, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value;
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /show chart controls/i }));
    fireEvent.click(screen.getByRole('button', { name: /hide chart controls/i }));

    const afterHide = screen.getByTestId('live-mode-chart-viewport');
    fireEvent.keyDown(document, { key: 'e' });
    expect(screen.getByTestId('live-mode-chart-viewport')).toBe(viewport);
    expect(afterHide).toBe(viewport);
    expect(afterHide.scrollTop).toBe(268);
    expect(afterHide).toHaveClass('active');
  });

  it('prevents accidental exit from Live Mode with a confirmation prompt', async () => {
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn().mockResolvedValue({ release: vi.fn(), addEventListener: vi.fn() }) },
    });

    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /start live mode/i }));

    const exits = await screen.findAllByRole('button', { name: 'Exit Live Mode' });
    expect(exits).toHaveLength(1);

    fireEvent.click(exits[0]);
    const stay = await screen.findByRole('button', { name: /stay in live mode/i });
    expect(screen.getByRole('button', { name: /leave performance/i })).toBeInTheDocument();
    expect(screen.getByTestId('setlist-play-container')).toHaveClass('live-mode');

    fireEvent.click(stay);
    await waitFor(() => expect(screen.queryByRole('button', { name: /leave performance/i })).not.toBeInTheDocument());
    expect(screen.getByTestId('setlist-play-container')).toHaveClass('live-mode');
    expect(screen.getByTestId('live-mode-chart-viewport')).toHaveClass('active');

    fireEvent.click(screen.getByRole('button', { name: 'Exit Live Mode' }));
    fireEvent.click(await screen.findByRole('button', { name: /leave performance/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /start live mode/i })).toBeInTheDocument());
    expect(screen.getByTestId('setlist-play-container')).not.toHaveClass('live-mode');
  });
});
