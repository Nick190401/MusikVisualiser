import { isPlainObject } from '../params/schema';
import { MAX_LYRIC_LINES, MAX_LYRICS_CHARS, splitWords, type TimedLine } from './text';

/** Lyrics of one track: what was pasted, the timed lines and a fine-tuning shift. */
export interface TrackLyrics {
  readonly text: string;
  readonly lines: readonly TimedLine[];
  /** Seconds added to every line. */
  readonly offset: number;
}

const KEY = 'musik-visualiser.lyrics';
const MAX_TRACKS = 40;
const MAX_TRACK_KEY = 400;
const MAX_LINE_TEXT = 200;
const MAX_SECONDS = 24 * 3600;
export const MAX_OFFSET = 5;

/** Identifies a track file across reloads without reading it. */
export function trackKey(file: File): string {
  return `${file.size}:${file.lastModified}:${file.name}`.slice(0, MAX_TRACK_KEY);
}

const time = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_SECONDS ? value : null;

/** Word starts of a line: one per shown word, finite and never falling; otherwise none. */
function wordTimes(value: unknown, text: string): number[] | null {
  if (!Array.isArray(value) || value.length !== splitWords(text).length) return null;
  let previous = 0;
  for (const at of value) {
    if (typeof at !== 'number' || !Number.isFinite(at) || at < previous || at > MAX_SECONDS) return null;
    previous = at;
  }
  return value as number[];
}

/** Validates stored lyrics (localStorage is untrusted input); null if unusable. */
export function sanitizeTrackLyrics(raw: unknown): TrackLyrics | null {
  if (!isPlainObject(raw)) return null;
  const text = Object.hasOwn(raw, 'text') && typeof raw.text === 'string' ? raw.text.slice(0, MAX_LYRICS_CHARS) : '';
  const rawLines = Object.hasOwn(raw, 'lines') && Array.isArray(raw.lines) ? raw.lines.slice(0, MAX_LYRIC_LINES) : [];
  const lines: TimedLine[] = [];
  for (const item of rawLines) {
    if (!isPlainObject(item) || typeof item.text !== 'string') continue;
    const confidence = typeof item.confidence === 'number' && Number.isFinite(item.confidence) ? Math.min(1, Math.max(0, item.confidence)) : 0;
    const lineText = item.text.slice(0, MAX_LINE_TEXT);
    const start = time(item.start);
    const words = start !== null && Object.hasOwn(item, 'words') ? wordTimes(item.words, lineText) : null;
    lines.push({ text: lineText, start, end: time(item.end), confidence, ...(words ? { words } : {}) });
  }
  const rawOffset = Object.hasOwn(raw, 'offset') ? raw.offset : 0;
  const offset = typeof rawOffset === 'number' && Number.isFinite(rawOffset) ? Math.min(MAX_OFFSET, Math.max(-MAX_OFFSET, rawOffset)) : 0;
  if (!text && lines.length === 0) return null;
  return { text, lines, offset };
}

/** The lines as shown: shifted by the offset, never before the start of the track. */
export function shiftedLines(lyrics: TrackLyrics): TimedLine[] {
  const shift = (value: number | null) => (value === null ? null : Math.max(0, value + lyrics.offset));
  return lyrics.lines.map((line) => ({ ...line, start: shift(line.start), end: shift(line.end) }));
}

/** All stored lyrics, most recently used last. Unreadable entries are dropped. */
export class LyricsLibrary {
  private readonly entries = new Map<string, TrackLyrics>();

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = globalThis.localStorage ?? null) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(this.storage?.getItem(KEY) ?? 'null');
    } catch {
      parsed = null;
    }
    if (!isPlainObject(parsed)) return;
    for (const key of Object.keys(parsed).slice(-MAX_TRACKS)) {
      const entry = sanitizeTrackLyrics(parsed[key]);
      if (entry && key.length <= MAX_TRACK_KEY) this.entries.set(key, entry);
    }
  }

  get(key: string | null): TrackLyrics | null {
    return key === null ? null : (this.entries.get(key) ?? null);
  }

  /** Stores (or with null removes) the lyrics of a track; false if storing failed. */
  set(key: string, lyrics: TrackLyrics | null): boolean {
    this.entries.delete(key);
    if (lyrics) this.entries.set(key, lyrics);
    while (this.entries.size > MAX_TRACKS) this.entries.delete(this.entries.keys().next().value as string);
    try {
      this.storage?.setItem(KEY, JSON.stringify(Object.fromEntries(this.entries)));
      return true;
    } catch {
      return false;
    }
  }
}
