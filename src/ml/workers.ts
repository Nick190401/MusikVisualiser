import recognizerUrl from '../lyrics/recognizer.worker.ts?worker&url';
import detectorUrl from '../objects/detector.worker.ts?worker&url';

/** The bundled workers this page may start; under Trusted Types no other script URL passes. */
const WORKERS = { recognizer: recognizerUrl, detector: detectorUrl } as const;

interface ScriptUrlPolicy {
  createScriptURL(url: string): unknown;
}
let policy: ScriptUrlPolicy | null = null;

function trustedUrl(url: string): string {
  const factory = (globalThis as { trustedTypes?: { createPolicy(name: string, rules: { createScriptURL(input: string): string }): ScriptUrlPolicy } })
    .trustedTypes;
  if (!factory) return url;
  policy ??= factory.createPolicy('app-workers', {
    createScriptURL(input: string): string {
      const resolved = new URL(input, document.baseURI);
      const known = Object.values(WORKERS).some((entry) => new URL(entry, document.baseURI).href === resolved.href);
      if (resolved.origin !== location.origin || !known) throw new TypeError('Unexpected worker URL');
      return resolved.href;
    },
  });
  return policy.createScriptURL(url) as string;
}

/** Starts one of the bundled module workers. */
export function startWorker(name: keyof typeof WORKERS): Worker {
  return new Worker(trustedUrl(WORKERS[name]), { type: 'module' });
}

/** Folder of the model files on this site, as a path. */
export function modelBase(): string {
  return new URL(`${import.meta.env.BASE_URL}models/`, document.baseURI).pathname;
}

/**
 * Whether a model file is deployed (model files are not part of the repository). A missing
 * file may come back as the app's HTML page with status 200, so the type is checked too.
 */
export async function modelFileAvailable(path: string): Promise<boolean> {
  let response: Response;
  try {
    response = await fetch(`${modelBase()}${path}`, { method: 'HEAD' });
  } catch {
    // Offline: the browser cache may still hold the model from an earlier run.
    return true;
  }
  return response.ok && !(response.headers.get('content-type') ?? '').includes('text/html');
}
