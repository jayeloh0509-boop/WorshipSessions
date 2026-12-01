import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SongRequestsView } from '../SongRequestsView';

const mockApiCall = vi.fn();
const authState = vi.hoisted(() => ({ isAdmin: false }));

vi.mock('../../hooks/useApi', () => ({ useApi: () => mockApiCall }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ isAdmin: authState.isAdmin }) }));

const memberPage = {
  requests: [
    {
      id: 7,
      title: 'Morning Song',
      artist: 'Acoustic release',
      notes: 'Lower key please',
      status: 'pending',
      song_id: null,
      song_title: null,
    },
  ],
  page: 1,
  totalPages: 1,
};

describe('SongRequestsView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.isAdmin = false;
    mockApiCall.mockImplementation((method: string) => {
      if (method === 'GET') return Promise.resolve(memberPage);
      return Promise.resolve({ id: 8 });
    });
  });

  it('lets a member request a song with a title and optional details', async () => {
    render(<SongRequestsView navigate={vi.fn()} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Request a song' })).toBeInTheDocument();
    await screen.findByText('Morning Song');
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText('Acoustic release')).toBeInTheDocument();

    const submit = screen.getByRole('button', { name: 'Send request' });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Song title'), { target: { value: 'Evening Song' } });
    fireEvent.change(screen.getByLabelText('Artist or version (optional)'), { target: { value: 'Studio' } });
    fireEvent.change(screen.getByLabelText('Notes (optional)'), { target: { value: 'Capo 2' } });
    expect(submit).toBeEnabled();

    fireEvent.click(submit);
    await waitFor(() =>
      expect(mockApiCall).toHaveBeenCalledWith('POST', '/api/song-requests', {
        title: 'Evening Song',
        artist: 'Studio',
        notes: 'Capo 2',
      }),
    );
    expect(await screen.findByText('Request sent. You can track it below.')).toBeInTheDocument();
  });

  it('shows the staff queue instead of the request form for an owner', async () => {
    authState.isAdmin = true;
    const navigate = vi.fn();
    render(<SongRequestsView navigate={navigate} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Song request queue' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Song title')).not.toBeInTheDocument();
    await waitFor(() => expect(mockApiCall).toHaveBeenCalledWith('GET', '/api/admin/song-requests?page=1'));
    expect(screen.getByRole('button', { name: 'Link a public chart' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Decline$/ })).toBeInTheDocument();
  });

  it('reports a rejected request instead of clearing the form', async () => {
    mockApiCall.mockImplementation((method: string) => {
      if (method === 'GET') return Promise.resolve(memberPage);
      return Promise.reject(new Error('Song title is required.'));
    });
    render(<SongRequestsView navigate={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Song title'), { target: { value: 'Rejected Song' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Song title is required.');
    expect(screen.getByLabelText('Song title')).toHaveValue('Rejected Song');
  });

  it('explains a missing fulfillment chart and only offers staff a replacement action', async () => {
    mockApiCall.mockResolvedValue({
      ...memberPage,
      requests: [{ ...memberPage.requests[0], status: 'fulfilled', song_id: null }],
    });
    const { unmount } = render(<SongRequestsView navigate={vi.fn()} />);
    expect(await screen.findByText('Chart no longer available.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Link a replacement chart' })).not.toBeInTheDocument();
    unmount();

    authState.isAdmin = true;
    render(<SongRequestsView navigate={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Link a replacement chart' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument();
  });
});
