import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutDenseChordWords } from '../chordWordLayout';

function fixture(right = 200) {
  const root = document.createElement('div');
  const row = document.createElement('div');
  row.className = 'row';
  root.append(row);
  const rect = (left: number, width: number) => new DOMRect(left, 0, width, 10);
  row.getBoundingClientRect = () => rect(0, right);
  const sizes = [[36, 8], [8, 24], [36, 8]];
  const columns = sizes.map(() => {
    const column = document.createElement('span');
    column.className = 'column';
    column.innerHTML = '<span class="chord">C</span><span class="lyrics">word</span>';
    row.append(column);
    return column;
  });
  const compact = (column: Element) => column.classList.contains('column-lyric-width');
  let selected: Node;
  vi.spyOn(document, 'createRange').mockImplementation(() => ({
    selectNodeContents(node: Node) { selected = node; },
    getBoundingClientRect() {
      const index = columns.indexOf(selected.parentElement!);
      const left = sizes.slice(0, index).reduce((x, [chord, lyric], i) =>
        x + (compact(columns[i]) ? lyric : Math.max(chord, lyric)) + 4, 0);
      const isChord = selected === columns[index].firstElementChild;
      return rect(left, sizes[index][isChord ? 0 : 1]);
    },
  }) as Range);
  return { root, widths: () => columns.map(compact) };
}

afterEach(() => vi.restoreAllMocks());

describe('per-column chord spacing', () => {
  it('widens the colliding chord but leaves an unrelated chord compact', () => {
    const { root, widths } = fixture();
    layoutDenseChordWords(root);
    expect(widths()).toEqual([false, false, true]);
    layoutDenseChordWords(root);
    expect(widths()).toEqual([false, false, true]);
  });

  it('restores a compact chord at the right edge when its ink would overflow', () => {
    const { root, widths } = fixture(100);
    layoutDenseChordWords(root);
    expect(widths()).toEqual([false, false, false]);
  });
});
