import { describe, expect, test } from 'vitest';
import { splitArtist } from './info';

describe('song info for the device preview', () => {
  test('"Künstler - Titel" file names give the artist and the title', () => {
    expect(splitArtist('Die Band - Mein Lied')).toEqual({ artist: 'Die Band', title: 'Mein Lied' });
    expect(splitArtist('  Duo – Erster Teil – Live ')).toEqual({ artist: 'Duo', title: 'Erster Teil – Live' });
    expect(splitArtist('Solo — Song')).toEqual({ artist: 'Solo', title: 'Song' });
  });

  test('without a separator only the title is known', () => {
    expect(splitArtist('Mein-Lied')).toEqual({ artist: null, title: 'Mein-Lied' });
    expect(splitArtist('')).toEqual({ artist: null, title: '' });
  });
});
