import { UserFacingError } from '../errors';
import { modelBase, modelFileAvailable, startWorker } from '../ml/workers';
import { paletteFromPixels } from '../render/coverColors';
import type { ObjectChoice } from './choices';
import { describeCategory } from './labels';
import { DETECTION_MODEL, DETECTION_SIDE, type DetectedSegment, type DetectionMessage, type DetectionRequest } from './protocol';

/** Where something sits in the picture, as fractions of its width and height. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** One object or area found in a picture, ready to be lit. */
export interface PictureObject {
  /** German name, e.g. "Person" or "Himmel". */
  readonly name: string;
  /** A countable thing (person, car) rather than an area (sky, road). */
  readonly thing: boolean;
  /** COCO panoptic category id, see labels.ts. */
  readonly category: number;
  /** Share of the picture it covers, 0..1. */
  readonly area: number;
  readonly box: Box;
  /** The object cut out of the picture (transparent around it), covering `box`. */
  readonly cutout: HTMLCanvasElement;
  /** A blurred copy for the glow, covering `glowBox`. */
  readonly halo: HTMLCanvasElement;
  readonly glowBox: Box;
  /** The object's shape over `box`: white, its alpha the mask, at the detection size. */
  readonly matte: HTMLCanvasElement;
  /** A vivid colour of the object, for lights in the picture's own colours. */
  readonly tone: string;
}

/** Everything found in one picture, largest first. */
export interface PictureObjects {
  readonly objects: readonly PictureObject[];
  /**
   * What the user chose per object, by index in `objects`. It lives with the result, as long
   * as the picture does, so the preview and the export light the same objects.
   */
  readonly choices: Map<number, ObjectChoice>;
}

export interface DetectionProgress {
  /** 'model' while the model loads (the first time about 87 MB), then 'analyzing'. */
  readonly stage: 'model' | 'analyzing';
  /** 0..1 while loading; analysing has no steps. */
  readonly fraction: number;
}

const MAX_SEGMENTS = 100;
const MAX_OBJECTS = 16;
// Smaller pieces are mostly fragments and too small to notice when they light up.
const MIN_AREA = 0.002;
// Cut-outs are made at most this large, which is plenty for the background and bounds memory.
const RENDER_SIDE = 1600;
// The glow reaches this far around an object, relative to its larger side.
const GLOW_MARGIN = 0.25;
// The object's colour is read from a copy this small, like a cover's.
const TONE_SIDE = 48;

/** Whether the object detection model is deployed on this site. */
export function detectionAvailable(): Promise<boolean> {
  return modelFileAvailable(`${DETECTION_MODEL}/onnx/model_fp16.onnx`);
}

/** The bounding box and covered share of a mask (alpha per pixel); null if it is empty. */
export function maskBounds(mask: Uint8Array, width: number, height: number): { box: Box; area: number } | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let covered = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = mask[y * width + x];
      if (alpha === 0) continue;
      covered += alpha / 255;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return {
    box: { x: minX / width, y: minY / height, w: (maxX + 1 - minX) / width, h: (maxY + 1 - minY) / height },
    area: covered / (width * height),
  };
}

/** Checks what came back from the worker: it is our own code, but the data crossed a boundary. */
function validSegments(segments: unknown, pixels: number): DetectedSegment[] {
  if (!Array.isArray(segments)) throw new Error('Unexpected detection result');
  return segments.slice(0, MAX_SEGMENTS).filter(
    (segment: DetectedSegment) =>
      Number.isInteger(segment?.category) && Number.isFinite(segment.score) && segment.mask instanceof Uint8Array && segment.mask.length === pixels,
  );
}

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = Math.max(1, Math.round(width));
  element.height = Math.max(1, Math.round(height));
  const ctx = element.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  return [element, ctx];
}

/** The most striking colour of a cut-out (transparent pixels do not count). */
function toneOf(cutout: HTMLCanvasElement): string {
  const [sample, ctx] = canvas(TONE_SIDE, TONE_SIDE);
  ctx.drawImage(cutout, 0, 0, sample.width, sample.height);
  return paletteFromPixels(ctx.getImageData(0, 0, sample.width, sample.height).data).primary;
}

