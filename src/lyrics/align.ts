import type { RecognizedWord } from './protocol';
import { lineWords, normalizeWord, splitWords, type TimedLine } from './text';

// Bounds the alignment table (lyric words × heard words) to about 12 MB.
const MAX_LYRIC_WORDS = 3000;
const MAX_HEARD_WORDS = 4000;
const MATCH = 2;
const NEAR = 0.5;
const MISMATCH = -1;
// A lyric word nobody heard costs more than a heard word that is not in the lyrics: the
// recognizer adds filler and repeats, while pasted lyrics are mostly right.
const SKIP_LYRIC = -1;
const SKIP_HEARD = -0.5;
// Above this many distinct word pairs only identical words count, to bound the work.
const MAX_PAIR_TABLE = 2_000_000;
// A misheard word at the edge of a line only counts this close (per word) to the heard ones.
const REACH_SECONDS = 1;
// The recognizer stretches the last word of a phrase into the pause after it; a held last note
// keeps its line on screen, but not through a whole instrumental part.
const MAX_LAST_WORD_SECONDS = 3;
// Unheard words of a line do not begin before the previous line's last word had this long.
const MIN_LAST_WORD_SECONDS = 0.25;
const WORD_SECONDS = 0.3;
const MIN_LINE_SECONDS = 0.4;
const MAX_LINE_SECONDS = 12;

interface Heard {
  readonly word: string;
  readonly start: number;
  readonly end: number;
}

/** A word of the lyrics and the words of its line as shown that it stands for. */
interface LyricWord {
  readonly word: string;
  readonly line: number;
  /** Index of its first shown word in the line. */
  readonly token: number;
  /** Shown words it covers: more than one when the recognizer heard them as one word. */
  readonly span: number;
}

/** A lyric word with the heard word it matched, and the one it was paired with at all. */
interface Placed {
  readonly entry: LyricWord;
  readonly matched: Heard | null;
  readonly paired: Heard | null;
}

/** About how long a word with this many letters is sung; unheard words get this much time. */
function typicalSeconds(word: string): number {
  return Math.min(0.6, Math.max(0.2, 0.1 + 0.06 * word.length));
}

function similarity(a: string, b: string): number {
  if (a === b) return 1;
  // Very short words only count when they are spelled the same.
  if (a.length <= 2 || b.length <= 2) return 0;
  const previous = new Array<number>(b.length + 1);
  const current = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) previous[j] = j;
  for (let i = 1; i <= a.length; i++) {
    current[0] = i;
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    for (let j = 0; j <= b.length; j++) previous[j] = current[j];
  }
  return 1 - previous[b.length] / Math.max(a.length, b.length);
}

/**
 * Words written together on one side and apart on the other ("Goodnight" / "Good night",
 * "Sonnenuntergang" / "Sonnen untergang") become one word on both sides.
 */
function joinSplitWords(lyric: LyricWord[], heard: Heard[]): void {
  const lyricWords = new Set(lyric.map((entry) => entry.word));
  for (let j = 0; j + 1 < heard.length; ) {
    const joined = heard[j].word + heard[j + 1].word;
    if (lyricWords.has(joined)) heard.splice(j, 2, { word: joined, start: heard[j].start, end: heard[j + 1].end });
    else j++;
  }
  const heardWords = new Set(heard.map((entry) => entry.word));
  for (let k = 0; k + 1 < lyric.length; ) {
    const [a, b] = [lyric[k], lyric[k + 1]];
    if (a.line === b.line && heardWords.has(a.word + b.word)) {
      lyric.splice(k, 2, { word: a.word + b.word, line: a.line, token: a.token, span: b.token + b.span - a.token });
    } else {
      k++;
    }
  }
}

function pairScore(similar: number): number {
  return similar >= 0.75 ? MATCH : similar >= 0.5 ? NEAR : MISMATCH;
}

