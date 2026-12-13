import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SetlistEntryCard } from '../SetlistEntryCard';
import type { SetlistEntry } from '../../types';

const entry: SetlistEntry = {
  entry_id: 11,
  song_id: 7,
  title: 'Goodness of God',
  artist: 'Bethel Music',
  content: '{key: G}\n[G]I love You Lord',
  content_override: null,
  performance_key: 'Ab',
  song_notes: 'Keys intro. Drums enter verse 2.',
  transition_notes: 'Hold the final pad into prayer.',
  transpose: 1,
  nashville: 0,
  font: null,
  two_col: null,
  bpm: 63,
  youtube_url: null,
  language: 'en',
};

describe('SetlistEntryCard preparation', () => {
  it('offers accessible move controls with boundary protection', () => {
    const onMove = vi.fn();
    render(
      <SetlistEntryCard
        entry={entry}
        idx={0}
        totalEntries={2}
        isEditable
        isLocal={false}
        onRemove={vi.fn()}
        onMove={onMove}
        onTranspose={vi.fn()}
        onClick={vi.fn()}
        onSavePreparation={vi.fn().mockResolvedValue(undefined)}
        t={(key) => key}
      />,
    );

    expect(screen.queryByRole('button', { name: /move goodness of god up/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /remove goodness of god/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Prepare Goodness of God' }));
    expect(screen.getByRole('button', { name: /move goodness of god up/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /remove goodness of god/i })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /move goodness of god down/i }));
    expect(onMove).toHaveBeenCalledWith(0, 1);
  });
  it('discards fields and checklist on Cancel and keeps progress based on saved values', () => {
    const onSavePreparation = vi.fn();
    render(<SetlistEntryCard entry={entry} idx={0} totalEntries={2} isEditable isLocal={false}
      onRemove={vi.fn()} onMove={vi.fn()} onTranspose={vi.fn()} onClick={vi.fn()}
      onSavePreparation={onSavePreparation} t={(key) => key} />);
    fireEvent.click(screen.getByTitle(/prepare song/i));
    fireEvent.change(screen.getByLabelText(/performance key/i), { target: { value: 'F#' } });
    fireEvent.change(screen.getByLabelText(/^song notes/i), { target: { value: 'Unsaved intro' } });
    fireEvent.change(screen.getByLabelText(/transition after this song/i), { target: { value: 'Unsaved transition' } });
    fireEvent.click(screen.getByLabelText(/arrangement confirmed/i));
    expect(screen.getByText('0/4 ready')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(screen.getByText('0/4 ready')).toBeInTheDocument();
    fireEvent.click(screen.getByTitle(/prepare song/i));
    expect(screen.getByLabelText(/performance key/i)).toHaveValue('Ab');
    expect(screen.getByLabelText(/^song notes/i)).toHaveValue(entry.song_notes);
    expect(screen.getByLabelText(/transition after this song/i)).toHaveValue(entry.transition_notes);
    expect(screen.getByLabelText(/arrangement confirmed/i)).not.toBeChecked();
    expect(onSavePreparation).not.toHaveBeenCalled();
  });

  it('also discards drafts when the PREP toggle closes the panel', () => {
    render(<SetlistEntryCard entry={entry} idx={0} totalEntries={2} isEditable isLocal={false}
      onRemove={vi.fn()} onMove={vi.fn()} onTranspose={vi.fn()} onClick={vi.fn()}
      onSavePreparation={vi.fn()} t={(key) => key} />);
    fireEvent.click(screen.getByTitle(/prepare song/i));
    fireEvent.change(screen.getByLabelText(/performance key/i), { target: { value: 'F#' } });
    fireEvent.click(screen.getByTitle(/prepare song/i));
    fireEvent.click(screen.getByTitle(/prepare song/i));
    expect(screen.getByLabelText(/performance key/i)).toHaveValue('Ab');
  });

  it('shows saved preparation details and submits edits', async () => {
    const onSavePreparation = vi.fn().mockResolvedValue(undefined);
    render(
      <SetlistEntryCard
        entry={entry}
        idx={0}
        totalEntries={2}
        isEditable
        isLocal={false}
        onRemove={vi.fn()}
        onMove={vi.fn()}
        onTranspose={vi.fn()}
        onClick={vi.fn()}
        onSavePreparation={onSavePreparation}
        t={(key) => key}
      />,
    );

    expect(screen.getByLabelText('Key Ab')).toBeVisible();
    expect(screen.getByText('0/4 ready')).toBeVisible();
    expect(screen.queryByText(/Keys intro/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle(/prepare song/i));
    expect(screen.getByText(/Keys intro/i, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(/Hold the final pad/i, { selector: 'span' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/performance key/i), { target: { value: 'Bb' } });
    fireEvent.change(screen.getByLabelText(/^song notes/i), { target: { value: 'Acoustic intro' } });
    fireEvent.click(screen.getByRole('button', { name: /save preparation/i }));

    await waitFor(() =>
      expect(onSavePreparation).toHaveBeenCalledWith(11, 0, {
        performance_key: 'Bb',
        song_notes: 'Acoustic intro',
        transition_notes: 'Hold the final pad into prayer.',
        arrangement_confirmed: false,
        key_confirmed: false,
        transition_rehearsed: false,
        chart_verified: false,
      }),
    );
  });
});
