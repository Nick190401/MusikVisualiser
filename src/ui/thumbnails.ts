import { DemoFrame } from '../audio/demo';
import { Renderer } from '../render/renderer';
import type { Scene } from '../scene/scene';

const WARMUP_FRAMES = 40;
const DT = 1 / 30;
const SEED = 1;

interface Job {
  readonly key: string;
  readonly scene: () => Scene;
  readonly target: HTMLCanvasElement;
}

/** Image slots of a thumbnail scene, filled per job. */
export interface ThumbnailImages {
  readonly images: Map<string, ImageBitmap>;
  background: ImageBitmap | null;
}

export interface ThumbnailOptions {
  readonly width: number;
  readonly height: number;
  /** Puts pictures into the scene's image layers and image background. */
  readonly fill?: (scene: Scene, slots: ThumbnailImages) => void;
}

/**
 * Renders preset previews with one shared off-screen renderer and a synthetic signal.
 * Work runs one preset per task, off the animation frame, so the UI stays responsive.
 */
export class Thumbnails {
  private renderer: Renderer | null = null;
  private readonly slots = {
    images: new Map<string, ImageBitmap>(),
    background: null as ImageBitmap | null,
    title: 'Songtitel',
    lyrics: null,
    objects: new WeakMap(),
  };
  private readonly cache = new Map<string, HTMLCanvasElement>();
  private readonly queue: Job[] = [];
  private scheduled = false;

  constructor(private readonly options: ThumbnailOptions = { width: 320, height: 180 }) {}

  /** Draws the preview into `target` now if cached, otherwise as soon as it is rendered. */
  request(key: string, scene: () => Scene, target: HTMLCanvasElement): void {
    target.width = this.options.width;
    target.height = this.options.height;
    const cached = this.cache.get(key);
    if (cached) {
      target.getContext('2d')?.drawImage(cached, 0, 0);
      return;
    }
    this.queue.push({ key, scene, target });
    this.schedule();
  }

  /** Forgets a preview whose scene changed (e.g. an overwritten user preset). */
  invalidate(key: string): void {
    this.cache.delete(key);
  }

  /** Forgets every preview, e.g. after the pictures used by `fill` changed. */
  invalidateAll(): void {
    this.cache.clear();
    this.queue.length = 0;
  }

  private schedule(): void {
    if (this.scheduled || this.queue.length === 0) return;
    this.scheduled = true;
    setTimeout(() => {
      this.scheduled = false;
      const job = this.queue.shift();
      if (job) this.render(job);
      this.schedule();
    }, 0);
  }

  private render(job: Job): void {
    const { width, height } = this.options;
    let image = this.cache.get(job.key);
    if (!image) {
      if (!this.renderer) {
        this.renderer = new Renderer(document.createElement('canvas'), this.slots, SEED);
        this.renderer.resize(width, height);
      }
      const renderer = this.renderer;
      const scene = job.scene();
      this.slots.images.clear();
      this.slots.background = null;
      this.options.fill?.(scene, this.slots);
      const frame = new DemoFrame();
      renderer.clearTrails();
      for (let i = 0; i < WARMUP_FRAMES; i++) {
        const time = i * DT;
        frame.update(time, DT);
        renderer.render(scene, frame, time, DT);
      }
      image = document.createElement('canvas');
      image.width = width;
      image.height = height;
      image.getContext('2d')?.drawImage(renderer.canvas, 0, 0);
      this.cache.set(job.key, image);
    }
    job.target.getContext('2d')?.drawImage(image, 0, 0);
  }
}
