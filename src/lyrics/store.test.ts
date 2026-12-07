import { describe, expect, test } from 'vitest';
import { LyricsLibrary, MAX_OFFSET, sanitizeTrackLyrics, shiftedLines } from './store';

function memoryStorage(initial?: string) {
  const data = new Map<string, string>(initial ? [['musik-visualiser.lyrics', initial]] : []);
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('stored lyrics', () => {
  test('cleans untrusted entries', () => {
    const lyrics = sanitizeTrackLyrics({
      text: 'Zeile',
      lines: [
        { text: 'A', start: 1, end: 2, confidence: 5 },
        { text: 'B', start: -4, end: Number.NaN, confidence: 'x' },
        { text: 42, start: 3 },
        'kaputt',
      ],
      offset: 99,
      __proto__: { injected: true },
    });
    expect(lyrics).toEqual({
      text: 'Zeile',
      lines: [
        { text: 'A', start: 1, end: 2, confidence: 1 },
        { text: 'B', start: null, end: null, confidence: 0 },
      ],
      offset: MAX_OFFSET,
    });
    expect(sanitizeTrackLyrics('nope')).toBeNull();
    expect(sanitizeTrackLyrics({})).toBeNull();
  });

  test('keeps word times only when they fit their line', () => {
    const line = { text: 'Eins zwei', start: 1, end: 3, confidence: 1 };
    const lyrics = sanitizeTrackLyrics({
      text: 'x',
      lines: [
        { ...line, text: 'Eins zwei drei', words: [0, 0.5, 1] },
        { ...line, words: [0, 0.5, 1] },
        { ...line, words: [0.5, 0.2] },
        { ...line, words: [0, Number.POSITIVE_INFINITY] },
        { ...line, words: [0, '1'] },
        { ...line, words: { length: 2 } },
        { ...line, start: null, words: [0, 1] },
      ],
    });
    expect(lyrics?.lines.map((entry) => entry.words ?? null)).toEqual([[0, 0.5, 1], null, null, null, null, null, null]);
  });

  test('word times move with their line', () => {
    const shifted = shiftedLines({ text: '', lines: [{ text: 'A B', start: 1, end: 2, confidence: 1, words: [0, 0.5] }], offset: 0.5 });
    expect(shifted[0]).toEqual({ text: 'A B', start: 1.5, end: 2.5, confidence: 1, words: [0, 0.5] });
  });

  test('applies the offset without going below zero', () => {
    const shifted = shiftedLines({ text: '', lines: [{ text: 'A', start: 0.2, end: 1, confidence: 1 }, { text: 'B', start: null, end: null, confidence: 0 }], offset: -0.5 });
    expect(shifted.map((line) => [line.start, line.end])).toEqual([[0, 0.5], [null, null]]);
  });

  test('persists per track and survives broken storage', () => {
    const storage = memoryStorage();
    const library = new LyricsLibrary(storage);
    expect(library.set('track-a', { text: 'Hallo', lines: [], offset: 0 })).toBe(true);
    expect(new LyricsLibrary(storage).get('track-a')?.text).toBe('Hallo');
    expect(new LyricsLibrary(storage).get('track-b')).toBeNull();
    library.set('track-a', null);
    expect(new LyricsLibrary(storage).get('track-a')).toBeNull();
    expect(new LyricsLibrary(memoryStorage('{kaputt')).get('track-a')).toBeNull();
  });

  test('keeps only the most recent tracks', () => {
    const storage = memoryStorage();
    const library = new LyricsLibrary(storage);
    for (let i = 0; i < 50; i++) library.set(`track-${i}`, { text: `T${i}`, lines: [], offset: 0 });
    const reloaded = new LyricsLibrary(storage);
    expect(reloaded.get('track-0')).toBeNull();
    expect(reloaded.get('track-49')?.text).toBe('T49');
  });
});
