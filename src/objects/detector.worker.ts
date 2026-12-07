// Finds the objects and areas in a picture (panoptic segmentation) off the main thread, with
// the model and runtime served from this site: the picture never leaves the device.
import { AutoImageProcessor, AutoModelForImageSegmentation, RawImage, type Tensor } from '@huggingface/transformers';
import { useLocalRuntime } from '../ml/runtime';
import { panopticSegments } from './panoptic';
import { DETECTION_MODEL, type DetectedSegment, type DetectionMessage, type DetectionRequest } from './protocol';

interface WorkerScope {
  onmessage: ((event: MessageEvent<DetectionRequest>) => void) | null;
  postMessage(message: DetectionMessage, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;
const post = (message: DetectionMessage, transfer: Transferable[] = []) => scope.postMessage(message, transfer);

const INPUT_SIZE = { shortest_edge: 480, longest_edge: 640 };

scope.onmessage = (event) => {
  void detect(event.data).catch((error: unknown) => post({ type: 'error', message: error instanceof Error ? error.message : String(error) }));
};

async function detect({ pixels, width, height, modelBase }: DetectionRequest): Promise<void> {
  await useLocalRuntime(modelBase, (loaded, total) => post({ type: 'loading', loaded, total }));
  // Processor and model are loaded on their own instead of through pipeline(), which also
  // probes for tokenizer files: hosts that answer missing files with the app page would
  // hand it an HTML page as JSON.
  const [processor, model] = await Promise.all([
    AutoImageProcessor.from_pretrained(DETECTION_MODEL),
    // Half precision: the 8-bit file is smaller, but its mask stage is broken (masks miss most of
    // each object); fp16 gives the same masks as full precision at half the download.
    AutoModelForImageSegmentation.from_pretrained(DETECTION_MODEL, { device: 'wasm', dtype: 'fp16' }),
  ]);
  // The model was trained at 800 px, but its mask stage then needs more memory than the
  // WebAssembly heap has; at this size it fits and runs in a few seconds.
  (processor as unknown as { size: unknown }).size = INPUT_SIZE;
  post({ type: 'analyzing' });
  const inputs = await processor(new RawImage(pixels, width, height, 4));
  const { logits, pred_masks: masks } = (await model(inputs)) as { logits: Tensor; pred_masks: Tensor };
  const [, queries, maskHeight, maskWidth] = masks.dims;
  const found = panopticSegments(
    { logits: logits.data as Float32Array, masks: masks.data as Float32Array, queries, maskWidth, maskHeight },
    width,
    height,
  );
  const segments: DetectedSegment[] = found.map(({ labelId, score, mask }) => ({ category: labelId, score, mask }));
  post({ type: 'result', segments }, segments.map((segment) => segment.mask.buffer));
}
