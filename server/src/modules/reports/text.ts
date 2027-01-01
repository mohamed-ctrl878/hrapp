import bidiFactory from 'bidi-js';

const bidi = bidiFactory();
/** Dates, amounts, and codes. Without isolation, the Unicode rules print 2026-01-31 as 31-01-2026 after an Arabic word. */
const TOKEN = /[A-Za-z0-9][\w\-./:,]*[\w%]/g;
const ISOLATE = /[\u2066\u2069]/;
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** Text runs the way its first letter does, whatever the language of the page. */
export const directionOf = (s: string, fallback: 'rtl' | 'ltr'): 'rtl' | 'ltr' => {
  const letter = /\p{L}/u.exec(s)?.[0];
  return letter ? (ARABIC.test(letter) ? 'rtl' : 'ltr') : fallback;
};

/** Splits into pieces of one font, in reading order. Enough for measuring, and much cheaper than `visualRuns`. */
export const scriptRuns = (s: string): Run[] =>
  (s.match(/ |[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+|[^ \u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+/g) ?? []).map((text) => ({ text, arabic: ARABIC.test(text) }));

export interface Run { text: string; arabic: boolean }

/**
 * Splits a line into pieces in the order they appear on paper, left to right.
 * PDFKit shapes Arabic letters but does not order words or mix directions, so each word is placed on its own.
 */
export const visualRuns = (source: string, direction: 'rtl' | 'ltr'): Run[] => {
  const line = source.replace(TOKEN, (t) => (/\d/.test(t) ? `\u2066${t}\u2069` : t));
  const { levels } = bidi.getEmbeddingLevels(line, direction);
  const runs: (Run & { level: number })[] = [];
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (ISOLATE.test(char)) continue;
    const level = levels[i]!;
    const arabic = ARABIC.test(char);
    const last = runs.at(-1);
    const joins = last && last.level === level && last.arabic === arabic && char !== ' ' && !last.text.endsWith(' ');
    if (joins) last.text += char;
    else runs.push({ text: char, arabic, level });
  }
  // Unicode rule L2, applied to whole pieces: reverse from the deepest level outwards.
  for (let level = Math.max(0, ...runs.map((r) => r.level)); level > 0; level--) {
    for (let i = 0; i < runs.length; i++) {
      if (runs[i]!.level < level) continue;
      let end = i;
      while (end < runs.length && runs[end]!.level >= level) end++;
      runs.splice(i, end - i, ...runs.slice(i, end).reverse());
      i = end;
    }
  }
  // The font engine reverses Arabic letters itself. Punctuation in right-to-left text is left to us.
  return runs.map(({ text, arabic, level }) => ({
    arabic,
    text: !arabic && level % 2 ? [...text].reverse().map((c) => bidi.getMirroredCharacter(c) ?? c).join('') : text,
  }));
};

/** Breaks text into lines that fit, ending with an ellipsis when it runs out of lines. */
export const wrapText = (text: string, width: number, maxLines: number, measure: (s: string) => number): string[] => {
  const fit = (s: string) => {
    let end = s.length;
    while (end > 1 && measure(`${s.slice(0, end)}…`) > width) end--;
    return `${s.slice(0, end)}…`;
  };
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (!line || measure(longer) <= width) line = longer;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines) kept[maxLines - 1] = fit(kept[maxLines - 1]!);
  return kept.map((l) => (measure(l) > width ? fit(l) : l));
};
