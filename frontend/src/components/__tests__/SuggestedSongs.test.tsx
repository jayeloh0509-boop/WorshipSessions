import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SuggestedSongs } from '../SuggestedSongs';

const api = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useApi', () => ({ useApi: () => api }));

describe('Suggested songs', () => {
  beforeEach(() => api.mockReset());

  it('shows why the song was suggested and opens it', async () => {
    api.mockResolvedValue({ songs: [{ id: 8, title: 'Next song', artist: 'Fixture band', key: 'G', reason: 'setlist' }] });
    const open = vi.fn();
    render(<SuggestedSongs songId={7} onOpen={open} />);
    fireEvent.click(await screen.findByRole('button', { name: /Next song/ }));
    expect(open).toHaveBeenCalledWith(8);
    expect(api).toHaveBeenCalledWith('GET', '/api/songs/7/suggestions');
    expect(screen.getByText(/Used together in a public setlist/)).toBeInTheDocument();
  });

  it('does not show a stale response after changing the selected song', async () => {
    let resolveFirst!: (value: unknown) => void;
    api.mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }));
    api.mockResolvedValueOnce({ songs: [{ id: 10, title: 'Current suggestion', artist: '', key: 'F', reason: 'artist' }] });
    const open = vi.fn();
    const { rerender } = render(<SuggestedSongs key={7} songId={7} onOpen={open} />);
    rerender(<SuggestedSongs key={8} songId={8} onOpen={open} />);
    await screen.findByRole('button', { name: /Current suggestion/ });
    resolveFirst({ songs: [{ id: 9, title: 'Stale suggestion', reason: 'setlist' }] });
    await Promise.resolve();
    expect(screen.queryByRole('button', { name: /Stale suggestion/ })).not.toBeInTheDocument();
  });
});
