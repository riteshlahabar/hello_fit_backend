/** Splitting names and labels into lines and script runs, away from the PDF
 * library so it can be tested as plain strings. */

/** Devanagari with its joiners, against everything else. */
const RUNS =
  /[\p{Script_Extensions=Devanagari}‌‍]+|[^\p{Script_Extensions=Devanagari}‌‍]+/gu;

/** A code point with no letter of its own: joiners and variation marks. */
const INVISIBLE = /[\u200c\u200d]/;

const graphemes = new Intl.Segmenter('hi', { granularity: 'grapheme' });

/**
 * One run per script. The shaper picks its rules from the first letter it is
 * handed, so "Dr.अनिता" as one string would put the Marathi vowel signs in the
 * wrong place.
 */
export const scriptRuns = (text: string): string[] => text.match(RUNS) ?? [];

/**
 * Plain text the font can draw: control and direction characters become
 * spaces, and a character with no glyph (an emoji, another script) is left
 * out rather than printed as an empty box. A dash when nothing is left.
 */
export function printable(
  text: string,
  hasGlyph: (codePoint: number) => boolean,
): string {
  const kept = Array.from(text)
    .map((char) => {
      if (INVISIBLE.test(char)) return char;
      if (/[\s\p{C}]/u.test(char)) return ' ';
      return hasGlyph(char.codePointAt(0) ?? 0) ? char : '';
    })
    .join('')
    .replace(/ +/g, ' ')
    .trim();

  return /[^\s\u200c\u200d]/.test(kept) ? kept : '-';
}

/** Breaks one over-long word between whole letters, never inside one. */
function breakWord(
  word: string,
  width: number,
  measure: (text: string) => number,
): string[] {
  const pieces: string[] = [];
  let piece = '';

  for (const { segment } of graphemes.segment(word)) {
    if (piece && measure(piece + segment) > width) {
      pieces.push(piece);
      piece = '';
    }
    piece += segment;
  }
  return piece ? [...pieces, piece] : pieces;
}

/** Greedy word wrap. Always returns at least one line. */
export function wrap(
  text: string,
  width: number,
  measure: (text: string) => number,
): string[] {
  const lines: string[] = [];
  let line = '';

  for (const word of text.split(' ')) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= width) {
      line = joined;
      continue;
    }

    if (line) lines.push(line);
    const pieces = breakWord(word, width, measure);
    line = pieces.pop() ?? '';
    lines.push(...pieces);
  }
  return [...lines, line];
}
