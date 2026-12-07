import { describe, expect, test } from 'vitest';
import { alignLyrics } from './align';
import { HEARD, HEARD_SLOW, SPOKEN, SPOKEN_SLOW, SUNG, type SpokenLine } from './fixtures/recording';
import { voiceTime, type RecognizedWord } from './protocol';
import { lyricLines, sungWords, type TimedLine } from './text';

/** Recorded model words as the worker hands them on: moved onto the voice. */
const fromModel = (list: readonly [number, number, string][]): RecognizedWord[] =>
  list.map(([start, end, text]) => ({ start: voiceTime(start), end: voiceTime(end), text: ` ${text}` }));
const heard = fromModel(HEARD);
const heardSlow = fromModel(HEARD_SLOW);
const PASTED = `[Strophe 1]
We light the city with the sound of our hearts
Every window open to the summer night
Hold on, the river knows the way back home

[Refrain]
Sing it louder, let the morning find us
Sing it louder, we were never alone

[Strophe 2]
Paper planes are falling slowly through the rain
Counting all the colors that we left behind

[Refrain]
Sing it louder, let the morning find us
Sing it louder, we were never alone

[Outro]
Goodnight to the city, goodnight to the stars`;
const PASTED_SLOW = SPOKEN_SLOW.map((line) => line.words.map(([, word]) => word).join(' ')).join('\n');

function expectRising(starts: readonly (number | null)[]) {
  for (let i = 1; i < starts.length; i++) expect(starts[i] as number).toBeGreaterThan(starts[i - 1] as number);
}

/** Distance of each shown word's start from when it was really spoken. */
function startErrors(lines: readonly TimedLine[], spoken: readonly SpokenLine[]): number[] {
  return spoken.flatMap((truth, i) => truth.words.map(([at], k) => Math.abs((lines[i].start as number) + (lines[i].words as number[])[k] - at)));
}

/**
 * Share of the sung time in which the word that fills (or last filled) on screen is the word
 * being spoken; lines switch 0.2 s early, as the layer does by default.
 */
function rightWordShare(lines: readonly TimedLine[], spoken: readonly SpokenLine[]): number {
  let right = 0;
  let total = 0;
  spoken.forEach((truth, i) => {
    for (let t = truth.words[0][0]; t < truth.end; t += 0.01) {
      total++;
      const shown = lines.findLastIndex((line) => line.start !== null && line.start - 0.2 <= t);
      let word = 0;
      while (word + 1 < truth.words.length && truth.words[word + 1][0] <= t) word++;
      if (shown === i && Math.ceil(sungWords(lines[i], t, lines[i + 1]?.start ?? null)) - 1 === word) right++;
    }
  });
  return right / total;
}

const withoutWordTimes = (lines: readonly TimedLine[]): TimedLine[] => lines.map(({ words: _, ...line }) => line);

/** The recognizer at its worst: runs of words missed, single words missed or misheard. */
function degraded(words: readonly RecognizedWord[], seed: number): RecognizedWord[] {
  let state = seed;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const out: RecognizedWord[] = [];
  let skip = 0;
  for (const word of words) {
    const roll = random();
    if (skip > 0) skip--;
    else if (roll < 0.1) skip = 1 + Math.floor(random() * 3);
    else if (roll < 0.4) out.push(roll < 0.25 ? word : { ...word, text: ' yeah' });
    else out.push(word);
  }
  return out;
}

