import { describe, expect, test } from 'vitest';
import { formatLrc, guessLanguage, looksLikeLrc, lyricLines, MAX_LYRIC_LINES, normalizeWord, parseLrc, sungWords, type TimedLine } from './text';

describe('filling a line while it is sung', () => {
  const line: TimedLine = { text: 'Hallo du schöne Welt', start: 10, end: 13, confidence: 1, words: [0, 0.5, 0.75, 2] };

  test('each word fills from its start until the next one starts', () => {
    expect(sungWords(line, 9.9, null)).toBe(0);
    expect(sungWords(line, 10.25, null)).toBe(0.5);
    expect(sungWords(line, 10.5, null)).toBe(1);
    expect(sungWords(line, 11, null)).toBe(2.25);
    expect(sungWords(line, 20, null)).toBe(4);
  });

  test('a held word is lit after a second, the last word fills until the line ends', () => {
    expect(sungWords(line, 11.9, null)).toBe(3);
    expect(sungWords(line, 12.5, null)).toBe(3.5);
  });

  test('without fitting word times the line fills evenly by letters', () => {
    const plain: TimedLine = { text: 'ab cd', start: 0, end: 4, confidence: 1 };
    expect(sungWords(plain, 1, null)).toBe(0.5);
    expect(sungWords(plain, 3, null)).toBe(1.5);
    expect(sungWords({ ...plain, words: [0, 1, 2] }, 3, null)).toBe(1.5);
    expect(sungWords({ ...plain, end: null }, 1, 2)).toBe(1);
    expect(sungWords({ ...plain, start: null }, 3, null)).toBe(0);
  });
});

describe('pasted lyrics', () => {
  test('drops blank lines and section labels', () => {
    const text = '[Strophe 1]\nErste Zeile\n\nChorus:\nZweite Zeile\n(Refrain)\nRefrain 2\nBridge\n  Dritte   Zeile  ';
    expect(lyricLines(text)).toEqual(['Erste Zeile', 'Zweite Zeile', 'Dritte Zeile']);
  });

  test('removes everything in square brackets, also inside a line', () => {
    const text = '[Verse 1: Name] We light the city\nIch gehe heim [Backing: yeah] und bleib\n[Refrain]\n[Chorus] [x2]';
    expect(lyricLines(text)).toEqual(['We light the city', 'Ich gehe heim und bleib']);
  });

  test('handles nested, unclosed and stray square brackets', () => {
    expect(lyricLines('Hallo [a [b] c] Welt\nNoch [offen bis zum Ende\nEinzelne ] Klammer')).toEqual(['Hallo Welt', 'Noch', 'Einzelne Klammer']);
  });

  test('a repeat mark in square brackets still repeats the line', () => {
    expect(lyricLines('Na na [2x]\nLa la [x3]')).toEqual(['Na na', 'Na na', 'La la', 'La la', 'La la']);
  });

  test('writes out repeat marks', () => {
    expect(lyricLines('Oh oh oh (2x)\nNa na x3\nEnde')).toEqual(['Oh oh oh', 'Oh oh oh', 'Na na', 'Na na', 'Na na', 'Ende']);
  });

  test('keeps a line that only looks like a repeat mark', () => {
    expect(lyricLines('2x')).toEqual(['2x']);
  });

  test('strips control and direction characters and bounds the size', () => {
    expect(lyricLines('Hal\u0000lo\u202eWelt')).toEqual(['HalloWelt']);
    expect(lyricLines('Zeile\n'.repeat(5000)).length).toBe(MAX_LYRIC_LINES);
    expect(lyricLines('x'.repeat(500))[0].length).toBe(200);
  });

  test('words compare without case, accents or punctuation', () => {
    expect(normalizeWord('Größer!')).toBe('grosser');
    expect(normalizeWord('Café,')).toBe('cafe');
    expect(normalizeWord('...')).toBe('');
  });
});

describe('LRC', () => {
  test('reads times, skips metadata and word tags, sorts lines', () => {
    const lines = parseLrc('[ar:Band]\n[00:12.50]Zweite <00:13.00>Zeile\n[00:03.2]Erste\n[01:02:5]Dritte\nohne Zeit');
    expect(lines.map((line) => [line.start, line.text])).toEqual([
      [3.2, 'Erste'],
      [12.5, 'Zweite Zeile'],
      [62.5, 'Dritte'],
    ]);
  });

  test('bracketed notes in LRC lines are removed as well', () => {
    expect(parseLrc('[00:10.00][Chorus] Hallo [yeah] Welt\n[00:12.00][Instrumental]').map((line) => [line.start, line.text])).toEqual([[10, 'Hallo Welt']]);
  });

  test('a line with several times appears at each of them', () => {
    expect(parseLrc('[00:10.00][00:40.00]Refrain').map((line) => line.start)).toEqual([10, 40]);
  });

  test('round-trips, applying an offset and leaving untimed lines out', () => {
    const text = formatLrc(
      [
        { text: 'A', start: 1.234, end: null, confidence: 1 },
        { text: 'B', start: null, end: null, confidence: 0 },
        { text: 'C', start: 65.5, end: null, confidence: 1 },
      ],
      0.5,
    );
    expect(text).toBe('[00:01.73]A\n[01:06.00]C');
    expect(parseLrc(text).map((line) => line.start)).toEqual([1.73, 66]);
  });

  test('recognizes LRC text', () => {
    expect(looksLikeLrc('[00:01.00]Hallo')).toBe(true);
    expect(looksLikeLrc('[Refrain]\nHallo')).toBe(false);
  });
});

describe('language from the lyrics', () => {
  test('recognizes common languages', () => {
    expect(guessLanguage('Ich bin nicht mehr da\nund du weißt es nicht\nwir sind der Wind und das Meer')).toBe('de');
    expect(guessLanguage('We light the city with the sound of our hearts\nand you know that I love you')).toBe('en');
    expect(guessLanguage('Yo no sé si es amor\npero tú eres la luz de mi vida\ny que más da')).toBe('es');
    expect(guessLanguage('Je ne sais pas pourquoi\nmais tu es dans mon coeur et je pense à toi')).toBe('fr');
  });

  test('stays undecided for too little text', () => {
    expect(guessLanguage('Oh oh oh')).toBeNull();
    expect(guessLanguage('')).toBeNull();
  });
});
