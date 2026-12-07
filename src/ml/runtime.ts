// Shared set-up of the model runtime inside the workers: models and the WebAssembly runtime
// come from this site only and run on one CPU thread, so nothing leaves the device.
import { env } from '@huggingface/transformers';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Die Laufzeit konnte nicht geladen werden (HTTP ${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * A fetch that counts the bytes of model files as they arrive. The library's own progress
 * reports cannot be used: asking for them makes it download every local model file one extra
 * time just to learn its size.
 */
function countingFetch(modelBase: string, report: (loaded: number, total: number) => void): typeof fetch {
  const models = new URL(modelBase, self.location.origin).href;
  const files = new Map<string, { loaded: number; total: number }>();
  return async (input, init) => {
    const response = await fetch(input, init);
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, self.location.origin).href;
    if (!response.ok || !response.body || !url.startsWith(models)) return response;
    const file = { loaded: 0, total: Number(response.headers.get('content-length')) || 0 };
    files.set(url, file);
    const counted = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          file.loaded += chunk.byteLength;
          let loaded = 0;
          let total = 0;
          for (const entry of files.values()) {
            loaded += entry.loaded;
            total += Math.max(entry.total, entry.loaded);
          }
          report(loaded, total);
          controller.enqueue(chunk);
        },
      }),
    );
    return new Response(counted, { status: response.status, statusText: response.statusText, headers: response.headers });
  };
}

/**
 * Points the library at the model folder on this site (a path, not a URL) and reports the
 * download of its files. Do not pass the library a progress_callback (see countingFetch).
 */
export async function useLocalRuntime(modelBase: string, onDownload: (loaded: number, total: number) => void): Promise<void> {
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  // A path: the library only checks for optional model files on plain paths.
  env.localModelPath = modelBase;
  env.useWasmCache = false;
  env.fetch = countingFetch(modelBase, onDownload);
  const wasm = env.backends.onnx.wasm;
  if (wasm) {
    wasm.wasmPaths = { mjs: ortMjs, wasm: ortWasm };
    wasm.numThreads = 1;
    // Handed over as bytes: some hosts send .wasm as text/plain, which breaks streaming compilation.
    wasm.wasmBinary ??= await fetchBytes(ortWasm);
  }
}