describe('lyrics alignment', () => {
  test('finds every line of the test recording within 0.25 s', () => {
    const lines = alignLyrics(lyricLines(PASTED), heard);
    expect(lines.map((line) => line.text)).toEqual(SUNG.map(([, text]) => text));
    lines.forEach((line, i) => {
      expect(Math.abs((line.start as number) - SUNG[i][0]), line.text).toBeLessThan(0.25);
      expect(line.confidence).toBeGreaterThan(0.8);
      expect(line.end as number).toBeGreaterThan(line.start as number);
    });
    expectRising(lines.map((line) => line.start));
  });

  test('times every word close to when it was spoken', () => {
    const errors = startErrors(alignLyrics(lyricLines(PASTED), heard), SPOKEN);
    expect(errors).toHaveLength(80);
    expect(errors.filter((error) => error <= 0.1).length / errors.length).toBeGreaterThan(0.75);
    expect(Math.max(...errors)).toBeLessThan(0.35);
    // Another voice, slower, with words right on the edges of the recognition windows.
    const slow = startErrors(alignLyrics(lyricLines(PASTED_SLOW), heardSlow), SPOKEN_SLOW);
    expect(slow).toHaveLength(66);
    expect(slow.filter((error) => error <= 0.2).length / slow.length).toBeGreaterThan(0.85);
    expect(Math.max(...slow)).toBeLessThan(0.45);
  });

  test('fills the word being sung far more often than an even fill of the line', () => {
    for (const [text, words, spoken] of [
      [PASTED, heard, SPOKEN],
      [PASTED_SLOW, heardSlow, SPOKEN_SLOW],
    ] as const) {
      const lines = alignLyrics(lyricLines(text), words);
      const byWord = rightWordShare(lines, spoken);
      expect(byWord).toBeGreaterThan(0.7);
      expect(byWord - rightWordShare(withoutWordTimes(lines), spoken)).toBeGreaterThan(0.2);
    }
  });

  test('with many words missed or misheard, word times still beat an even fill', () => {
    for (const [text, words, spoken] of [
      [PASTED, heard, SPOKEN],
      [PASTED_SLOW, heardSlow, SPOKEN_SLOW],
    ] as const) {
      let sum = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const input = degraded(words, seed);
        const lines = alignLyrics(lyricLines(text), input);
        const byWord = rightWordShare(lines, spoken);
        expect(byWord).toBeGreaterThanOrEqual(rightWordShare(withoutWordTimes(lines), spoken));
        expectRising(lines.map((line) => line.start));
        sum += byWord;
      }
      expect(sum / 12).toBeGreaterThan(0.55);
    }
  });

  test('filler heard in an instrumental part does not move any line', () => {
    const noisy = [...heard.slice(0, 41), { text: ' Thank', start: 34, end: 34.4 }, { text: ' you.', start: 34.4, end: 35 }, ...heard.slice(41)];
    const lines = alignLyrics(lyricLines(PASTED), noisy);
    lines.forEach((line, i) => expect(Math.abs((line.start as number) - SUNG[i][0]), line.text).toBeLessThan(0.3));
  });

  test('a line nobody heard is placed between its neighbours, its words spread over it', () => {
    const withoutLine = heard.filter((word) => word.start < 41.8 || word.start >= 45.8);
    const lines = alignLyrics(lyricLines(PASTED), withoutLine);
    const paper = lines[5];
    expect(paper.confidence).toBe(0);
    expect(paper.start as number).toBeGreaterThan(lines[4].start as number);
    expect(paper.start as number).toBeLessThan(lines[6].start as number);
    expect(paper.words).toHaveLength(8);
    expect((paper.words as number[]).at(-1) as number).toBeLessThan((paper.end as number) - (paper.start as number));
    expect(Math.abs((lines[6].start as number) - SUNG[6][0])).toBeLessThan(0.3);
  });

  test('a chorus pasted once but sung twice still gives rising times', () => {
    const once = PASTED.split('[Refrain]').slice(0, 2).join('[Refrain]') + PASTED.split('[Strophe 2]')[1].split('[Refrain]')[0];
    const lines = alignLyrics(lyricLines(once), heard);
    expectRising(lines.map((line) => line.start));
    const paper = lines.find((line) => line.text.startsWith('Paper'));
    expect(Math.abs((paper?.start as number) - 42.12)).toBeLessThan(0.3);
  });

  test('words written together or apart still match, and share the heard time', () => {
    const words = (list: [number, string][]): RecognizedWord[] => list.map(([start, text]) => ({ text, start, end: start + 0.3 }));
    const apart = alignLyrics(['Goodnight to the stars'], words([[10, 'Good'], [10.3, 'night'], [10.6, 'to'], [10.9, 'the'], [11.2, 'stars']]));
    expect(apart[0].start).toBe(10);
    expect(apart[0].confidence).toBe(1);
    expect(apart[0].words).toEqual([0, 0.6, 0.9, 1.2]);
    const together = alignLyrics(['Der Sonnen untergang kommt'], words([[5, 'Der'], [5.4, 'Sonnenuntergang'], [6, 'kommt']]));
    expect(together[0].start).toBe(5);
    expect(together[0].confidence).toBe(1);
    // "Sonnen" and "untergang" split the heard word by letters: 6 of 15 letters.
    expect(together[0].words).toEqual([0, 0.4, 0.64, 1]);
  });

  test('a misheard word keeps the time of what was heard in its place', () => {
    const lines = alignLyrics(['Ich bin wach und frei'], [
      { text: 'Ich', start: 2, end: 2.3 },
      { text: 'bin', start: 2.3, end: 2.8 },
      { text: 'Fisch', start: 2.8, end: 3.5 },
      { text: 'und', start: 3.5, end: 3.7 },
      { text: 'frei', start: 3.7, end: 4.2 },
    ]);
    expect(lines[0].words).toEqual([0, 0.3, 0.8, 1.5, 1.7]);
  });

  test('unheard words get a typical length just before the next heard word', () => {
    const lines = alignLyrics(['Oh ja ich bin hier'], [
      { text: 'ich', start: 10, end: 10.3 },
      { text: 'bin', start: 10.3, end: 10.6 },
      { text: 'hier', start: 10.6, end: 11 },
    ]);
    // "Oh" and "ja" take 0.22 s each before "ich", not the whole time since the track began.
    expect(lines[0].start).toBeCloseTo(9.56, 5);
    expect(lines[0].words).toEqual([0, 0.22, 0.44, 0.74, 1.04]);
  });

  test('every shown word gets a time, also signs without letters', () => {
    const lines = alignLyrics(['Rock – and & roll'], [
      { text: 'rock', start: 1, end: 1.4 },
      { text: 'and', start: 1.4, end: 1.6 },
      { text: 'roll', start: 1.6, end: 2.2 },
    ]);
    expect(lines[0].words).toEqual([0, 0.4, 0.4, 0.6, 0.6]);
  });

  test('a line starts no earlier than the last word of the line before', () => {
    const lines = alignLyrics(['Eins zwei drei', 'und dann vier fünf'], [
      { text: 'eins', start: 1, end: 1.3 },
      { text: 'zwei', start: 1.3, end: 1.6 },
      { text: 'drei', start: 1.6, end: 1.9 },
      { text: 'vier', start: 2.1, end: 2.4 },
      { text: 'fünf', start: 2.4, end: 2.8 },
    ]);
    expect(lines[1].start as number).toBeGreaterThanOrEqual(1.6 + 0.25);
    expect((lines[1].start as number) + (lines[1].words as number[])[2]).toBeCloseTo(2.1, 5);
  });

  test('without any heard words no line gets a time', () => {
    const lines = alignLyrics(lyricLines(PASTED), []);
    expect(lines.every((line) => line.start === null && line.confidence === 0 && !line.words)).toBe(true);
  });

  test('handles empty lyrics', () => {
    expect(alignLyrics([], heard)).toEqual([]);
  });
});
