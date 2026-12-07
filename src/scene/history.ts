/**
 * Undo and redo over whole states. The caller records a state once a change has settled
 * (edits happen in place, so only the state after a change can be seen) and gets earlier or
 * later states back. States must not be changed after recording; the caller copies them.
 */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private current: T;

  constructor(
    initial: T,
    private readonly limit = 60,
  ) {
    this.current = initial;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** The state undo would go back from. */
  get present(): T {
    return this.current;
  }

  /** A new state after a change; anything that was undone is dropped. */
  record(state: T): void {
    this.past.push(this.current);
    if (this.past.length > this.limit) this.past.shift();
    this.current = state;
    this.future = [];
  }

  /** Starts over from `state`, e.g. after loading a stored scene. */
  reset(state: T): void {
    this.past = [];
    this.future = [];
    this.current = state;
  }

  undo(): T | null {
    const previous = this.past.pop();
    if (previous === undefined) return null;
    this.future.push(this.current);
    this.current = previous;
    return previous;
  }

  redo(): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(this.current);
    this.current = next;
    return next;
  }
}
