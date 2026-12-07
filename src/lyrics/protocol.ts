/** Messages and timing rules shared by the page and the speech recognition worker. */

export interface RecognitionRequest {
  /** Mono samples at {@link RECOGNITION_RATE} Hz. */
  readonly audio: Float32Array;
  /** ISO 639-1 code, or null to let the model detect the language. */
  readonly language: string | null;
  /** Path on this site of the folder that holds the model files (a path, not a URL: the
   * library only checks for optional model files on plain paths). */
  readonly modelBase: string;
}

export interface RecognizedWord {
  readonly text: string;
  /** Seconds from the start of the track. */
  readonly start: number;
  readonly end: number;
}

export type RecognitionMessage =
  | { readonly type: 'loading'; readonly loaded: number; readonly total: number }
  | { readonly type: 'progress'; readonly done: number; readonly total: number }
  | { readonly type: 'result'; readonly words: readonly RecognizedWord[] }
  | { readonly type: 'error'; readonly message: string };

export const RECOGNITION_RATE = 16_000;

/** Served from public/models (see scripts/fetch-model.mjs), never from another site. */
export const RECOGNITION_MODEL = 'onnx-community/whisper-base_timestamped';

/**
 * Seconds the model's word times trail the voice. Measured against a speech synthesizer's own
 * word boundaries in two test recordings (two voices, two speaking rates): word starts came out
 * 0.21 s and 0.25 s late on average, and never early.
 */
export const RECOGNITION_LAG = 0.2;

/** A track time as the model reports it, moved onto the voice. */
export function voiceTime(modelTime: number): number {
  return Math.max(0, modelTime - RECOGNITION_LAG);
}

const WINDOW_SECONDS = 28;
const WINDOW_OVERLAP = 6;

export interface RecognitionWindow {
  /** Seconds into the track. */
  readonly start: number;
  readonly end: number;
  /** Words starting in [keepFrom, keepUntil) are taken from this window. */
  readonly keepFrom: number;
  readonly keepUntil: number;
}

/**
 * The model hears at most 30 s at a time, so longer audio is cut into overlapping windows. A word
 * cut by a window edge comes out garbled or invented, so each window keeps only the words that
 * start in its middle part; the neighbouring window, which hears them whole, supplies the rest.
 */
export function recognitionWindows(duration: number): RecognitionWindow[] {
  const stride = WINDOW_SECONDS - WINDOW_OVERLAP;
  const count = 1 + Math.max(0, Math.ceil((duration - WINDOW_SECONDS) / stride));
  return Array.from({ length: count }, (_, i) => {
    const start = i * stride;
    return {
      start,
      end: Math.min(duration, start + WINDOW_SECONDS),
      keepFrom: i === 0 ? 0 : start + WINDOW_OVERLAP / 2,
      keepUntil: i === count - 1 ? Number.POSITIVE_INFINITY : start + stride + WINDOW_OVERLAP / 2,
    };
  });
}
