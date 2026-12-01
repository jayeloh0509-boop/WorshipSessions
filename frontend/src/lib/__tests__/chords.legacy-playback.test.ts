import { describe, expect, it } from 'vitest';
import { getSongKey, prepareForPersist, prepareSong, renderChordPro } from '../chords';

const renderedChords = (source: string, delta: number) => {
  const song = prepareSong(source, delta)!;
  const chords: string[] = [];
  song.mapChordLyricsPairs((pair) => {
    if (pair.chords) chords.push(pair.chords);
    return pair;
  });
  return chords;
};

describe('legacy chart playback', () => {
  it('transposes the Come and Behold intro with its verse and slash bass', () => {
    const source = 'Intro\n[| Bb / / / | Bb / / / | Fsus F/ / | Dm7 / / / |]\n\nVerse 1\n[Fmaj7/A]Sing';
    expect(getSongKey(source, 2)).toBe('C');
    expect(renderedChords(source, 2)).toEqual(['C', 'C', 'Gsus', 'G', 'Em7', 'Gmaj7/B']);
    const chart = document.createElement('div');
    chart.innerHTML = renderChordPro(source, 2);
    expect(chart.querySelectorAll('.instrumental-measure')).toHaveLength(4);
    expect(chart.querySelector('.row-instrumental')?.textContent?.match(/\//g)).toHaveLength(11);
    expect(prepareForPersist(source)).toContain('Fsus F/ /');
  });

  it('uses the same inferred starting note as the rendered In Your Freedom progression', () => {
    const source = 'Intro\n[G A Bm D/F#]\n\nVerse 1\n[G]Sing';
    expect(getSongKey(source, 5)).toBe('C');
    expect(renderedChords(source, 5)).toEqual(['C', 'D', 'Em', 'G/B', 'C']);
  });

  it('moves double accidentals, slash basses and legacy suffixes without changing the written source', () => {
    const source = '{key: A}\n[| Dmaj9 | Aadd2/C## | F##m11 A | D(##4) | F#7sus | (play twice)]';
    expect(renderedChords(source, 2)).toEqual(['Emaj9', 'Badd2/E', 'Am11', 'B', 'E(##4)', 'G#7sus']);
    const chart = document.createElement('div');
    chart.innerHTML = renderChordPro(source, 2);
    expect(chart.textContent).toContain('(play twice)');
    expect(prepareForPersist(source)).toContain('Aadd2/C##');
  });

  it('keeps bracketed cues and ambiguous slash notation literal', () => {
    const source = '{key: C}\n[| C/ |]\n[| C/D/E F |]\n[Go Soft]\n[C]Sing';
    expect(renderedChords(source, 2)).toEqual(['| C/ |', '| C/D/E F |', 'Go Soft', 'D']);
  });

  it('handles spaced chord qualities, 6/9 extensions and backslash beat markers', () => {
    const source = '{key: F}\nIntro\n[| F(add 4) \\ | Bb6/9/D \\ | F/C \\ |]';
    const chart = document.createElement('div');
    chart.innerHTML = renderChordPro(source, 2);
    expect(renderedChords(source, 2)).toEqual(['G(add 4)', 'C6/9/E', 'G/D']);
    expect(chart.querySelector('.row-instrumental')?.textContent?.match(/\\/g)).toHaveLength(3);
  });
});
