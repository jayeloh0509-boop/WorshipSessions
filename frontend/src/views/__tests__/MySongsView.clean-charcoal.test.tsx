import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MySongsView } from '../MySongsView';

const sampleSong = {
  id: 42,
  title: 'Hungry (Falling on My Knees)',
  artist: 'Kathryn Scott',
  key: 'C',
  bpm: 72,
  tags: 'worship,verified-import',
  language: 'en',
  visibility: 'private',
  username: 'testuser',
};
const pageResponse = { songs: [sampleSong], total: 1, page: 1, limit: 20, totalPages: 1 };
const mockApiCall = vi.fn();
const mockToast = vi.fn();
const mockUser = { id: 1, username: 'testuser', role: 'owner' };
const translations: Record<string, string> = {
  'songs.manageCharts': 'Manage charts',
  'songs.searchPlaceholder': 'Search title or artist...',
  'songs.search': 'Search',
  'songs.newSong': 'New Song',
  'songs.noMatches': 'No songs match your search.',
  'songs.noSongs': 'No songs yet.',
  'songs.addFirst': 'Add your first song',
};
const mockT = (key: string) => translations[key] ?? key;

vi.mock('../../hooks/useApi', () => ({ useApi: () => mockApiCall }));
vi.mock('../../context/I18nContext', () => ({ useI18n: () => ({ t: mockT, loaded: true }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => mockToast }));
vi.mock('../../lib/storage', () => ({
  getSessionItem: () => null,
  setSessionItem: vi.fn(),
  getStoredUser: () => mockUser,
}));

describe('MySongsView Signature Studio D2 layout', () => {
  const navigate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mockApiCall.mockImplementation((_method: string, path: string) => {
      if (path === '/api/songs/health') {
        return Promise.resolve({
          songs: [
            { id: 42, title: sampleSong.title, artist: sampleSong.artist, review: { status: 'verified', warnings: [] } },
          ],
        });
      }
      return Promise.resolve(
        path.includes('q=no-such-song') ? { songs: [], total: 0, page: 1, limit: 20, totalPages: 1 } : pageResponse,
      );
    });
  });

  async function renderPreview() {
    render(<MySongsView navigate={navigate} compactPreview />);
    await screen.findByRole('button', { name: /^Hungry \(Falling on My Knees\)/ });
  }

  it('uses the D2 catalog by default and preserves scan and library health controls', async () => {
    const { container } = render(<MySongsView navigate={navigate} />);
    await screen.findByRole('button', { name: /^Hungry \(Falling on My Knees\)/ });

    expect(container.querySelector('.sig-catalog')).toBeInTheDocument();
    expect(mockApiCall).toHaveBeenCalledWith('GET', '/api/songs?page=1&limit=20');
    expect(screen.getByRole('button', { name: 'Scan library' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Filter songs' }));
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'en' } });
    await waitFor(() => expect(mockApiCall).toHaveBeenCalledWith('GET', '/api/songs?language=en&page=1&limit=20'));

    fireEvent.click(screen.getByRole('button', { name: 'Scan library' }));
    expect(await screen.findByTestId('library-health')).toHaveTextContent('1 with no structural warnings');
    expect(mockApiCall).toHaveBeenCalledWith('GET', '/api/songs/health');
  });

  it('keeps a single Studio heading hierarchy and exposes collection metadata', async () => {
    render(<MySongsView navigate={navigate} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Manage charts' })).toBeInTheDocument();
    expect(screen.getByText('Edit and check the charts you own.')).toBeInTheDocument();
  });

  it('keeps the long title scannable and exposes add, edit, chart, and metadata locations', async () => {
    const { container } = render(<MySongsView navigate={navigate} compactPreview />);
    await screen.findByRole('button', { name: /^Hungry \(Falling on My Knees\)/ });
    expect(screen.getByText('Kathryn Scott')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New Song' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New Song' }).textContent?.match(/\+/g)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Search songs' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit Hungry.*BPM, language, and tags/ })).toBeInTheDocument();
    expect(screen.queryByText('Key at right · Edit opens BPM, language, and tags.')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open Hungry (Falling on My Knees) chart in key C' }),
    ).toBeInTheDocument();
    expect(container.querySelector('.song-card')).toBeNull();
    expect(container.querySelector('.sig-catalog-pagination')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'New Song' }));
    expect(navigate).toHaveBeenCalledWith('song-edit');
    fireEvent.click(screen.getByRole('button', { name: /Edit Hungry.*BPM, language, and tags/ }));
    expect(navigate).toHaveBeenCalledWith('song-edit', { id: '42' });
    fireEvent.click(screen.getByRole('button', { name: /^Hungry \(Falling on My Knees\)/ }));
    expect(navigate).toHaveBeenCalledWith('song-view', { id: '42' });
    expect(JSON.parse(localStorage.getItem('cv_recent_songs:1') || '[]')).toEqual([42]);
  });

  it('shows a no-results state and clears back to the list', async () => {
    await renderPreview();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search songs by title or artist' }), {
      target: { value: 'no-such-song' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search songs' }));
    expect(await screen.findByText('No songs match your search.')).toBeInTheDocument();
    expect(mockApiCall).toHaveBeenCalledWith('GET', '/api/songs?q=no-such-song&page=1&limit=100');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(await screen.findByRole('button', { name: /^Hungry \(Falling on My Knees\)/ })).toBeInTheDocument();
  });

  it('uses a distinct accessible filter control backed by the existing language query', async () => {
    await renderPreview();
    const toggle = screen.getByRole('button', { name: 'Filter songs' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: 'Song filters' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'en' } });
    await waitFor(() => expect(mockApiCall).toHaveBeenCalledWith('GET', '/api/songs?language=en&page=1&limit=100'));
  });

  it('keeps Favorites and Recently Played functional in the compact view', async () => {
    await renderPreview();
    fireEvent.click(screen.getByRole('button', { name: 'Add Hungry (Falling on My Knees) to Favorites' }));
    fireEvent.click(screen.getByRole('tab', { name: /Favorites/ }));
    expect(screen.getByRole('button', { name: /^Hungry \(Falling on My Knees\)/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'All songs' }));
    fireEvent.click(screen.getByRole('button', { name: /^Hungry \(Falling on My Knees\)/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Recently played' }));
    expect(screen.getByRole('button', { name: /^Hungry \(Falling on My Knees\)/ })).toBeInTheDocument();
  });

  it('keeps the filter disclosure accessible and focuses tabs with the arrow keys', async () => {
    render(<MySongsView navigate={navigate} compactPreview previewVariant="premium" />);
    await screen.findByRole('button', { name: /^Hungry \(Falling on My Knees\)/ });
    const filterToggle = screen.getByRole('button', { name: 'Filter songs' });
    const language = screen.getByLabelText('Language');
    expect(language).not.toBeVisible();
    fireEvent.click(filterToggle);
    expect(language).toBeVisible();
    expect(language).toBeEnabled();
    fireEvent.click(filterToggle);
    expect(language).not.toBeVisible();
    expect(language).toBeDisabled();

    const all = screen.getByRole('tab', { name: 'All songs' });
    const recent = screen.getByRole('tab', { name: 'Recently played' });
    all.focus();
    fireEvent.keyDown(all, { key: 'ArrowLeft' });
    expect(recent).toHaveFocus();
    expect(all).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(recent);
    expect(recent).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Recently played' })).toBeInTheDocument();
    await screen.findByText('No recently played songs yet.');
  });

  it('shows a load failure and retries the submitted request, not a later search draft', async () => {
    await renderPreview();
    mockApiCall.mockRejectedValueOnce(new Error('offline'));
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'submitted' } });
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load songs.');
    expect(screen.queryByRole('list', { name: 'Your songs' })).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'new draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('list', { name: 'Your songs' });
    expect(mockApiCall).toHaveBeenLastCalledWith('GET', '/api/songs?q=submitted&page=1&limit=100');
    expect(input).toHaveValue('new draft');
  });

  it('loads the full result set before local tabs and resets pagination on search, filter, and tab changes', async () => {
    const firstPageSongs = Array.from({ length: 100 }, (_, index) => ({
      ...sampleSong,
      id: 1000 + index,
      title: `Catalog Song ${index + 1}`,
    }));
    const laterPageFavorite = { ...sampleSong, id: 9999, title: 'Later Page Favorite' };
    localStorage.setItem('cv_favorites:1', JSON.stringify([laterPageFavorite.id]));
    mockApiCall.mockImplementation((_method: string, path: string) => {
      const requestedPage = Number(/page=(\d+)/.exec(path)?.[1] || 1);
      return Promise.resolve({
        songs: requestedPage === 1 ? firstPageSongs : [laterPageFavorite],
        total: 101,
        page: requestedPage,
        limit: 100,
        totalPages: 2,
      });
    });

    const { container } = render(<MySongsView navigate={navigate} compactPreview />);
    await screen.findByRole('button', { name: /^Catalog Song 1(?!\d)/ });
    expect(container.querySelector('.sig-catalog-pagination')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(await screen.findByText('Page 2 of 6')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Filter songs' }));
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'en' } });
    expect(await screen.findByText('Page 1 of 6')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(await screen.findByText('Page 2 of 6')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search songs by title or artist' }), {
      target: { value: 'later' },
    });
    expect(await screen.findByText('Page 1 of 6')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Favorites/ }));
    expect(await screen.findByRole('button', { name: /^Later Page Favorite/ })).toBeInTheDocument();
    expect(screen.getByText('1 shown')).toBeInTheDocument();
    expect(container.querySelector('.sig-catalog-pagination')).toBeNull();
  });

  it('limits concurrent requests while collecting large Favorites and Recent libraries', async () => {
    const pending: Array<() => void> = [];
    const requested: number[] = [];
    mockApiCall.mockImplementation((_method: string, path: string) => {
      const requestedPage = Number(/page=(\d+)/.exec(path)?.[1] || 1);
      requested.push(requestedPage);
      const response = { songs: [sampleSong], total: 1000, page: requestedPage, limit: 100, totalPages: 10 };
      if (requestedPage === 1) return Promise.resolve(response);
      return new Promise((resolve) => pending.push(() => resolve(response)));
    });

    render(<MySongsView navigate={navigate} compactPreview />);
    await waitFor(() => expect(pending).toHaveLength(4));
    expect(requested).toEqual([1, 2, 3, 4, 5]);
    pending.splice(0).forEach((finish) => finish());
    await waitFor(() => expect(requested).toContain(6));
    expect(requested).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    pending.splice(0).forEach((finish) => finish());
    await waitFor(() => expect(requested).toContain(10));
    pending.splice(0).forEach((finish) => finish());
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /^Hungry \(Falling on My Knees\)/ })).toHaveLength(10),
    );
  });
});
