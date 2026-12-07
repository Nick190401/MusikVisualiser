import { describe, expect, test } from 'vitest';
import { History } from './history';

describe('history', () => {
  test('goes back and forth through recorded states', () => {
    const history = new History('a');
    history.record('b');
    history.record('c');
    expect(history.undo()).toBe('b');
    expect(history.undo()).toBe('a');
    expect(history.undo()).toBeNull();
    expect(history.redo()).toBe('b');
    expect(history.present).toBe('b');
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(true);
  });

  test('a new change drops what was undone', () => {
    const history = new History(1);
    history.record(2);
    history.undo();
    history.record(3);
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toBe(1);
  });

  test('keeps only the most recent steps', () => {
    const history = new History(0, 3);
    for (let i = 1; i <= 10; i++) history.record(i);
    expect([history.undo(), history.undo(), history.undo(), history.undo()]).toEqual([9, 8, 7, null]);
  });

  test('reset forgets everything', () => {
    const history = new History('a');
    history.record('b');
    history.reset('x');
    expect(history.canUndo).toBe(false);
    expect(history.present).toBe('x');
  });
});
