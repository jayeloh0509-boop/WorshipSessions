// Place only colliding intra-word chord labels farther to the right. A small
// guide points back to the exact lyric anchor; the lyrics themselves never move.
const SVG = 'http://www.w3.org/2000/svg';
const LABEL_GUTTER = 2;
const GUIDE_HEIGHT = 8;

export function layoutDenseChordWords(root: ParentNode) {
  const range = document.createRange();
  if (typeof range.getBoundingClientRect !== 'function') return;
  const width = (element: Element) => {
    range.selectNodeContents(element);
    return range.getBoundingClientRect().width;
  };
  const words = [...root.querySelectorAll<HTMLElement>('.lyric-word')];
  const restore = (column: HTMLElement) => {
    column.classList.remove('column-lyric-width');
  };
  root.querySelectorAll<HTMLElement>('.column-lyric-width').forEach(restore);
  for (const word of words) {
    word.classList.remove('lyric-word-dense');
    word.style.removeProperty('--chord-word-tail');
    word.style.removeProperty('--chord-guide-top');
    word.querySelector('.chord-anchor-guides')?.remove();
    for (const column of word.querySelectorAll<HTMLElement>('.column')) {
      column.style.removeProperty('--lyric-fragment-width');
      column.style.removeProperty('--chord-label-offset');
    }
  }

  // Batch reads before writes so a full chart causes only one layout pass.
  const layouts = words.flatMap((word) => {
    const columns = [...word.querySelectorAll<HTMLElement>('.column')];
    if (columns.filter((column) => column.firstElementChild?.textContent?.trim()).length < 2) return [];
    let lyricEnd = 0;
    let chordEnd = -LABEL_GUTTER;
    const fragments = columns.map((column) => {
      const [chord, lyric] = column.children;
      const anchor = lyricEnd;
      const lyricWidth = width(lyric);
      lyricEnd += lyricWidth;
      const active = Boolean(chord.textContent?.trim());
      const start = active ? Math.max(anchor, chordEnd + LABEL_GUTTER) : anchor;
      if (active) chordEnd = start + width(chord);
      return { column, anchor, start, lyricWidth };
    });
    if (!fragments.some(({ start, anchor }) => start - anchor > 0.25)) return [];
    const guideTop = columns[0].children[0].getBoundingClientRect().height;
    return [{ word, fragments, guideTop, tail: Math.max(0, chordEnd - lyricEnd) }];
  });

  for (const { word, fragments, tail, guideTop } of layouts) {
    word.classList.add('lyric-word-dense');
    word.style.setProperty('--chord-word-tail', `${tail}px`);
    word.style.setProperty('--chord-guide-top', `${guideTop}px`);
    const guides = document.createElementNS(SVG, 'svg');
    guides.classList.add('chord-anchor-guides');
    guides.setAttribute('aria-hidden', 'true');
    for (const { column, anchor, start, lyricWidth } of fragments) {
      column.style.setProperty('--lyric-fragment-width', `${lyricWidth}px`);
      column.style.setProperty('--chord-label-offset', `${start - anchor}px`);
      if (start - anchor <= 0.25) continue;
      const line = document.createElementNS(SVG, 'line');
      line.setAttribute('x1', String(start + 0.5));
      line.setAttribute('y1', '0');
      line.setAttribute('x2', String(anchor + 0.5));
      line.setAttribute('y2', String(GUIDE_HEIGHT - 1));
      guides.append(line);
    }
    word.append(guides);
  }

  // Allow a longer chord to hang over the next lyric word. Wrap at the
  // natural lyric width, then keep that layout only where the actual labels
  // have room. Dense rows retain the original spacing and syllable guides.
  const compactRows = [...root.querySelectorAll<HTMLElement>('.row:not(.row-instrumental, .section-row)')]
    .filter((row) => !row.querySelector('[data-bar]'))
    .flatMap((row) => {
      const labels: Element[] = [];
      const updates = [...row.querySelectorAll<HTMLElement>('.column')].flatMap((column) => {
        const [chord, lyric] = column.children;
        if (!chord.textContent?.trim()) return [];
        labels.push(chord);
        if (!lyric.textContent?.trim() || column.closest('.lyric-word-dense')) return [];
        const lyricWidth = width(lyric);
        return width(chord) > lyricWidth + 0.25 ? [column] : [];
      });
      return updates.length ? [{ row, labels, updates }] : [];
    });

  for (const { updates } of compactRows) {
    for (const column of updates) {
      column.classList.add('column-lyric-width');
    }
  }

  const unsafeRows = compactRows.filter(({ row, labels }) => {
    const { right } = row.getBoundingClientRect();
    let previous: { top: number; right: number } | undefined;
    return labels.some((label) => {
      range.selectNodeContents(label);
      const ink = range.getBoundingClientRect();
      const top = label.getBoundingClientRect().top;
      const collision = previous && Math.abs(previous.top - top) <= 1 && previous.right > ink.left - LABEL_GUTTER;
      previous = { top, right: ink.right };
      return ink.right > right + 0.5 || collision;
    });
  });

  for (const { updates } of unsafeRows) {
    updates.forEach(restore);
  }
}