/** Cuts one object out of the picture and prepares its glow, shape and colour. */
function prepare(
  image: ImageBitmap,
  mask: Uint8Array,
  width: number,
  height: number,
  box: Box,
): { cutout: HTMLCanvasElement; halo: HTMLCanvasElement; glowBox: Box; matte: HTMLCanvasElement; tone: string } {
  // The mask, cropped to the object, as an alpha image.
  const mx = Math.round(box.x * width);
  const my = Math.round(box.y * height);
  const mw = Math.min(width - mx, Math.max(1, Math.round(box.w * width)));
  const mh = Math.min(height - my, Math.max(1, Math.round(box.h * height)));
  const [maskCanvas, maskCtx] = canvas(mw, mh);
  const alpha = maskCtx.createImageData(mw, mh);
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const target = (y * mw + x) * 4;
      alpha.data[target] = 255;
      alpha.data[target + 1] = 255;
      alpha.data[target + 2] = 255;
      alpha.data[target + 3] = mask[(my + y) * width + mx + x];
    }
  }
  maskCtx.putImageData(alpha, 0, 0);

  // The picture inside the mask, at render size.
  const scale = Math.min(1, RENDER_SIDE / Math.max(image.width, image.height));
  const [cutout, cutCtx] = canvas(box.w * image.width * scale, box.h * image.height * scale);
  cutCtx.imageSmoothingQuality = 'high';
  cutCtx.drawImage(maskCanvas, 0, 0, cutout.width, cutout.height);
  cutCtx.globalCompositeOperation = 'source-in';
  cutCtx.drawImage(image, box.x * image.width, box.y * image.height, box.w * image.width, box.h * image.height, 0, 0, cutout.width, cutout.height);

  // The glow: the cut-out shrunk a lot and blown up again, which blurs it in any browser.
  const margin = GLOW_MARGIN * Math.max(box.w * image.width, box.h * image.height);
  const glowW = box.w * image.width + 2 * margin;
  const glowH = box.h * image.height + 2 * margin;
  const [tiny, tinyCtx] = canvas(glowW / 24, glowH / 24);
  tinyCtx.drawImage(cutout, (margin / glowW) * tiny.width, (margin / glowH) * tiny.height, (box.w * image.width / glowW) * tiny.width, (box.h * image.height / glowH) * tiny.height);
  const [halo, haloCtx] = canvas(glowW / 6, glowH / 6);
  haloCtx.imageSmoothingQuality = 'high';
  haloCtx.drawImage(tiny, 0, 0, halo.width, halo.height);
  const glowBox = {
    x: box.x - margin / image.width,
    y: box.y - margin / image.height,
    w: glowW / image.width,
    h: glowH / image.height,
  };
  return { cutout, halo, glowBox, matte: maskCanvas, tone: toneOf(cutout) };
}

/** Turns the worker's segments into lit-ready objects, largest first. */
export function buildObjects(image: ImageBitmap, segments: readonly DetectedSegment[], width: number, height: number): PictureObjects {
  const found = segments
    .map((segment) => ({ segment, bounds: maskBounds(segment.mask, width, height) }))
    .filter((entry): entry is { segment: DetectedSegment; bounds: { box: Box; area: number } } => entry.bounds !== null && entry.bounds.area >= MIN_AREA)
    .sort((a, b) => b.bounds.area - a.bounds.area)
    .slice(0, MAX_OBJECTS);
  return {
    objects: found.map(({ segment, bounds }) => ({
      ...describeCategory(segment.category),
      category: segment.category,
      area: bounds.area,
      box: bounds.box,
      ...prepare(image, segment.mask, width, height, bounds.box),
    })),
    choices: new Map(),
  };
}

/** The picture scaled down for the model, as RGBA pixels. */
function analysisPixels(image: ImageBitmap): { pixels: Uint8ClampedArray; width: number; height: number } {
  const scale = Math.min(1, DETECTION_SIDE / Math.max(image.width, image.height));
  const [element, ctx] = canvas(image.width * scale, image.height * scale);
  ctx.drawImage(image, 0, 0, element.width, element.height);
  return { pixels: ctx.getImageData(0, 0, element.width, element.height).data, width: element.width, height: element.height };
}

/**
 * Finds the objects and areas in a picture. Runs in a worker on this device; the promise
 * rejects with an AbortError when `signal` fires, which stops the worker.
 */
export function findObjects(image: ImageBitmap, onProgress: (progress: DetectionProgress) => void, signal: AbortSignal): Promise<PictureObjects> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Abgebrochen', 'AbortError'));
      return;
    }
    const { pixels, width, height } = analysisPixels(image);
    const worker = startWorker('detector');
    const finish = () => {
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => {
      finish();
      reject(new DOMException('Abgebrochen', 'AbortError'));
    };
    signal.addEventListener('abort', abort);
    worker.onmessage = (event: MessageEvent<DetectionMessage>) => {
      const message = event.data;
      if (message.type === 'loading') {
        onProgress({ stage: 'model', fraction: message.total > 0 ? message.loaded / message.total : 0 });
      } else if (message.type === 'analyzing') {
        onProgress({ stage: 'analyzing', fraction: 0 });
      } else if (message.type === 'result') {
        finish();
        try {
          resolve(buildObjects(image, validSegments(message.segments, width * height), width, height));
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      } else {
        finish();
        reject(new UserFacingError(`Die Objekterkennung ist fehlgeschlagen: ${message.message}`));
      }
    };
    worker.onerror = (event) => {
      finish();
      reject(new UserFacingError(`Die Objekterkennung konnte nicht starten: ${event.message || 'unbekannter Fehler'}`));
    };
    const request: DetectionRequest = { pixels, width, height, modelBase: modelBase() };
    worker.postMessage(request, [pixels.buffer]);
  });
}