/** Similarity of every distinct (lyric word, heard word) pair, computed once. */
function pairTable(lyric: readonly string[], heard: readonly string[]) {
  const ids = (words: readonly string[]) => {
    const vocabulary = new Map<string, number>();
    const list = words.map((word) => {
      let id = vocabulary.get(word);
      if (id === undefined) {
        id = vocabulary.size;
        vocabulary.set(word, id);
      }
      return id;
    });
    return { list, words: [...vocabulary.keys()] };
  };
  const a = ids(lyric);
  const b = ids(heard);
  const width = b.words.length;
  const table = new Float32Array(a.words.length * width);
  const exactOnly = table.length > MAX_PAIR_TABLE;
  if (!exactOnly) {
    for (let i = 0; i < a.words.length; i++) {
      for (let j = 0; j < width; j++) table[i * width + j] = similarity(a.words[i], b.words[j]);
    }
  }
  return (i: number, j: number): number => {
    if (exactOnly) return a.words[a.list[i]] === b.words[b.list[j]] ? 1 : 0;
    return table[a.list[i] * width + b.list[j]];
  };
}

/**
 * Global alignment of the two word sequences, free before the first and after the last lyric
 * word, so filler, missed words and spelling differences do not shift later lines.
 */
function alignWords(lyric: readonly LyricWord[], heard: readonly Heard[]): Placed[] {
  const n = lyric.length;
  const m = heard.length;
  const matched: (Heard | null)[] = new Array<Heard | null>(n).fill(null);
  const paired: (Heard | null)[] = new Array<Heard | null>(n).fill(null);
  if (n > 0 && m > 0) {
    const similar = pairTable(
      lyric.map((entry) => entry.word),
      heard.map((entry) => entry.word),
    );
    // 0 = pair, 1 = lyric word skipped, 2 = heard word skipped.
    const trace = new Uint8Array((n + 1) * (m + 1));
    let row = new Float64Array(m + 1);
    let next = new Float64Array(m + 1);
    for (let j = 1; j <= m; j++) trace[j] = 2;
    for (let i = 1; i <= n; i++) {
      next[0] = row[0] + SKIP_LYRIC;
      trace[i * (m + 1)] = 1;
      for (let j = 1; j <= m; j++) {
        const pair = row[j - 1] + pairScore(similar(i - 1, j - 1));
        const skipLyric = row[j] + SKIP_LYRIC;
        const skipHeard = next[j - 1] + SKIP_HEARD;
        if (pair >= skipLyric && pair >= skipHeard) {
          next[j] = pair;
          trace[i * (m + 1) + j] = 0;
        } else if (skipLyric >= skipHeard) {
          next[j] = skipLyric;
          trace[i * (m + 1) + j] = 1;
        } else {
          next[j] = skipHeard;
          trace[i * (m + 1) + j] = 2;
        }
      }
      [row, next] = [next, row];
    }
    // Heard words after the last lyric word are free: start from the best end point.
    let j = 0;
    for (let k = 1; k <= m; k++) if (row[k] > row[j]) j = k;
    let i = n;
    while (i > 0 && j > 0) {
      const step = trace[i * (m + 1) + j];
      if (step === 0) {
        paired[i - 1] = heard[j - 1];
        if (similar(i - 1, j - 1) >= 0.5) matched[i - 1] = heard[j - 1];
        i--;
        j--;
      } else if (step === 1) {
        i--;
      } else {
        j--;
      }
    }
  }
  return lyric.map((entry, k) => ({ entry, matched: matched[k], paired: paired[k] }));
}

/**
 * Times a line and each of its shown words from its heard words; null if none was heard.
 * Unheard words get a typical length each, just before the next heard word or right after the
 * last one, and stay between `floor` (the previous line's last word) and `ceiling` (the next
 * line's first heard word).
 */
