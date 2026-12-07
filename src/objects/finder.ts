import { messageOf } from '../errors';
import { detectionAvailable, findObjects, type DetectionProgress, type PictureObjects } from './detect';

export type FinderState =
  | { readonly status: 'running'; readonly progress: DetectionProgress | null }
  | { readonly status: 'done'; readonly found: PictureObjects }
  | { readonly status: 'failed'; readonly message: string; readonly missingModel: boolean }
  | { readonly status: 'cancelled' };

/**
 * Runs object detection for pictures, one at a time, and remembers the result per picture:
 * the Canvas tab swaps the background for the cover and back, which then needs no new run.
 * Fires 'change' whenever a state changes.
 */
export class ObjectFinder extends EventTarget {
  private readonly states = new WeakMap<ImageBitmap, FinderState>();
  private job: { readonly image: ImageBitmap; readonly controller: AbortController } | null = null;

  /** `results` is shared with the renderers, which light what is found. */
  constructor(private readonly results: WeakMap<ImageBitmap, PictureObjects>) {
    super();
  }

  state(image: ImageBitmap): FinderState | null {
    return this.states.get(image) ?? null;
  }

  /** Starts detection for `image` unless it already ran or is running; stops any other run. */
  start(image: ImageBitmap): void {
    const current = this.states.get(image);
    if (current?.status === 'running' || current?.status === 'done') return;
    // A run for another picture gives way and starts again when that picture is shown. The new
    // run is in place before anyone hears of the change, so a listener that starts the shown
    // picture again finds it running instead of starting a second worker.
    const previous = this.job;
    const controller = new AbortController();
    this.job = { image, controller };
    this.states.set(image, { status: 'running', progress: null });
    if (previous) {
      previous.controller.abort();
      this.states.delete(previous.image);
    }
    this.dispatchEvent(new Event('change'));
    void this.run(image, controller.signal);
  }

  /** Stops the current run at the user's request; it stays stopped until started again. */
  cancel(): void {
    this.stop(true);
  }

  /** Stops the current run because it is no longer needed; showing the picture again restarts it. */
  pause(): void {
    this.stop(false);
  }

  private stop(byUser: boolean): void {
    if (!this.job) return;
    const { image, controller } = this.job;
    this.job = null;
    controller.abort();
    if (byUser) {
      this.set(image, { status: 'cancelled' });
    } else {
      this.states.delete(image);
      this.dispatchEvent(new Event('change'));
    }
  }

  private async run(image: ImageBitmap, signal: AbortSignal): Promise<void> {
    try {
      const available = await detectionAvailable();
      if (signal.aborted) return;
      if (!available) {
        this.finish(image, { status: 'failed', message: 'Das Erkennungsmodell liegt nicht auf diesem Server.', missingModel: true });
        return;
      }
      const found = await findObjects(image, (progress) => this.job?.image === image && this.set(image, { status: 'running', progress }), signal);
      if (signal.aborted) return;
      this.results.set(image, found);
      this.finish(image, { status: 'done', found });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      console.error(error);
      this.finish(image, { status: 'failed', message: messageOf(error, 'Die Objekterkennung ist fehlgeschlagen.'), missingModel: false });
    }
  }

  private finish(image: ImageBitmap, state: FinderState): void {
    if (this.job?.image === image) this.job = null;
    this.set(image, state);
  }

  private set(image: ImageBitmap, state: FinderState): void {
    this.states.set(image, state);
    this.dispatchEvent(new Event('change'));
  }
}
