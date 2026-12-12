import { describe, it, expect } from 'vitest';
import { splitSongTitle, looksLikeArrangement } from '../songTitle';

describe('splitSongTitle', () => {
  it('lifts a parenthesised arrangement qualifier', () => {
    const parts = splitSongTitle('When the Morning Finds Us Still Singing (Rehearsal Arrangement)');
    expect(parts.title).toBe('When the Morning Finds Us Still Singing');
    expect(parts.arrangement).toBe('Rehearsal Arrangement');
    expect(parts.verbatim).toBe(false);
  });

  it('lifts a bracketed version qualifier', () => {
    const parts = splitSongTitle('Amazing Grace [Live Version]');
    expect(parts.title).toBe('Amazing Grace');
    expect(parts.arrangement).toBe('Live Version');
  });

  it('lifts an em-dash qualifier', () => {
    const parts = splitSongTitle('Mercy Like Rain — Acoustic');
    expect(parts.title).toBe('Mercy Like Rain');
    expect(parts.arrangement).toBe('Acoustic');
  });

  it('keeps ordinary titles verbatim', () => {
    const parts = splitSongTitle('How Great Thou Art (Hold the Sound)');
    expect(parts.title).toBe('How Great Thou Art (Hold the Sound)');
    expect(parts.arrangement).toBeNull();
    expect(parts.verbatim).toBe(true);
  });

  it('keeps a title whose parenthetical is part of the name', () => {
    const parts = splitSongTitle('Sing (A Song for Everyone)');
    expect(parts.verbatim).toBe(true);
  });

  it.each(['Song (Live Version]', 'Song — Live Version)', 'Sing (A Chorus for Everyone)', 'Song  Name'])(
    'keeps uncertain or malformed title %s verbatim',
    (title) => expect(splitSongTitle(title)).toEqual({ title, arrangement: null, verbatim: true }),
  );

  it('never lifts a key or tempo phrase', () => {
    expect(looksLikeArrangement('Key of D')).toBe(false);
    expect(looksLikeArrangement('72 BPM')).toBe(false);
    expect(looksLikeArrangement('In G')).toBe(false);
  });

  it('does not split when there is no base title', () => {
    const parts = splitSongTitle('(Live)');
    expect(parts.title).toBe('(Live)');
    expect(parts.verbatim).toBe(true);
  });

  it('handles empty and whitespace titles', () => {
    expect(splitSongTitle('')).toEqual({ title: '', arrangement: null, verbatim: true });
    expect(splitSongTitle('   ').verbatim).toBe(true);
  });

  it('rejects implausibly long qualifiers', () => {
    const long = `(${Array.from({ length: 12 }, (_, i) => `arrangement${i}`).join(' ')})`;
    expect(splitSongTitle(`Song ${long}`).verbatim).toBe(true);
  });
});
