// DOM is built with createElement/textContent only: user-provided strings (file and
// preset names, text layers) never pass through an HTML parser.

type Child = Node | string | null | undefined | false;
type AttrValue = string | number | boolean | null | undefined;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, AttrValue> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (name === 'class') el.className = String(value);
    else el.setAttribute(name, value === true ? '' : String(value));
  }
  for (const child of children) if (child !== null && child !== undefined && child !== false) el.append(child);
  return el;
}

let counter = 0;
export function uid(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICONS = {
  play: { d: 'M7 4.5v15l12.5-7.5z', fill: true },
  pause: { d: 'M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z', fill: true },
  previous: { d: 'M5.5 5h2.5v14H5.5zM19 5v14l-9.5-7z', fill: true },
  next: { d: 'M16 5h2.5v14H16zM5 5v14l9.5-7z', fill: true },
  volume: { d: 'M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12' },
  mute: { d: 'M4 9h4l5-4v14l-5-4H4zM17 9.5l5 5M22 9.5l-5 5' },
  fullscreen: { d: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5' },
  fullscreenExit: { d: 'M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5' },
  hide: {
    d: 'M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-3.2 3.8M6.6 7.6C4.2 9.2 3 12 3 12s4 6 9 6a9.3 9.3 0 0 0 4.1-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  },
  sliders: { d: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4' },
  plus: { d: 'M12 5v14M5 12h14' },
  trash: { d: 'M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5' },
  up: { d: 'M6 15l6-6 6 6' },
  down: { d: 'M6 9l6 6 6-6' },
  copy: { d: 'M9 9h11v11H9zM15 9V4H4v11h5' },
  shuffle: { d: 'M16 4h4v4M4 20L20 4M20 16v4h-4M14.5 14.5L20 20M4 4l5 5' },
  reset: { d: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5' },
  download: { d: 'M12 4v11M7 10.5l5 5 5-5M5 20h14' },
  upload: { d: 'M12 20V9M7 13.5l5-5 5 5M5 4h14' },
  close: { d: 'M6 6l12 12M18 6L6 18' },
  mic: { d: 'M12 3.5a3 3 0 0 0-3 3v5.5a3 3 0 0 0 6 0V6.5a3 3 0 0 0-3-3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3' },
  monitor: { d: 'M3 4.5h18v11.5H3zM8 20h8M12 16v4' },
  music: { d: 'M9 18V5.5l11-2V16M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
  film: { d: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4' },
  image: { d: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15 9.5h.01' },
  phone: { d: 'M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2zM10.5 18.5h3' },
  eye: { d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z' },
  layers: { d: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5' },
  sun: { d: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' },
  wave: { d: 'M2 12h2l2-5 3 10 3-14 3 16 3-11 2 4h2' },
  grid: { d: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' },
  bars: { d: 'M5 20v-7M9.5 20V6M14 20v-9M18.5 20V9' },
  radial: { d: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22M4.9 4.9l2.5 2.5M16.6 16.6l2.5 2.5M4.9 19.1l2.5-2.5M16.6 7.4l2.5-2.5' },
  waveform: { d: 'M2 12c1.5 0 1.5-6 3-6s1.5 12 3 12 1.5-14 3-14 1.5 16 3 16 1.5-12 3-12 1.5 6 3 6' },
  particles: { d: 'M5 7h.01M10 4h.01M17 6h.01M7 13h.01M13 11h.01M19 13h.01M5 19h.01M11 18h.01M17 19h.01', width: 3 },
  rings: { d: 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z' },
  geometry: { d: 'M12 3l8.5 5v8L12 21l-8.5-5V8zM12 8.5l3.5 6h-7z' },
  solid: { d: 'M12 2.5l8.5 4.75v9.5L12 21.5l-8.5-4.75v-9.5zM3.5 7.25L12 12l8.5-4.75M12 12v9.5' },
  curves: { d: 'M3 12c0-3.5 2.5-5.5 4.5-5.5S11 8.5 12 12s2.5 5.5 4.5 5.5S21 15.5 21 12s-2.5-5.5-4.5-5.5S13 8.5 12 12s-2.5 5.5-4.5 5.5S3 15.5 3 12z' },
  landscape: { d: 'M2 18l6-7 4 4 3-3 7 6M2 21h20' },
  text: { d: 'M5 7V5h14v2M12 5v14M9 19h6' },
  playhead: { d: 'M12 6v15M8 3h8l-4 4.5z' },
  lyrics: { d: 'M4 6h11M4 10h11M4 14h6M17 18V8.5l4-1.5M17 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z' },
  check: { d: 'M5 12.5l4.5 4.5L19 7.5' },
  undo: { d: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11' },
  redo: { d: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13' },
  help: { d: 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01' },
  arrowRight: { d: 'M5 12h14M13 6l6 6-6 6' },
  arrowLeft: { d: 'M19 12H5M11 6l-6 6 6 6' },
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName): SVGSVGElement {
  const def: { d: string; fill?: boolean; width?: number } = ICONS[name];
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'icon');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', def.d);
  if (def.fill) {
    path.setAttribute('fill', 'currentColor');
  } else {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', String(def.width ?? 2));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
  }
  svg.append(path);
  return svg;
}

export function button(
  content: Child | Child[],
  onClick: (event: MouseEvent) => void,
  attrs: Record<string, AttrValue> = {},
): HTMLButtonElement {
  const el = h('button', { type: 'button', ...attrs }, ...(Array.isArray(content) ? content : [content]));
  el.addEventListener('click', onClick);
  return el;
}

export function iconButton(
  name: IconName,
  label: string,
  onClick: (event: MouseEvent) => void,
  attrs: Record<string, AttrValue> = {},
): HTMLButtonElement {
  return button(icon(name), onClick, { class: 'icon-btn', 'aria-label': label, title: label, ...attrs });
}

/** Identifies a control across rebuilds: its data-key, else its label or text. */
function focusKey(el: Element): string | null {
  if (el instanceof HTMLElement && el.dataset.key) return `key:${el.dataset.key}`;
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
    const label = el.labels?.[0]?.textContent ?? el.getAttribute('aria-label');
    return label ? `${el.tagName}:${el.type}:${label.trim()}` : null;
  }
  const text = el.getAttribute('aria-label') ?? el.textContent;
  return text ? `${el.tagName}:${text.trim()}` : null;
}

/**
 * Rebuilds the content of `container`; if a control in it had the focus, the matching
 * control of the new content gets it, so keyboard use goes on where it was.
 */
export function keepFocus(container: HTMLElement, rebuild: () => void): void {
  const active = document.activeElement;
  const key = active && active !== container && container.contains(active) ? focusKey(active) : null;
  rebuild();
  if (!key || container.contains(document.activeElement)) return;
  for (const el of container.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, [tabindex]')) {
    if (focusKey(el) === key) {
      el.focus({ preventScroll: true });
      return;
    }
  }
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const s = String(total % 60).padStart(2, '0');
  const m = Math.floor(total / 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}

export function safeFileName(name: string): string {
  const cleaned = name
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .trim()
    .slice(0, 80);
  return cleaned || 'visualizer';
}

export function trackTitle(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
}

export function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: fileName, hidden: true });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Opens the native file picker; resolves with the chosen files (empty when canceled). */
export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, multiple, hidden: true });
    input.addEventListener('change', () => {
      resolve(input.files ? [...input.files] : []);
      input.remove();
    });
    input.addEventListener('cancel', () => {
      resolve([]);
      input.remove();
    });
    document.body.append(input);
    input.click();
  });
}
