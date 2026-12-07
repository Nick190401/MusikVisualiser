import { defineSchema, type ParamValues } from '../params/schema';

/** App-level settings: output format and export options, persisted but not part of presets. */
export const settingsSchema = defineSchema({
  aspect: {
    kind: 'select',
    label: 'Bildformat',
    group: 'Format',
    options: [
      { value: '16:9', label: '16:9 Querformat' },
      { value: '9:16', label: '9:16 Hochformat' },
      { value: '1:1', label: '1:1 Quadrat' },
      { value: '4:5', label: '4:5 Feed' },
      { value: '21:9', label: '21:9 Kino' },
      { value: 'fill', label: 'Fenster füllen' },
    ],
    default: '16:9',
    hint: '16:9 für YouTube, 9:16 für Shorts, Reels und TikTok, 4:5 für Feeds.',
  },
  resolution: {
    kind: 'select',
    label: 'Auflösung',
    group: 'Format',
    options: [
      { value: '720', label: 'HD (720p)' },
      { value: '1080', label: 'Full HD (1080p)' },
      { value: '1440', label: 'QHD (1440p)' },
      { value: '2160', label: '4K (2160p)' },
    ],
    default: '1080',
  },
  fps: {
    kind: 'select',
    label: 'Bildrate',
    group: 'Format',
    options: [
      { value: '24', label: '24 fps (Film)' },
      { value: '25', label: '25 fps' },
      { value: '30', label: '30 fps' },
      { value: '50', label: '50 fps' },
      { value: '60', label: '60 fps (flüssig)' },
    ],
    default: '60',
  },
  quality: {
    kind: 'select',
    label: 'Qualität',
    group: 'Datei',
    options: [
      { value: 'low', label: 'Klein' },
      { value: 'medium', label: 'Mittel' },
      { value: 'high', label: 'Hoch (empfohlen)' },
      { value: 'very-high', label: 'Sehr hoch' },
      { value: 'max', label: 'Maximal' },
    ],
    default: 'high',
  },
  container: {
    kind: 'select',
    label: 'Dateityp',
    group: 'Datei',
    options: [
      { value: 'mp4', label: 'MP4 (H.264, AAC)' },
      { value: 'webm', label: 'WebM (VP9, Opus)' },
    ],
    default: 'mp4',
    hint: 'MP4 läuft überall. WebM ist offen, aber nicht jede App spielt es ab.',
  },
  audio: { kind: 'boolean', label: 'Ton einbetten', group: 'Datei', default: true },
  saveToDisk: {
    kind: 'boolean',
    label: 'Speicherort selbst wählen',
    group: 'Datei',
    default: true,
    hint: 'Schreibt direkt auf die Festplatte, nötig für große Videos. Nur in Chrome und Edge.',
  },
  fadeIn: {
    kind: 'number',
    label: 'Einblenden',
    group: 'Übergänge',
    min: 0,
    max: 10,
    step: 0.5,
    default: 0,
    unit: 's',
  },
  fadeOut: {
    kind: 'number',
    label: 'Ausblenden',
    group: 'Übergänge',
    min: 0,
    max: 10,
    step: 0.5,
    default: 1,
    unit: 's',
  },
  volume: { kind: 'number', label: 'Lautstärke', group: 'Wiedergabe', min: 0, max: 1, step: 0.01, default: 0.8 },
  panel: { kind: 'boolean', label: 'Einstellungen offen', group: 'Ansicht', default: true },
  goal: {
    kind: 'select',
    label: 'Ziel',
    group: 'Ansicht',
    options: [
      { value: 'video', label: 'Musikvideo' },
      { value: 'clip', label: 'Hochkant-Clip' },
      { value: 'canvas', label: 'Spotify Canvas' },
      { value: 'live', label: 'Live-Visuals' },
    ],
    default: 'video',
  },
  advanced: { kind: 'boolean', label: 'Erweitert', group: 'Ansicht', default: false },
  previewDevice: {
    kind: 'select',
    label: 'Vorschau',
    group: 'Ansicht',
    options: [
      { value: 'auto', label: 'Gerät zum Ziel' },
      { value: 'off', label: 'Nur Bild' },
      { value: 'desktop', label: 'Desktop – Videoseite' },
      { value: 'phone-music', label: 'Handy – Spotify Canvas' },
      { value: 'phone-clip', label: 'Handy – Kurzvideo' },
    ],
    default: 'auto',
  },
  tab: {
    kind: 'select',
    label: 'Reiter',
    group: 'Ansicht',
    options: [
      { value: 'layers', label: 'Ebenen' },
      { value: 'scene', label: 'Szene' },
      { value: 'audio', label: 'Audio' },
    ],
    default: 'layers',
  },
  detail: {
    kind: 'select',
    label: 'Umfang',
    group: 'Ansicht',
    options: [
      { value: 'basic', label: 'Wichtiges' },
      { value: 'all', label: 'Alle Optionen' },
    ],
    default: 'basic',
  },
  canvasLength: {
    kind: 'number',
    label: 'Länge',
    group: 'Canvas',
    min: 3,
    max: 8,
    step: 0.5,
    default: 8,
    unit: 's',
    hint: 'Spotify erlaubt 3 bis 8 Sekunden.',
  },
  canvasSize: {
    kind: 'select',
    label: 'Größe',
    group: 'Canvas',
    options: [
      { value: '594x1056', label: '594 × 1056' },
      { value: '1080x1920', label: '1080 × 1920' },
    ],
    default: '594x1056',
    hint: 'Spotifys Hilfe nennt 720 bis 1080 Pixel Höhe, dazu passt 594 × 1056. Viele Anleitungen empfehlen das schärfere 1080 × 1920 – lehnt Spotify es ab, nimm die kleinere Größe.',
  },
  canvasLoop: {
    kind: 'boolean',
    label: 'Nahtlose Schleife',
    group: 'Canvas',
    default: true,
    hint: 'Das Ende blendet in den Anfang über, sodass beim Wiederholen kein Sprung entsteht.',
  },
});

