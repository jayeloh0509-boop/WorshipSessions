import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SharedSetlistView } from '../SharedSetlistView';

const api = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useApi', () => ({ useApi: () => api }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => vi.fn() }));
vi.mock('../../context/I18nContext', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const fixture = {
  id: 42, name: 'Sunday rehearsal', visibility: 'public', event_date: '2026-12-13',
  entries: [
    { entry_id: 1, title: 'Opening song', content: '{key: C}\nVerse 1\n[C]Sing together', transpose: 2 },
    { entry_id: 2, title: 'Second song', content: '{key: G}\nChorus\n[G]Keep singing', transpose: 0 },
    { entry_id: 3, title: '[Private Song]', content: '{key: A}\n[A]Private test text', is_private_placeholder: true, transpose: 0 },
  ],
};

beforeEach(() => { api.mockReset(); });

describe('read-only shared setlist', () => {
  it('opens the first song and lets readers follow the order or jump directly', async () => {
    api.mockResolvedValue(fixture);
    render(<SharedSetlistView setlistId="42" onBack={vi.fn()} />);
    await screen.findByRole('heading', { name: 'Sunday rehearsal' });
    const order = within(screen.getByRole('list', { name: 'Song order' }));
    expect(order.getAllByRole('button').map(b => b.textContent)).toEqual(['1Opening songD', '2Second songG', '3[Private Song]']);
    expect(order.getByRole('button', { name: /Opening song/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: /Previous/ })).toBeDisabled();
    expect(document.querySelector('#shared-setlist-chart .chord:not(:empty)')).toHaveTextContent('D');
    fireEvent.click(screen.getByRole('button', { name: 'Lyrics' }));
    expect(screen.getByRole('button', { name: 'Lyrics' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('#shared-setlist-chart')?.closest('.shared-setlist-lyrics-only')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getByRole('heading', { name: 'Second song' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lyrics' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(order.getByRole('button', { name: '[Private Song]' }));
    expect(screen.getByText('This chart is unavailable in the shared view.')).toBeInTheDocument();
    expect(screen.queryByText('Private test text')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Next/ })).toBeDisabled();
    expect(api.mock.calls).toEqual([['GET', '/api/setlists/public/42']]);
  });

  it('adjusts the chart locally and opens the player on the selected song', async () => {
    api.mockResolvedValue(fixture);
    const openPlayer = vi.fn();
    render(<SharedSetlistView setlistId="42" onBack={vi.fn()} onOpenPlayer={openPlayer} />);
    await screen.findByRole('heading', { name: 'Opening song' });
    const chord = () => document.querySelector('#shared-setlist-chart .chord:not(:empty)');
    const scale = () => document.querySelector<HTMLElement>('.shared-setlist-chart > div')?.style.getPropertyValue('--font-scale');
    const baseScale = scale();
    fireEvent.click(screen.getByText(/Chart controls/));
    fireEvent.click(screen.getByRole('button', { name: 'Increase text size' }));
    expect(scale()).not.toEqual(baseScale);
    fireEvent.click(screen.getByRole('button', { name: 'Transpose up a semitone' }));
    expect(chord()?.textContent).toMatch(/^(D♯|D#|E♭|Eb)$/);
    fireEvent.click(screen.getByRole('button', { name: 'Nashville numbers' }));
    expect(chord()).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'Nashville numbers' }));
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(chord()).toHaveTextContent('G');
    fireEvent.click(screen.getByRole('button', { name: 'Open full player' }));
    expect(openPlayer).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole('button', { name: /Previous/ }));
    expect(chord()?.textContent).toMatch(/^(D♯|D#|E♭|Eb)$/);
    fireEvent.click(screen.getByRole('button', { name: 'Reset key' }));
    expect(chord()).toHaveTextContent(/^D$/);
    fireEvent.click(screen.getByRole('button', { name: 'Reset size' }));
    expect(scale()).toEqual(baseScale);
    expect(api.mock.calls).toEqual([['GET', '/api/setlists/public/42']]);
  });

  it('does not fall back to the editor or private setlist endpoint on a 404', async () => {
    api.mockRejectedValue(new Error('Setlist not found'));
    render(<SharedSetlistView setlistId="42" onBack={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: 'Setlist unavailable' })).toBeInTheDocument();
    expect(api.mock.calls).toEqual([['GET', '/api/setlists/public/42']]);
  });
});
