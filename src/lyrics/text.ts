/** Pasted lyrics and LRC files are untrusted text: everything here is bounded and plain. */

export const MAX_LYRICS_CHARS = 20_000;
export const MAX_LYRIC_LINES = 600;
const MAX_LINE_CHARS = 200;
const MAX_REPEAT = 8;
// Control characters (except tab and newline), zero-width and text-direction marks.
function isHiddenCharacter(code: number): boolean {
  return (
    (code < 0x20 && code !== 0x09 && code !== 0x0a) ||
    (code >= 0x7f && code <= 0x9f) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x2028 && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

/** Removes control, zero-width and text-direction characters. */
function stripHidden(text: string): string {
  let out = '';
  for (const char of text) if (!isHiddenCharacter(char.codePointAt(0) as number)) out += char;
  return out;
}

export interface TimedLine {
  readonly text: string;
  /** Seconds into the track; null while the line has no time yet. */
  readonly start: number | null;
  /** When the line is fully sung; null if unknown. */
  readonly end: number | null;
  /** Share of the line's words that were heard (0..1); 1 for imported or hand-set times. */
  readonly confidence: number;
  /**
   * Seconds after `start` at which each word of `text` (split at spaces) begins, never falling.
   * Absent when only the line has a time, as with LRC files.
   */
  readonly words?: readonly number[];
}

/** The words of a line as shown: lines are stored with single spaces. */
export function splitWords(text: string): string[] {
  return text.split(' ');
}

// A word fills while it is sung, but at most this long: a held note then stays lit.
const MAX_FILL_SECONDS = 1;

/**
 * How much of a line is sung at `t`, counted in words: 2.5 means two words done and the third
 * half way. With word times each word fills from its start until the next one starts; without
 * them the line fills evenly by letters from its start to its end.
 */
export function sungWords(line: TimedLine, t: number, nextStart: number | null): number {
  const start = line.start;
  if (start === null) return 0;
  const words = splitWords(line.text);
  const end = line.end ?? nextStart ?? start + 3;
  const times = line.words;
  if (times && times.length === words.length) {
    let sung = 0;
    for (let k = 0; k < times.length; k++) {
      const from = start + times[k];
      if (t < from) break;
      const until = Math.min(k + 1 < times.length ? start + times[k + 1] : Math.max(end, from), from + MAX_FILL_SECONDS);
      sung = k + (until > from ? Math.min(1, (t - from) / (until - from)) : 1);
    }
    return sung;
  }
  const lengths = words.map((word) => Math.max(1, word.length));
  let letters = Math.min(1, Math.max(0, (t - start) / Math.max(0.1, end - start))) * lengths.reduce((sum, length) => sum + length, 0);
  for (let k = 0; k < lengths.length; k++) {
    if (letters < lengths[k]) return k + letters / lengths[k];
    letters -= lengths[k];
  }
  return words.length;
}

const SECTION_LABEL =
  /^(?:refrain|chorus|pre-?chorus|post-?chorus|hook|strophe|verse|vers|bridge|intro|outro|interlude|instrumental|solo|zwischenteil)\b[\s\d.:–-]*$/i;

function squash(text: string): string {
  return stripHidden(text).replace(/\s+/g, ' ').trim();
}

/**
 * Removes everything in square brackets: labels like "[Refrain]" and notes like
 * "[Backing: yeah]" are not sung. Nested brackets count; an unclosed one hides the rest of
 * the line, a stray closing one disappears.
 */
function withoutBrackets(text: string): string {
  let depth = 0;
  let out = '';
  for (const char of text) {
    if (char === '[') depth++;
    else if (char === ']') depth = Math.max(0, depth - 1);
    else if (depth === 0) out += char;
  }
  return out;
}

/** Plain, bounded text of a line without anything in square brackets. */
function clean(text: string): string {
  return squash(withoutBrackets(text)).slice(0, MAX_LINE_CHARS);
}

/** "(Chorus 2)", "Strophe 1:" and similar labels are not sung. */
function isSectionLabel(line: string): boolean {
  return /^[({].*[)}]$/.test(line) || SECTION_LABEL.test(line);
}

/** Lines ending in a repeat mark such as "(2x)" or "x3" are sung that many times. */
function splitRepeat(line: string): { text: string; times: number } {
  const match = /\s*[[(]?\s*(?:[x×]\s*(\d)|(\d)\s*[x×])\s*[\])]?\s*$/i.exec(line);
  if (!match || match.index === 0) return { text: line, times: 1 };
  const times = Number(match[1] ?? match[2]);
  return { text: line.slice(0, match.index).trim(), times: Math.min(MAX_REPEAT, Math.max(1, times)) };
}

/**
 * Sung lines of pasted lyrics: everything in square brackets removed, blank lines and
 * section labels dropped, repeats written out.
 */
export function lyricLines(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.slice(0, MAX_LYRICS_CHARS).split(/\r?\n/)) {
    // A repeat mark may itself be in brackets ("[2x]"), so it is read before brackets go.
    const { text: rest, times } = splitRepeat(squash(raw));
    const line = clean(rest);
    if (!line || isSectionLabel(line)) continue;
    for (let i = 0; i < times && out.length < MAX_LYRIC_LINES; i++) out.push(line);
  }
  return out;
}

/** Lower-case letters and digits only, umlauts and accents folded, so spellings compare. */
export function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function lineWords(line: string): string[] {
  return line.split(/\s+/).map(normalizeWord).filter((word) => word.length > 0);
}

const LRC_TIME = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;

export function looksLikeLrc(text: string): boolean {
  return /^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/m.test(text);
}

/**
 * Reads LRC lyrics ("[01:23.45] text"); metadata tags, word-level tags and other bracketed
 * notes are ignored.
 */
export function parseLrc(text: string): TimedLine[] {
  const lines: TimedLine[] = [];
  for (const raw of text.slice(0, MAX_LYRICS_CHARS * 2).split(/\r?\n/)) {
    const times: number[] = [];
    let rest = raw;
    for (const match of raw.matchAll(LRC_TIME)) {
      const seconds = Number(match[1]) * 60 + Number(match[2].replace(':', '.'));
      if (Number.isFinite(seconds)) times.push(seconds);
    }
    if (times.length === 0) continue;
    rest = rest.replace(LRC_TIME, '').replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '');
    const lineText = clean(rest);
    if (!lineText) continue;
    for (const start of times) lines.push({ text: lineText, start, end: null, confidence: 1 });
    if (lines.length >= MAX_LYRIC_LINES) break;
  }
  return lines.sort((a, b) => (a.start ?? 0) - (b.start ?? 0)).slice(0, MAX_LYRIC_LINES);
}

function lrcTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 100));
  const minutes = Math.floor(total / 6000);
  const rest = total - minutes * 6000;
  return `${String(minutes).padStart(2, '0')}:${String(Math.floor(rest / 100)).padStart(2, '0')}.${String(rest % 100).padStart(2, '0')}`;
}

/** Writes timed lines as LRC; untimed lines are left out. */
export function formatLrc(lines: readonly TimedLine[], offset = 0): string {
  return lines
    .filter((line) => line.start !== null)
    .map((line) => `[${lrcTime((line.start as number) + offset)}]${line.text}`)
    .join('\n');
}

// Frequent short words per language, written as normalizeWord() leaves them.
const FUNCTION_WORDS: Readonly<Record<string, readonly string[]>> = {
  de: ['der', 'die', 'das', 'und', 'ist', 'ich', 'du', 'nicht', 'ein', 'eine', 'mit', 'auf', 'fur', 'dem', 'den', 'zu', 'wir', 'ihr', 'mein', 'dein', 'auch', 'noch', 'wie', 'was', 'nur', 'bin', 'bist', 'mich', 'dich', 'uns'],
  en: ['the', 'and', 'you', 'to', 'of', 'in', 'is', 'it', 'my', 'me', 'your', 'that', 'for', 'on', 'with', 'we', 'be', 'this', 'all', 'what', 'love', 'dont', 'no', 'so', 'are', 'im', 'can', 'just', 'when', 'if'],
  es: ['el', 'la', 'los', 'las', 'y', 'que', 'de', 'en', 'un', 'una', 'mi', 'tu', 'te', 'me', 'no', 'es', 'por', 'con', 'para', 'se', 'lo', 'como', 'yo', 'mas', 'pero'],
  fr: ['le', 'la', 'les', 'et', 'je', 'tu', 'de', 'des', 'un', 'une', 'est', 'pas', 'que', 'qui', 'dans', 'pour', 'sur', 'mon', 'ma', 'ce', 'il', 'elle', 'nous', 'vous', 'moi'],
  it: ['il', 'la', 'le', 'e', 'che', 'di', 'un', 'una', 'non', 'per', 'con', 'mi', 'ti', 'sono', 'io', 'tu', 'come', 'ma', 'si', 'del', 'della', 'nel', 'piu'],
  nl: ['de', 'het', 'een', 'en', 'ik', 'je', 'niet', 'van', 'is', 'dat', 'op', 'te', 'zijn', 'wat', 'met', 'voor', 'maar', 'mijn', 'jij', 'wij'],
  pt: ['o', 'a', 'os', 'as', 'e', 'que', 'de', 'um', 'uma', 'nao', 'eu', 'voce', 'meu', 'minha', 'com', 'para', 'por', 'em', 'do', 'da', 'mais'],
  tr: ['ve', 'bir', 'bu', 'ben', 'sen', 'ne', 'de', 'da', 'cok', 'icin', 'ama', 'gibi', 'mi', 'beni', 'seni', 'var', 'yok'],
  pl: ['i', 'nie', 'sie', 'ze', 'to', 'jest', 'w', 'na', 'z', 'do', 'mnie', 'ty', 'ja', 'co', 'jak', 'tak', 'juz'],
};

/**
 * Guesses the language of lyrics from their most frequent short words, as an ISO 639-1 code.
 * Null when the text is too short or no language clearly leads. The recognizer would
 * otherwise assume English.
 */
export function guessLanguage(text: string): string | null {
  const counts = new Map<string, number>();
  for (const word of lyricLines(text).flatMap(lineWords)) counts.set(word, (counts.get(word) ?? 0) + 1);
  const scores = Object.entries(FUNCTION_WORDS)
    .map(([code, words]) => [code, words.reduce((sum, word) => sum + (counts.get(word) ?? 0), 0)] as const)
    .sort((a, b) => b[1] - a[1]);
  const [best, second] = scores;
  if (best[1] < 4 || best[1] < second[1] * 1.3) return null;
  return best[0];
}