export type Settings = ParamValues<typeof settingsSchema>;

/**
 * Fills in what older stored settings did not have yet, before they are validated: the goal
 * follows the format and the tab that were in use, and the steps start out visible.
 */
export function migrateSettings(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || Object.hasOwn(raw, 'goal')) return raw;
  const old = raw as Record<string, unknown>;
  const goal =
    old.tab === 'canvas' ? 'canvas' : old.aspect === 'fill' ? 'live' : old.aspect === '9:16' || old.aspect === '4:5' || old.aspect === '1:1' ? 'clip' : 'video';
  return { ...old, goal, panel: true };
}

const ASPECT_RATIOS: Record<Exclude<Settings['aspect'], 'fill'>, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:5': 4 / 5,
  '21:9': 21 / 9,
};

/** Bits per pixel per frame; "high" matches common upload recommendations. */
const BITS_PER_PIXEL: Record<Settings['quality'], number> = {
  low: 0.04,
  medium: 0.07,
  high: 0.1,
  'very-high': 0.15,
  max: 0.25,
};
const MAX_VIDEO_BITRATE = 100_000_000;

export function aspectRatio(aspect: Settings['aspect'], fallback: number): number {
  return aspect === 'fill' ? fallback : ASPECT_RATIOS[aspect];
}

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/** Export size: the shorter side is the chosen resolution; both sides even (H.264). */
export function outputSize(settings: Settings, viewportRatio: number): { width: number; height: number } {
  const ratio = aspectRatio(settings.aspect, viewportRatio);
  const short = Number(settings.resolution);
  return ratio >= 1 ? { width: even(short * ratio), height: even(short) } : { width: even(short), height: even(short / ratio) };
}

/** Spotify Canvas: vertical 9:16, 3–8 s, MP4. H.264 at 30 fps, without sound. */
export const CANVAS_FPS = 30;
/** Seconds over which the end of a Canvas blends into its start. */
export const CANVAS_CROSSFADE = 1;
const MAX_CANVAS_BITRATE = 8_000_000;

export function canvasSize(settings: Settings): { width: number; height: number } {
  return settings.canvasSize === '1080x1920' ? { width: 1080, height: 1920 } : { width: 594, height: 1056 };
}

/** Generous for detail, capped so even 8 s at 1080 × 1920 stay around 8 MB. */
export function canvasBitrate(width: number, height: number): number {
  return Math.min(MAX_CANVAS_BITRATE, Math.round(0.15 * width * height * CANVAS_FPS));
}

export function videoBitrate(settings: Settings, width: number, height: number): number {
  const bitrate = BITS_PER_PIXEL[settings.quality] * width * height * Number(settings.fps);
  return Math.round(Math.min(MAX_VIDEO_BITRATE, Math.max(1_000_000, bitrate)));
}
