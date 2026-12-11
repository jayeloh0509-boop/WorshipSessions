import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowseView } from '../BrowseView';

const mockApiCall = vi.fn();
const mockUser = { id: 1, username: 'testuser' };
const mockAuth = { user: mockUser as typeof mockUser | null, isAdmin: false };
const bright = { id: 7, title: 'Bright Horizon', artist: 'Common Ground', key: 'E', bpm: 116, language: 'en', tags: 'worship,live', version_count: 2 };
const dawn = { ...bright, id: 8, title: 'New Dawn' };
const response = (songs = [bright], totalPages = 1, page = 1) => ({ songs, total: songs.length, page, limit: 20, totalPages });

vi.mock('../../hooks/useApi', () => ({ useApi: () => mockApiCall }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('../../context/I18nContext', () => ({
  useI18n: () => ({
    t: (key: string, fallback?: string) =>
      ({ 'songs.search': 'Search', 'songs.searchPlaceholder': 'Search title or artist…' })[key] ?? fallback ?? key,
  }),
}));

vi.mock('../../lib/storage', () => ({
  getSessionItem: () => null,
  setSessionItem: vi.fn(),
}));

describe('BrowseView Studio library', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockAuth.user = mockUser;
    mockAuth.isAdmin = false;
    mockApiCall.mockReset().mockResolvedValue(response());
  });

  it('presents an accessible Studio hierarchy and keeps search/filter behavior', async () => {
    const navigate = vi.fn();
    render(<BrowseView navigate={navigate} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Songs' })).toBeInTheDocument();
    expect(screen.getByText('THE SHARED LIBRARY')).toBeInTheDocument();
    expect(screen.getByLabelText('Search songs by title or artist')).toBeInTheDocument();

    const openSong = await screen.findByRole('button', { name: 'Open Bright Horizon chart' });
    expect(openSong.closest('.clean-library-row')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Bright Horizon chart in key E' })).toBeInTheDocument();
    expect(document.querySelector('.studio-browse')).toHaveClass('song-library-premium-preview');
    expect(document.querySelector('.studio-browse .clean-library-search')).toBeInTheDocument();
    expect(screen.getByText('1 songs · Page 1 of 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Bright Horizon to Favorites' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/worship · live/)).toBeInTheDocument();
    expect(screen.getByText(/2 versions/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search songs by title or artist'), { target: { value: 'horizon' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search songs' }));
    await waitFor(() => expect(mockApiCall).toHaveBeenCalledWith('GET', '/api/songs/public?q=horizon&page=1&limit=20'));
  });

  it.each([false, true])('keeps chart management accessible from Songs (admin: %s)', async (isAdmin) => {
    mockAuth.isAdmin = isAdmin;
    const navigate = vi.fn();
    render(<BrowseView navigate={navigate} />);
    await screen.findByRole('button', { name: 'Open Bright Horizon chart' });
    fireEvent.click(screen.getByRole('button', { name: 'Manage charts' }));
    expect(navigate).toHaveBeenLastCalledWith('my-songs');
    fireEvent.click(screen.getByRole('button', { name: isAdmin ? 'New Song' : 'Request a song' }));
    expect(navigate).toHaveBeenLastCalledWith(isAdmin ? 'song-edit' : 'song-requests');
  });

  it('does not offer chart management to signed-out visitors', async () => {
    mockAuth.user = null;
    render(<BrowseView navigate={vi.fn()} />);
    await screen.findByRole('button', { name: 'Open Bright Horizon chart' });
    expect(screen.queryByRole('button', { name: 'Manage charts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Song collection' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Bright Horizon to Favorites' })).not.toBeInTheDocument();
  });

  it('saves favorites across a remount and removes them without opening the chart', async () => {
    const navigate = vi.fn();
    const { unmount } = render(<BrowseView navigate={navigate} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add Bright Horizon to Favorites' }));
    expect(navigate).not.toHaveBeenCalled();
    expect(localStorage.getItem('cv_favorites:1')).toBe('[7]');
    unmount();
    render(<BrowseView navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Favorites' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Bright Horizon from Favorites' }));
    expect(screen.getByText('Star a song to save it here.')).toBeInTheDocument();
    expect(localStorage.getItem('cv_favorites:1')).toBe('[]');
  });

  it('finds existing favorites beyond page one without exposing unavailable or other-account songs', async () => {
    localStorage.setItem('cv_favorites:1', '[8,999]');
    localStorage.setItem('cv_favorites:2', '[7]');
    mockApiCall.mockImplementation(async (_method, url: string) =>
      url.includes('page=2') ? response([dawn], 2, 2) : response([bright], 2));
    render(<BrowseView navigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Favorites' }));
    await screen.findByRole('button', { name: 'Open New Dawn chart' });
    expect(screen.queryByRole('button', { name: 'Open Bright Horizon chart' })).not.toBeInTheDocument();
    expect(mockApiCall).toHaveBeenCalledWith('GET', '/api/songs/public?page=2&limit=100');
  });

  it('lists recent charts newest first and stores chart opens once', async () => {
    localStorage.setItem('cv_recent_songs:1', '[8,7]');
    mockApiCall.mockResolvedValue(response([bright, dawn]));
    const navigate = vi.fn();
    render(<BrowseView navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Recently opened' }));
    await screen.findByRole('button', { name: 'Open New Dawn chart' });
    const names = () => screen.getAllByRole('button', { name: /^Open .* chart$/ }).map((node) => node.getAttribute('aria-label'));
    expect(names()).toEqual(['Open New Dawn chart', 'Open Bright Horizon chart']);
    fireEvent.click(screen.getByRole('button', { name: 'Open Bright Horizon chart in key E' }));
    expect(navigate).toHaveBeenCalledWith('song-view', { id: '7' });
    expect(localStorage.getItem('cv_recent_songs:1')).toBe('[7,8]');
    expect(names()).toEqual(['Open Bright Horizon chart', 'Open New Dawn chart']);
  });

  it('retries the failed submitted search rather than the text currently being typed', async () => {
    render(<BrowseView navigate={vi.fn()} />);
    await screen.findByRole('button', { name: 'Open Bright Horizon chart' });
    mockApiCall.mockRejectedValueOnce(new Error('offline'));
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'horizon' } });
    fireEvent.submit(input.closest('form')!);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByRole('button', { name: 'Open Bright Horizon chart' })).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'different draft' } });
    fireEvent.click(retry);
    await screen.findByRole('button', { name: 'Open Bright Horizon chart' });
    expect(mockApiCall).toHaveBeenLastCalledWith('GET', '/api/songs/public?q=horizon&page=1&limit=20');
  });

  it('clears a submitted search and language together from the empty result', async () => {
    mockApiCall.mockImplementation(async (_method, url: string) => url.includes('language=') ? response([]) : response());
    render(<BrowseView navigate={vi.fn()} />);
    await screen.findByRole('button', { name: 'Open Bright Horizon chart' });
    fireEvent.click(screen.getByRole('button', { name: 'Filter songs' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'missing' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'en' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
    await screen.findByRole('button', { name: 'Open Bright Horizon chart' });
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveValue('');
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(mockApiCall).toHaveBeenLastCalledWith('GET', '/api/songs/public?page=1&limit=20');
  });

  it('shows Popular in server rank order and preserves the search draft when switching back', async () => {
    mockApiCall.mockImplementation(async (_method, url: string) => url.endsWith('/popular')
      ? { songs: [{ ...dawn, setlistCount: 3 }, { ...bright, setlistCount: 1 }] }
      : response());
    const navigate = vi.fn();
    render(<BrowseView navigate={navigate} />);
    await screen.findByRole('button', { name: 'Open Bright Horizon chart' });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'horizon' } });
    fireEvent.click(screen.getByRole('button', { name: 'Popular' }));
    await screen.findByText(/3 public setlists/);
    expect(screen.getByText(/1 public setlist ·/)).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    const names = screen.getAllByRole('button', { name: /^Open .* chart$/ }).map((node) => node.getAttribute('aria-label'));
    expect(names).toEqual(['Open New Dawn chart', 'Open Bright Horizon chart']);
    fireEvent.click(screen.getByRole('button', { name: 'Open New Dawn chart' }));
    expect(navigate).toHaveBeenCalledWith('song-view', { id: '8' });
    fireEvent.click(screen.getByRole('button', { name: 'All songs' }));
    expect(screen.getByRole('searchbox')).toHaveValue('horizon');
    await screen.findByRole('button', { name: 'Open Bright Horizon chart' });
  });

  it('submits an Enter search only once through its form', async () => {
    render(<BrowseView navigate={vi.fn()} />);
    await screen.findByRole('button', { name: 'Open Bright Horizon chart' });
    const input = screen.getByLabelText('Search songs by title or artist');
    fireEvent.change(input, { target: { value: 'horizon' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => expect(mockApiCall).toHaveBeenCalledTimes(2));
  });
});
