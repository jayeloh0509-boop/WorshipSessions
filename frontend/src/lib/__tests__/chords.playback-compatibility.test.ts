import { describe, expect, it } from 'vitest';
import { getSongKey, prepareSong, renderChordPro } from '../chords';
import { getTransposeForKeyTarget, normalizeTransposeOffset } from '../keys';

function chords(source: string) {
  const output: string[] = [];
  prepareSong(source, 2)?.mapChordLyricsPairs((pair) => {
    if (pair.chords) output.push(pair.chords);
    return pair;
  });
  return output;
}

describe('playback compatibility', () => {
  it.each(['{key: d}', '  {key: d}', '{key : d}'])('honors the declared tonic in %s', (directive) => {
    const source = `${directive}\n[G]Sing`;
    expect(getSongKey(source, 2)).toBe('E');
    expect(chords(source)).toEqual(['A']);
  });

  it('recognizes a minor-major chord without treating a cue as a tonic', () => {
    const source = '[Amen]\n[EmMaj7]Sing [A]here';
    expect(getSongKey(source, 2)).toBe('F#m');
    expect(chords(source)).toContain('F#mMaj7');
  });

  it('preserves the verse chord positions when a bare legacy outro is expanded', () => {
    const source = 'Verse\nC  D\nSing now\n\nOutro\n| E## / / |';
    const chart = document.createElement('div');
    chart.innerHTML = renderChordPro(source, 2);
    expect(chords(source)).toEqual(['D', 'E', 'G#']);
    expect(getSongKey(source, 2)).toBe('D');
    expect([...chart.querySelectorAll('.lyrics')].map((e) => e.textContent).join(' ')).toMatch(/Sin\s*g now/);
  });

  it('moves both notes of a spaced-suffix slash chord', () => {
    expect(chords('{key: F}\nIntro\n[| F(add 4)/C / / | Bb / / |]')).toEqual(['G(add 4)/D', 'C']);
  });

  it('preserves each hold during N.C. without introducing a chord', () => {
    const source = '{key: C}\nIntro\n[| C \\ | N.C. \\ \\ | G \\ |]';
    const chart = document.createElement('div');
    chart.innerHTML = renderChordPro(source, 2);
    expect(chords(source)).toEqual(['D', 'A']);
    expect(chart.textContent).toContain('N.C.');
    expect(chart.textContent?.match(/\\/g)).toHaveLength(4);
  });

  it('preserves saved octave offsets on no-op edits while still bounding repeated key changes', () => {
    expect(getTransposeForKeyTarget(12, 'C', 'C')).toBe(12);
    expect(getTransposeForKeyTarget(-12, 'C#', 'Db')).toBe(-12);
    expect(normalizeTransposeOffset(-12)).toBe(-12);
    expect(normalizeTransposeOffset(12)).toBe(12);
    expect(getTransposeForKeyTarget(10, 'C', 'E')).toBe(2);
  });
});
