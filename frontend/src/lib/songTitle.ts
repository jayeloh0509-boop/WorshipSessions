/**
 * Song title presentation helpers.
 *
 * Stored titles are never modified. These helpers only derive a display
 * arrangement for the interface: a long title keeps its base name in the
 * prominent slot, and a qualifier that names an arrangement, version or
 * take moves to a smaller line beside it.
 */

const ARRANGEMENT_WORDS = [
  'acoustic',
  'arrangement',
  'arr',
  'choir',

  'concert',
  'edit',
  'instrumental',

  'live',
  'mix',
  'piano',
  'rehearsal',
  'remix',
  'reprise',
  'session',
  'studio',
  'take',
  'unison',
  'version',
  'vocal',
];

/** Qualifiers we never lift out of a title, even though they contain a word above. */
const NEVER_LIFT = /^(\d+\s*)?(bpm|tempo|key|in\s+[a-g])/i;

export interface SongTitleParts {
  /** The prominent part of the title. */
  title: string;
  /** The qualifier lifted out of the title, or null when nothing was lifted. */
  arrangement: string | null;
  /** True when the stored title was left exactly as it is. */
  verbatim: boolean;
}

function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * Returns true when the phrase reads as an arrangement, version or take
 * qualifier rather than part of the song's name.
 */
export function looksLikeArrangement(phrase: string): boolean {
  const text = normalize(phrase).toLowerCase();
  if (!text || text.length > 48) return false;
  if (NEVER_LIFT.test(text)) return false;
  // Only a whole conventional label is reliable enough to change hierarchy.
  // A mention of “live” or “piano” inside a title is not arrangement metadata.
  const qualifier = text.replace(/\.$/, '');
  if (ARRANGEMENT_WORDS.includes(qualifier)) return true;
  const compound = qualifier.match(/^(.+) (arrangement|version|edit|mix|reprise|session|take)(?: \d+)?$/);
  return Boolean(compound && ARRANGEMENT_WORDS.includes(compound[1]));
}

/**
 * Splits a trailing parenthesised, bracketed or em-dash qualifier off a
 * stored title. Only qualifiers that name an arrangement, version or take
 * are lifted; anything else stays in the title untouched.
 */
export function splitSongTitle(storedTitle: string): SongTitleParts {
  const title = normalize(storedTitle ?? '');
  if (!title) return { title: '', arrangement: null, verbatim: true };

  const bracketed = title.match(/^(.*?)\s*(?:\(([^()[\]]+)\)|\[([^()[\]]+)\])$/);
  if (bracketed) {
    const [, head, parenthetical, square] = bracketed;
    const tail = parenthetical ?? square;
    if (head.trim() && looksLikeArrangement(tail)) {
      return { title: head.trim(), arrangement: tail.trim(), verbatim: false };
    }
  }

  const dashed = title.match(/^(.*?)\s+[\u2014-]\s+([^()[\]]+)$/);
  if (dashed) {
    const [, head, tail] = dashed;
    if (head.trim() && looksLikeArrangement(tail)) {
      return { title: head.trim(), arrangement: tail.trim(), verbatim: false };
    }
  }

  return { title: storedTitle, arrangement: null, verbatim: true };
}
