import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { PictureObjects } from './detect';
import { ObjectFinder } from './finder';

const runs: { image: ImageBitmap; signal: AbortSignal }[] = [];

vi.mock('./detect', () => ({
  detectionAvailable: async () => true,
  // Never settles by itself: the tests look at how many runs started and which were stopped.
  findObjects: (image: ImageBitmap, _onProgress: unknown, signal: AbortSignal) => {
    runs.push({ image, signal });
    return new Promise<PictureObjects>(() => {});
  },
}));

const picture = () => ({}) as ImageBitmap;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Like the object light status rows in the editor: each starts the search for the shown picture. */
function showIn(finder: ObjectFinder, rows: number, shown: () => ImageBitmap): void {
  for (let i = 0; i < rows; i++) {
    finder.addEventListener('change', () => {
      if (!finder.state(shown())) finder.start(shown());
    });
  }
}

describe('object finder', () => {
  beforeEach(() => {
    runs.length = 0;
  });

  test('switching the picture during a search starts exactly one new search and stops the old one', async () => {
    const finder = new ObjectFinder(new WeakMap());
    const first = picture();
    const second = picture();
    let shown = first;
    showIn(finder, 2, () => shown);

    finder.start(first);
    await settle();
    expect(runs.map((run) => run.image)).toEqual([first]);

    shown = second;
    finder.start(second);
    await settle();
    expect(runs.map((run) => run.image)).toEqual([first, second]);
    expect(runs[0].signal.aborted).toBe(true);
    expect(finder.state(second)?.status).toBe('running');
  });

  test('cancel stops the search that is running', async () => {
    const finder = new ObjectFinder(new WeakMap());
    const first = picture();
    const second = picture();
    let shown = first;
    showIn(finder, 2, () => shown);

    finder.start(first);
    shown = second;
    finder.start(second);
    await settle();
    finder.cancel();
    expect(runs.every((run) => run.signal.aborted)).toBe(true);
    expect(finder.state(second)?.status).toBe('cancelled');
  });

  test('a picture that is searched or done is not searched again', async () => {
    const finder = new ObjectFinder(new WeakMap());
    const only = picture();
    finder.start(only);
    finder.start(only);
    await settle();
    expect(runs).toHaveLength(1);
  });
});