function timeLine(text: string, placed: readonly Placed[], floor: number, ceiling: number): TimedLine | null {
  const hits = placed.flatMap((word, k) => (word.matched ? [k] : []));
  if (hits.length === 0) return null;
  const first = hits[0];
  const last = hits[hits.length - 1];
  const firstStart = (placed[first].matched as Heard).start;
  const lastStart = (placed[last].matched as Heard).start;
  // A misheard word keeps the time of what was heard in its place: inside the line always, at
  // its edges only close to the heard words and within the room between the neighbour lines.
  const known = placed.map((word, k): Heard | null => {
    const guess = word.paired;
    if (word.matched || !guess || (k > first && k < last)) return word.matched ?? guess;
    return k < first
      ? guess.start >= Math.max(floor, firstStart - (first - k) * REACH_SECONDS) ? guess : null
      : guess.start <= Math.min(ceiling, lastStart + (k - last) * REACH_SECONDS) ? guess : null;
  });

  const lengths = placed.map((word) => typicalSeconds(word.entry.word));
  const starts = known.map((heard) => heard?.start ?? 0);
  for (let k = 0; k < placed.length; ) {
    if (known[k]) {
      k++;
      continue;
    }
    let end = k;
    while (end < placed.length && !known[end]) end++;
    const run = lengths.slice(k, end).reduce((sum, length) => sum + length, 0);
    if (end < placed.length) {
      // Sung just before the next heard word; the word before holds any time left over.
      const from = k > 0 ? starts[k - 1] : Math.min(floor, starts[end]);
      const scale = Math.min(1, Math.max(0, starts[end] - from) / (run + (k > 0 ? lengths[k - 1] : 0)));
      let at = starts[end];
      for (let x = end - 1; x >= k; x--) starts[x] = at -= lengths[x] * scale;
    } else {
      // Sung right after the last heard word.
      const before = known[k - 1] as Heard;
      const from = starts[k - 1] + Math.min(Math.max(0.1, before.end - before.start), lengths[k - 1]);
      const scale = Math.min(1, Math.max(0, ceiling - from) / run);
      let at = from;
      for (let x = k; x < end; x++) {
        starts[x] = at;
        at += lengths[x] * scale;
      }
    }
    k = end;
  }

  const finalWord = known[placed.length - 1];
  const end =
    starts[placed.length - 1] +
    (finalWord ? Math.min(finalWord.end - finalWord.start, MAX_LAST_WORD_SECONDS) : lengths[placed.length - 1]);
  // Shown words: a heard word that stands for several is shared by letters; words without
  // letters ("–", "&") start with the word after them.
  const words = splitWords(text);
  const begins = new Array<number | null>(words.length).fill(null);
  placed.forEach(({ entry }, k) => {
    const until = k + 1 < placed.length ? starts[k + 1] : end;
    const letters = words.slice(entry.token, entry.token + entry.span).map((word) => Math.max(1, normalizeWord(word).length));
    const total = letters.reduce((sum, count) => sum + count, 0);
    let done = 0;
    letters.forEach((count, c) => {
      begins[entry.token + c] = starts[k] + ((until - starts[k]) * done) / total;
      done += count;
    });
  });
  for (let w = words.length - 2; w >= 0; w--) begins[w] ??= begins[w + 1];
  for (let w = 1; w < words.length; w++) begins[w] ??= begins[w - 1];
  let previous = Math.min(floor, firstStart);
  const absolute = begins.map((begin) => (previous = Math.max(previous, begin as number)));
  const start = absolute[0];
  return {
    text,
    start,
    end: Math.max(end, absolute[absolute.length - 1]),
    confidence: hits.length / placed.length,
    words: absolute.map((begin) => Math.round((begin - start) * 100) / 100),
  };
}

/**
 * Finds when each lyric line, and each word in it, is sung from words a recognizer heard with
 * their times. Lines without heard words are placed in between their neighbours. Times only
 * ever grow.
 */
