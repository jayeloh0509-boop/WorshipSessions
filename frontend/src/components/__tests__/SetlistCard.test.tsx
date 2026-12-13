import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SetlistCard } from '../SetlistCard';

vi.mock('../../context/I18nContext', () => ({
  useI18n: () => ({ t: (_key: string, fallback?: string) => fallback || _key }),
}));

const setlist = {
  id: 4,
  name: 'Sunday Morning',
  song_count: 5,
  visibility: 'private',
  event_date: '2026-08-16',
  updated_at: undefined,
  username: 'jaye',
};

describe('SetlistCard preparation row', () => {
  it('separates preparation from playback and exposes the setlist identity', () => {
    render(<SetlistCard setlist={setlist} onClick={vi.fn()} onPrepare={vi.fn()} onPlay={vi.fn()} />);

    expect(screen.getByRole('button', { name: /^Sunday Morning/ })).toBeInTheDocument();
    expect(screen.getByText(/5 songs/)).toBeInTheDocument();
    // The date badge renders the month and day for the scheduled service.
    expect(screen.getByText('AUG')).toBeInTheDocument();
    expect(screen.getByText('16')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Prepare Sunday Morning' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play Sunday Morning' })).toBeInTheDocument();
  });

  it('offers a separate duplicate action', () => {
    const onDuplicate = vi.fn();
    render(<SetlistCard setlist={setlist} onClick={vi.fn()} onDuplicate={onDuplicate} />);

    screen.getByRole('button', { name: 'Duplicate Sunday Morning' }).click();
    expect(onDuplicate).toHaveBeenCalledOnce();
  });

  it('opens the setlist from the row control', async () => {
    const onClick = vi.fn();
    render(<SetlistCard setlist={setlist} onClick={onClick} onPrepare={vi.fn()} onPlay={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: /^Sunday Morning/ }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('gives undated setlists an explicit undated block and keeps playback gated on songs', () => {
    const { container } = render(
      <SetlistCard
        setlist={{ ...setlist, event_date: null, song_count: 0, updated_at: '2026-08-01T10:00:00Z' }}
        onClick={vi.fn()}
        onPrepare={vi.fn()}
        onDuplicate={vi.fn()}
        onPlay={vi.fn()}
      />,
    );

    expect(container.querySelector('.sig-setlist-row--undated')).not.toBeNull();
    expect(screen.getByText('Undated')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Sunday Morning/ })).toHaveAccessibleDescription('No service date');
    expect(screen.getByText(/0 songs/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Prepare Sunday Morning' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Duplicate Sunday Morning' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play Sunday Morning' })).toBeNull();
    // Row actions stay siblings of the open control, never nested buttons.
    expect(container.querySelector('button button')).toBeNull();
  });

  it('marks public setlists in the subdued metadata line', () => {
    render(
      <SetlistCard
        setlist={{ ...setlist, visibility: 'public', event_date: null }}
        onClick={vi.fn()}
        showUsername
      />,
    );

    expect(screen.getByText('@jaye')).toBeInTheDocument();
    expect(screen.getByText('Public', { exact: true })).toBeVisible();
    expect(screen.getByRole('button', { name: /^Sunday Morning/ })).toHaveAccessibleName(/Public/);
  });
});
