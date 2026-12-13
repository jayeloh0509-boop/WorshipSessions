import { StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { HighlightStyle } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { isSectionLabel } from './chords';

const chordProParser = StreamLanguage.define({
  token(stream) {
    if (stream.sol() && isSectionLabel(stream.string)) { stream.skipToEnd(); return 'heading'; }
    // Chord in brackets: [Am7], [G/B]
    if (stream.match(/\[[^\]]*\]/)) return 'keyword';
    // Section directives: {verse}, {chorus}, {bridge}, {start_of_chorus}, etc.
    if (stream.match(/\{(start_of_|end_of_)?(verse|chorus|bridge|tab|grid|intro|outro)[^}]*\}/i)) return 'heading';
    // Metadata directives: {title:}, {artist:}, {key:}, {tempo:}, {capo:}, etc.
    if (stream.match(/\{[^}]*\}/)) return 'meta';
    // Comment lines starting with #
    if (stream.sol() && stream.match(/#.*/)) return 'comment';
    // Skip to next token
    stream.next();
    return null;
  },
});

// --chord (#e6a530) = amber for chords (matches existing chord rendering)
// --accent-alt (#7a9bb5) = steel blue for section directives
const chordProHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--studio-source-chord, var(--chord))' },
  { tag: tags.heading, color: 'var(--studio-source-heading, var(--accent-alt))', fontWeight: 'bold' },
  { tag: tags.meta, color: 'var(--studio-source-meta, var(--muted))' },
  { tag: tags.comment, color: 'var(--muted)', fontStyle: 'italic' },
]);

export const chordProLanguage = chordProParser;
export const chordProHighlightStyle = syntaxHighlighting(chordProHighlight);
