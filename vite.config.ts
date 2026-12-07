import { defaultClientConditions, defineConfig, type Plugin } from 'vite';

// The production build is a static, offline-capable page: no remote resources, no inline
// scripts or styles. Audio and images only ever come from local files via blob: URLs.
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "require-trusted-types-for 'script'",
].join('; ');

// Injected at build time only: Vite's dev server relies on inline styles for HMR.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}

export default defineConfig({
  plugins: [contentSecurityPolicy()],
  // Inline (empty) PostCSS config stops Vite from picking up config files in parent folders.
  css: { postcss: {} },
  // The lyrics recognizer serves the ONNX runtime's .mjs/.wasm itself (recognizer.worker.ts), so
  // the runtime build without an embedded second copy (and its 27 MB fallback .wasm) suffices.
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
  // Pre-bundle dependencies that are only imported lazily (exporter, lyrics worker); otherwise
  // the dev server discovers them on first use and reloads the page mid-task.
  optimizeDeps: { include: ['mediabunny', '@huggingface/transformers'] },
  worker: {
    rolldownOptions: {
      output: {
        // Some hosts send .mjs as text/plain, which browsers refuse to import as a module; the
        // ONNX runtime loader (imported by URL in the recognizer worker) ships as .js instead.
        assetFileNames: (asset) =>
          asset.names.some((name) => name.endsWith('.mjs')) ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]',
      },
    },
  },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  build: { target: 'es2022' },
});
