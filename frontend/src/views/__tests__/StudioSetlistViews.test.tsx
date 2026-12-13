import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SetlistsView } from '../SetlistsView';
import { PublicSetlistsView } from '../PublicSetlistsView';

const apiCall = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/useApi', () => ({ useApi: () => apiCall }));
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, username: 'owner', role: 'owner', token: 'token' } }),
}));
vi.mock('../../context/I18nContext', () => ({
  useI18n: () => ({ t: (_key: string, fallback?: string) => fallback || _key }),
}));
vi.mock('../../context/ToastContext', () => ({ useToast: () => toast }));

const cloudSetlist = {
  id: 9,
  name: 'Sunday Setlist',
  visibility: 'public',
  song_count: 4,
  event_date: '2026-11-22',
  username: 'owner',
};

describe('Studio setlist collection surfaces', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    apiCall.mockImplementation((_method: string, path: string) => {
      if (path.startsWith('/api/setlists/public')) {
        return Promise.resolve({ setlists: [cloudSetlist], page: 1, totalPages: 1, total: 1, limit: 20 });
      }
      return Promise.resolve({ setlists: [cloudSetlist], page: 1, totalPages: 1, total: 1, limit: 20 });
    });
  });

  it('gives my setlists a Studio hierarchy and keeps sibling row actions', async () => {
    const navigate = vi.fn();
    const { container } = render(<SetlistsView navigate={navigate} />);

    const heading = await screen.findByRole('heading', { name: 'setlist.title', level: 1 });
    const page = heading.closest('.studio-page');
    expect(page).toHaveClass('studio-setlists');
    expect(screen.getByText('Prepare the flow. Leave room for the moment.')).toBeInTheDocument();

    const pastServices = await screen.findByRole('button', { name: /Past services/ });
    expect(pastServices).toHaveAttribute('aria-expanded', 'false');
    const hiddenRow = screen.queryByRole('button', { name: /^Sunday Setlist/ });
    expect(hiddenRow).not.toBeInTheDocument();

    await userEvent.click(pastServices);
    expect(pastServices).toHaveAttribute('aria-expanded', 'true');

    const row = await screen.findByRole('button', { name: /^Sunday Setlist/ });
    expect(row).toBeInTheDocument();
    // Row actions stay siblings of the open control, never nested buttons.
    expect(container.querySelector('button button')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Prepare Sunday Setlist' }));
    expect(navigate).toHaveBeenCalledWith('setlist-edit', { id: '9' });
    await userEvent.click(screen.getByRole('button', { name: 'Play Sunday Setlist' }));
    expect(navigate).toHaveBeenCalledWith('setlist-play', { id: '9' });
  });

  it('keeps the public setlist surface read-only while adopting the Studio hierarchy', async () => {
    const navigate = vi.fn();
    render(<PublicSetlistsView navigate={navigate} />);

    const heading = await screen.findByRole('heading', { name: 'setlist.browseSetlists', level: 1 });
    expect(heading.closest('.studio-page')).toHaveClass('studio-setlists');
    expect(screen.getByText('Explore arrangements shared by the community.')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByRole('button', { name: /^Sunday Setlist/ })).toBeInTheDocument());
    // No edit/prepare/play affordances leak into the read-only shared list.
    expect(screen.queryByRole('button', { name: 'Prepare Sunday Setlist' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Duplicate Sunday Setlist' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Play Sunday Setlist' })).toBeNull();
  });

  it('keeps the ledger root, one prominent create action and the create callback', async () => {
    const navigate = vi.fn();
    apiCall.mockImplementation((method: string, path: string) => {
      if (method === 'POST' && path === '/api/setlists') return Promise.resolve({ id: 77 });
      return Promise.resolve({ setlists: [cloudSetlist], page: 1, totalPages: 1, total: 1, limit: 20 });
    });
    render(<SetlistsView navigate={navigate} />);

    const heading = await screen.findByRole('heading', { name: 'setlist.title', level: 1 });
    expect(heading.closest('.signature-setlists')).not.toBeNull();

    const create = screen.getByRole('button', { name: 'setlist.newSetlist' });
    expect(create).toHaveClass('sig-button--primary');
    await userEvent.click(create);

    await userEvent.type(screen.getByPlaceholderText('setlist.namePlaceholder'), 'Midweek');
    await userEvent.click(screen.getByRole('button', { name: 'setlist.create' }));

    await waitFor(() => expect(apiCall).toHaveBeenCalledWith('POST', '/api/setlists', { name: 'Midweek' }));
    expect(navigate).toHaveBeenCalledWith('setlist-edit', { id: '77' });
  });

  it('keeps search, date filtering, session state and pagination on the same requests', async () => {
    const navigate = vi.fn();
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    apiCall.mockImplementation(() =>
      Promise.resolve({ setlists: [cloudSetlist], page: 1, totalPages: 2, total: 2, limit: 20 }),
    );
    render(<SetlistsView navigate={navigate} />);
    await screen.findByRole('button', { name: /Past services/ });

    await userEvent.type(screen.getByPlaceholderText('setlist.searchPlaceholder'), 'sunday');
    await userEvent.click(screen.getByRole('button', { name: 'songs.search' }));
    expect(apiCall).toHaveBeenCalledWith('GET', '/api/setlists?q=sunday&page=1&limit=20');

    const dateToggle = screen.getByRole('button', { name: 'Date' });
    expect(dateToggle).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(dateToggle);
    expect(dateToggle).toHaveAttribute('aria-pressed', 'true');
    expect(sessionStorage.getItem('cv_setlists_show_dates')).toBe('true');

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-01' } });
    await userEvent.click(screen.getByRole('button', { name: 'songs.search' }));
    expect(apiCall).toHaveBeenCalledWith('GET', '/api/setlists?q=sunday&date_from=2026-11-01&page=1&limit=20');

    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(apiCall).toHaveBeenCalledWith('GET', '/api/setlists?date_from=2026-11-01&page=1&limit=20');

    await userEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(apiCall).toHaveBeenCalledWith('GET', '/api/setlists?date_from=2026-11-01&page=2&limit=20');
    scrollTo.mockRestore();
  });

  it('keeps the upcoming, draft and past grouping with its sorting and undated treatment', async () => {
    const navigate = vi.fn();
    const item = (id: number, name: string, event_date: string | null) => ({
      id,
      name,
      visibility: 'private',
      song_count: 2,
      event_date,
      username: 'owner',
    });
    apiCall.mockImplementation(() =>
      Promise.resolve({
        setlists: [
          item(1, 'Later service', '2099-01-20'),
          item(2, 'Sooner service', '2099-01-06'),
          item(3, 'Beta draft', null),
          item(4, 'Alpha draft', null),
          item(5, 'Recent past', '2020-05-03'),
          item(6, 'Older past', '2019-01-01'),
        ],
        page: 1,
        totalPages: 1,
        total: 6,
        limit: 20,
      }),
    );
    const { container } = render(<SetlistsView navigate={navigate} />);

    const upcoming = await screen.findByRole('heading', { name: /Up next/ });
    expect(upcoming).toHaveTextContent('2');
    expect(screen.getByRole('heading', { name: /Drafts/ })).toHaveTextContent('2');

    const labels = () =>
      screen.getAllByRole('button').filter((button) => button.matches('.sig-setlist-open')).map((button) => button.querySelector('.sig-setlist-title')?.textContent);
    expect(labels()).toEqual([
      'Sooner service',
      'Later service',
      'Alpha draft',
      'Beta draft',
    ]);
    // Undated setlists carry an explicit undated block instead of a date badge.
    expect(screen.getAllByText('Undated')).toHaveLength(2);
    expect(container.querySelector('button button')).toBeNull();

    const pastServices = screen.getByRole('button', { name: /Past services/ });
    expect(pastServices).toHaveTextContent('2');
    await userEvent.click(pastServices);
    expect(labels()).toEqual([
      'Sooner service',
      'Later service',
      'Alpha draft',
      'Beta draft',
      'Recent past',
      'Older past',
    ]);
  });

  it('keeps the empty state and its create action', async () => {
    apiCall.mockImplementation(() =>
      Promise.resolve({ setlists: [], page: 1, totalPages: 1, total: 0, limit: 20 }),
    );
    render(<SetlistsView navigate={vi.fn()} />);

    expect(await screen.findByText('setlist.noSetlists')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '+ Create your first setlist' }));
    expect(screen.getByPlaceholderText('setlist.namePlaceholder')).toBeInTheDocument();
  });

  it('keeps duplicate wired to the cloud duplicate endpoint', async () => {
    const navigate = vi.fn();
    apiCall.mockImplementation((method: string, path: string) => {
      if (method === 'POST' && path === '/api/setlists/9/duplicate') return Promise.resolve({ id: 12 });
      return Promise.resolve({
        setlists: [{ ...cloudSetlist, event_date: '2099-11-22' }],
        page: 1,
        totalPages: 1,
        total: 1,
        limit: 20,
      });
    });
    render(<SetlistsView navigate={navigate} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Duplicate Sunday Setlist' }));
    await waitFor(() =>
      expect(apiCall).toHaveBeenCalledWith('POST', '/api/setlists/9/duplicate', { name: 'Sunday Setlist Copy' }),
    );
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('setlist-edit', { id: '12' }));
  });

  it('keeps the public toolbar, date filter, owner and undated treatment', async () => {
    const navigate = vi.fn();
    apiCall.mockImplementation((_method: string, path: string) => {
      if (path.startsWith('/api/setlists/public')) {
        return Promise.resolve({
          setlists: [
            { id: 5, name: 'Rehearsal Night', visibility: 'public', song_count: 2, event_date: null, username: 'jaye' },
          ],
          page: 1,
          totalPages: 1,
          total: 1,
          limit: 20,
        });
      }
      return Promise.resolve({ setlists: [], page: 1, totalPages: 1, total: 0, limit: 20 });
    });
    render(<PublicSetlistsView navigate={navigate} />);

    const row = await screen.findByRole('button', { name: /^Rehearsal Night/ });
    expect(screen.getByText('@jaye')).toBeInTheDocument();
    expect(screen.getByText('Undated')).toBeInTheDocument();

    await userEvent.click(row);
    expect(navigate).toHaveBeenCalledWith('setlist-shared', { id: '5' });

    await userEvent.click(screen.getByRole('button', { name: 'Date' }));
    expect(sessionStorage.getItem('cv_publicsetlists_show_dates')).toBe('true');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-01' } });
    await waitFor(() =>
      expect(apiCall).toHaveBeenCalledWith('GET', '/api/setlists/public?date_from=2026-11-01&page=1&limit=20'),
    );
  });

  it('keeps the public empty state without a toolbar on an empty first page', async () => {
    apiCall.mockImplementation(() =>
      Promise.resolve({ setlists: [], page: 1, totalPages: 1, total: 0, limit: 20 }),
    );
    render(<PublicSetlistsView navigate={vi.fn()} />);

    expect(await screen.findByText('setlist.noPublicSetlists')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('setlist.searchPlaceholder')).toBeNull();
  });
});
