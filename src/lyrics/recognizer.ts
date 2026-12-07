import { UserFacingError } from '../errors';
import { probeDuration } from '../export/media';
import { modelBase, modelFileAvailable, startWorker } from '../ml/workers';
import {
  RECOGNITION_MODEL,
  RECOGNITION_RATE,
  type RecognitionMessage,
  type RecognitionRequest,
  type RecognizedWord,
} from './protocol';

/** Longer tracks would keep the CPU busy for many minutes. */
export const MAX_RECOGNITION_SECONDS = 15 * 60;
const MAX_FILE_BYTES = 1024 ** 3;

export interface RecognitionProgress {
  /** 'model' while the model loads (first run downloads about 100 MB), then 'listening'. */
  readonly stage: 'model' | 'listening';
  /** 0..1 */
  readonly fraction: number;
}

/** Whether the speech model is deployed on this site. */
export function modelAvailable(): Promise<boolean> {
  return modelFileAvailable(`${RECOGNITION_MODEL}/onnx/encoder_model_quantized.onnx`);
}

const tooLong = () => new UserFacingError('Für die automatische Erkennung ist der Titel zu lang (höchstens 15 Minuten).');

/** Decodes a track to mono samples at the rate the recognizer expects. */
export async function decodeForRecognition(file: File): Promise<Float32Array> {
  if (file.size > MAX_FILE_BYTES) throw new UserFacingError('Die Audiodatei ist zu groß (höchstens 1 GB).');
  // Checked from the metadata first, so an overlong file is never decoded in full.
  if ((await probeDuration(file)) > MAX_RECOGNITION_SECONDS) throw tooLong();
  let decoded: AudioBuffer;
  try {
    decoded = await new OfflineAudioContext(1, 1, RECOGNITION_RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new UserFacingError('Die Audiodatei konnte nicht dekodiert werden.');
  }
  if (decoded.duration > MAX_RECOGNITION_SECONDS) throw tooLong();
  const mono = new Float32Array(decoded.length);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const channel = decoded.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / decoded.numberOfChannels;
  }
  return mono;
}

/**
 * Recognizes sung or spoken words with their times. Runs in a worker on this device; the
 * returned promise rejects with an AbortError when `signal` fires, which stops the worker.
 */
export function recognizeWords(
  audio: Float32Array,
  language: string | null,
  onProgress: (progress: RecognitionProgress) => void,
  signal: AbortSignal,
): Promise<RecognizedWord[]> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Abgebrochen', 'AbortError'));
      return;
    }
    const worker = startWorker('recognizer');
    const finish = () => {
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => {
      finish();
      reject(new DOMException('Abgebrochen', 'AbortError'));
    };
    signal.addEventListener('abort', abort);
    worker.onmessage = (event: MessageEvent<RecognitionMessage>) => {
      const message = event.data;
      if (message.type === 'loading') {
        onProgress({ stage: 'model', fraction: message.total > 0 ? message.loaded / message.total : 0 });
      } else if (message.type === 'progress') {
        onProgress({ stage: 'listening', fraction: message.done / message.total });
      } else if (message.type === 'result') {
        finish();
        resolve([...message.words]);
      } else {
        finish();
        reject(new UserFacingError(`Die Erkennung ist fehlgeschlagen: ${message.message}`));
      }
    };
    worker.onerror = (event) => {
      finish();
      reject(new UserFacingError(`Die Erkennung konnte nicht starten: ${event.message || 'unbekannter Fehler'}`));
    };
    const request: RecognitionRequest = { audio, language, modelBase: modelBase() };
    worker.postMessage(request, [audio.buffer]);
  });
}
