// Speech recognition off the main thread. Runs Whisper (ONNX) on the CPU via WebAssembly with
// the model and runtime served from this site: audio and text never leave the device.
import { pipeline } from '@huggingface/transformers';
import { useLocalRuntime } from '../ml/runtime';
import {
  RECOGNITION_MODEL,
  RECOGNITION_RATE,
  recognitionWindows,
  voiceTime,
  type RecognitionMessage,
  type RecognitionRequest,
  type RecognizedWord,
} from './protocol';

interface WorkerScope {
  onmessage: ((event: MessageEvent<RecognitionRequest>) => void) | null;
  postMessage(message: RecognitionMessage): void;
}
const scope = self as unknown as WorkerScope;
const post = (message: RecognitionMessage) => scope.postMessage(message);

interface WordChunk {
  readonly text: string;
  readonly timestamp: readonly [number, number | null];
}

scope.onmessage = (event) => {
  void recognize(event.data).catch((error: unknown) => post({ type: 'error', message: error instanceof Error ? error.message : String(error) }));
};

async function recognize({ audio, language, modelBase }: RecognitionRequest): Promise<void> {
  await useLocalRuntime(modelBase, (loaded, total) => post({ type: 'loading', loaded, total }));
  const transcribe = await pipeline('automatic-speech-recognition', RECOGNITION_MODEL, { device: 'wasm', dtype: 'q8' });

  // Windows are cut here instead of by the pipeline's own chunking, whose word timestamps are
  // unreliable; each window also gives a progress and cancel point.
  const windows = recognitionWindows(audio.length / RECOGNITION_RATE);
  const words: RecognizedWord[] = [];
  for (const [i, window] of windows.entries()) {
    const slice = audio.subarray(Math.round(window.start * RECOGNITION_RATE), Math.round(window.end * RECOGNITION_RATE));
    const output = (await transcribe(slice, {
      return_timestamps: 'word',
      task: 'transcribe',
      ...(language ? { language } : {}),
    })) as { chunks?: readonly WordChunk[] };
    for (const chunk of output.chunks ?? []) {
      const [start, end] = chunk.timestamp;
      if (!Number.isFinite(start)) continue;
      const at = window.start + start;
      if (at < window.keepFrom || at >= window.keepUntil) continue;
      words.push({ text: chunk.text, start: voiceTime(at), end: voiceTime(window.start + Math.max(start, end ?? start)) });
    }
    post({ type: 'progress', done: i + 1, total: windows.length });
  }
  post({ type: 'result', words });
}