export function alignLyrics(lines: readonly string[], recognized: readonly RecognizedWord[]): TimedLine[] {
  const lyric: LyricWord[] = [];
  lines.forEach((line, index) => {
    splitWords(line).forEach((word, token) => {
      const normal = normalizeWord(word);
      if (normal && lyric.length < MAX_LYRIC_WORDS) lyric.push({ word: normal, line: index, token, span: 1 });
    });
  });
  const heard: Heard[] = [];
  for (const word of recognized) {
    const text = normalizeWord(word.text);
    if (text && Number.isFinite(word.start) && Number.isFinite(word.end) && heard.length < MAX_HEARD_WORDS) {
      heard.push({ word: text, start: word.start, end: Math.max(word.start, word.end) });
    }
  }

  joinSplitWords(lyric, heard);
  const byLine: Placed[][] = lines.map(() => []);
  for (const word of alignWords(lyric, heard)) byLine[word.entry.line].push(word);
  // Where the next line's first heard word is, for each line.
  const ceilings = new Array<number>(lines.length);
  let ceiling = Number.POSITIVE_INFINITY;
  for (let index = lines.length - 1; index >= 0; index--) {
    ceilings[index] = ceiling;
    ceiling = byLine[index].find((word) => word.matched)?.matched?.start ?? ceiling;
  }
  let floor = 0;
  const timed = lines.map((text, index): TimedLine => {
    const line = timeLine(text, byLine[index], floor, ceilings[index]);
    if (!line) return { text, start: null, end: null, confidence: 0 };
    floor = (line.start as number) + (line.words?.at(-1) ?? 0) + MIN_LAST_WORD_SECONDS;
    return line;
  });
  return fillAndOrder(timed);
}

/** Places untimed lines between timed neighbours (by word count) and keeps times rising. */
function fillAndOrder(lines: TimedLine[]): TimedLine[] {
  const known = lines.flatMap((line, index) => (line.start !== null ? [index] : []));
  if (known.length === 0) return lines;
  const out = [...lines];
  const weight = (index: number) => Math.max(1, lineWords(out[index].text).length);
  for (let index = 0; index < out.length; index++) {
    if (out[index].start !== null) continue;
    const prev = known.filter((k) => k < index).at(-1);
    const nextKnown = known.find((k) => k > index);
    const from = prev === undefined ? null : ((out[prev].end ?? out[prev].start) as number);
    const to = nextKnown === undefined ? null : (out[nextKnown].start as number);
    const gapStart = (prev ?? -1) + 1;
    const gapEnd = nextKnown ?? out.length;
    let total = 0;
    for (let k = gapStart; k < gapEnd; k++) total += weight(k);
    let before = 0;
    for (let k = gapStart; k < index; k++) before += weight(k);
    let start: number;
    let span: number;
    if (from !== null && to !== null) {
      span = Math.max(0, to - from);
      start = from + (span * before) / total;
      span = (span * weight(index)) / total;
    } else if (from !== null) {
      start = from + before * WORD_SECONDS;
      span = weight(index) * WORD_SECONDS;
    } else {
      const end = to as number;
      start = Math.max(0, end - (total - before) * WORD_SECONDS);
      span = weight(index) * WORD_SECONDS;
    }
    out[index] = { ...out[index], start, end: start + span, confidence: 0 };
  }
  let previous = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < out.length; index++) {
    const line = out[index];
    const start = Math.max(line.start as number, previous + 0.05);
    out[index] = { ...line, start };
    previous = start;
  }
  for (let index = 0; index < out.length; index++) {
    const line = out[index];
    const start = line.start as number;
    const nextStart = index + 1 < out.length ? (out[index + 1].start as number) : Number.POSITIVE_INFINITY;
    const end = Math.min(Math.max(line.end ?? start, start + MIN_LINE_SECONDS), start + MAX_LINE_SECONDS, Math.max(start, nextStart));
    out[index] = { ...line, end, words: line.words ?? spreadWords(line.text, end - start) };
  }
  return out;
}

/** Word starts for a line nobody heard: its words share its time by letters. */
function spreadWords(text: string, seconds: number): number[] {
  const letters = splitWords(text).map((word) => Math.max(1, normalizeWord(word).length));
  const total = letters.reduce((sum, count) => sum + count, 0);
  let done = 0;
  return letters.map((count) => {
    const at = Math.round(((seconds * done) / total) * 100) / 100;
    done += count;
    return at;
  });
}
