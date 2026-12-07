import './styles.css';
import { Analyzer, NodeSampleSource, createSilentFrame, type AudioFrame } from './audio/analysis';
import { AudioEngine, isAudioFile } from './audio/engine';
import { messageOf } from './errors';
import { aspectRatio, settingsSchema } from './export/settings';
import { sanitizeParams } from './params/schema';
import { LyricsLibrary, shiftedLines, trackKey } from './lyrics/store';
import { ObjectFinder } from './objects/finder';
import { Renderer } from './render/renderer';
import { BUILT_IN_PRESETS } from './scene/presets';
import { sanitizeScene } from './scene/scene';
import { loadSettings, loadStoredScene, storeScene, storeSettings } from './scene/storage';
import { SceneStore } from './scene/store';
import { decodeImage, type AppContext, type Assets } from './ui/context';
import { button, h, icon, pickFiles, trackTitle } from './ui/dom';
import { ExportDialog } from './ui/exportDialog';
import { LyricsDialog } from './ui/lyricsDialog';
import { Panel } from './ui/panel';
import { Toaster } from './ui/toast';
import { Transport } from './ui/transport';

const AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.ogg,.oga,.opus,.flac,.m4a,.aac,.weba,.webm,.mp4';
const MAX_PREVIEW_PIXELS = 3840 * 2160;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const storedSettings = loadSettings();
const settings = sanitizeParams(settingsSchema, storedSettings);
// On first visit with a phone-sized screen, start with the visualizer instead of the sheet.
if (storedSettings === undefined && window.innerWidth < 760) settings.panel = false;
const store = new SceneStore(loadStoredScene() ?? sanitizeScene(BUILT_IN_PRESETS[0].scene));
const engine = new AudioEngine();
engine.setVolume(settings.volume);
const toaster = new Toaster();
const assets: Assets = {
  images: new Map(),
  imageNames: new Map(),
  background: null,
  backgroundName: null,
  title: '',
  cover: null,
  lyrics: null,
  objects: new WeakMap(),
};
const lyrics = new LyricsLibrary();

/** Shows the stored lyrics of the track that is playing, if any. */
function refreshLyrics(): void {
  const file = engine.currentFile;
  const entry = lyrics.get(file ? trackKey(file) : null);
  assets.lyrics = entry ? shiftedLines(entry) : null;
}

const canvas = h('canvas', { class: 'stage-canvas', role: 'img', 'aria-label': 'Musik-Visualisierung' });
const renderer = new Renderer(canvas, assets);
renderer.reducedMotion = reducedMotion.matches;

let storageWarned = false;
function warnStorage(): void {
  if (storageWarned) return;
  storageWarned = true;
  toaster.error('Einstellungen können in diesem Browser nicht gespeichert werden und gehen beim Neuladen verloren.');
}

let settingsTimer = 0;
const app: AppContext = {
  store,
  engine,
  toaster,
  assets,
  settings,
  reducedMotion: () => reducedMotion.matches,
  settingsChanged() {
    root.classList.toggle('panel-closed', !settings.panel);
    updateEmptyState();
    transport?.update();
    layout();
    clearTimeout(settingsTimer);
    settingsTimer = window.setTimeout(() => {
      if (!storeSettings(settings)) warnStorage();
    }, 300);
  },
  openExport(mode) {
    void exportDialog.open(mode);
  },
  lyrics,
  openLyrics() {
    void lyricsDialog.open();
  },
  lyricsChanged() {
    refreshLyrics();
    store.changed('view');
  },
  objectFinder: new ObjectFinder(assets.objects),
  openAudioFiles() {
    engine.activate();
    void pickFiles(AUDIO_ACCEPT, true).then((files) => {
      if (files.length > 0) playFiles(files);
    });
  },
};

function playFiles(files: File[]): void {
  engine
    .playFiles(files)
    .then((skipped) => {
      if (skipped > 0) toaster.show(`${skipped} Datei(en) übersprungen, weil sie keine Audiodateien sind.`);
    })
    .catch((error) => toaster.error(messageOf(error, 'Die Datei konnte nicht geöffnet werden.')));
}

function useMicrophone(): void {
  engine.useMicrophone().catch((error) => toaster.error(messageOf(error, 'Das Mikrofon konnte nicht gestartet werden.')));
}

function useDisplayAudio(): void {
  engine.useDisplayAudio().catch((error) => toaster.error(messageOf(error, 'Die Freigabe konnte nicht gestartet werden.')));
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else if (document.fullscreenEnabled) void document.documentElement.requestFullscreen().catch(() => undefined);
}

function togglePanel(): void {
  settings.panel = !settings.panel;
  app.settingsChanged();
}

// Hidden interface: H brings it back; on touch screens a button appears on any tap.
const reveal = button([icon('sliders'), 'Oberfläche einblenden'], () => setInterfaceHidden(false), {
  class: 'btn reveal-button',
});
let revealTimer = 0;
function setInterfaceHidden(hidden: boolean): void {
  root.classList.toggle('ui-hidden', hidden);
  if (hidden) {
    toaster.show('Oberfläche ausgeblendet. Mit H oder der Schaltfläche unten rechts holst du sie zurück.');
    nudgeReveal();
  }
  layout();
}
function nudgeReveal(): void {
  if (!root.classList.contains('ui-hidden')) return;
  root.classList.add('pointer-active');
  clearTimeout(revealTimer);
  revealTimer = window.setTimeout(() => root.classList.remove('pointer-active'), 2500);
}

const emptyState = h(
  'div',
  { class: 'empty-state' },
  h('h1', {}, 'Musik-Visualizer'),
  h('p', {}, 'Öffne einen Song, gestalte den Look mit Ebenen und Effekten und exportiere ihn als Video.'),
  h(
    'div',
    { class: 'empty-actions' },
    button([icon('music'), 'Audiodatei öffnen'], () => app.openAudioFiles(), { class: 'btn btn-primary' }),
    button([icon('mic'), 'Mikrofon'], useMicrophone, { class: 'btn' }),
    button([icon('monitor'), 'System-Audio'], useDisplayAudio, { class: 'btn' }),
  ),
  h('p', { class: 'hint' }, 'Oder eine Audiodatei hierher ziehen. Video-Export funktioniert mit Audiodateien.'),
  button([icon('phone'), 'Spotify-Canvas aus deinem Cover gestalten'], () => openCanvas(), { class: 'link-btn' }),
);

function openCanvas(): void {
  settings.panel = true;
  panel.select('canvas');
  app.settingsChanged();
}

/** The welcome card steps aside while a Canvas is designed, so the vertical preview shows. */
function updateEmptyState(): void {
  emptyState.hidden = engine.source !== 'none' || (settings.panel && settings.tab === 'canvas');
}
const dropHint = h('div', { class: 'drop-hint', 'aria-hidden': 'true' }, 'Loslassen: Audio abspielen oder Bild als Hintergrund');
const stage = h('main', { class: 'stage' }, canvas, emptyState, dropHint);

let exporting = false;
const exportDialog = new ExportDialog(app, {
  onStart() {
    exporting = true;
    engine.element.pause();
  },
  onEnd() {
    exporting = false;
  },
  viewportRatio: () => stageRatio(),
});

const lyricsDialog = new LyricsDialog(app);

const transport: Transport = new Transport(app, {
  useMicrophone,
  useDisplayAudio,
  toggleFullscreen,
  hideInterface: () => setInterfaceHidden(true),
  togglePanel,
  openExport: () => void exportDialog.open('video'),
});
const panel = new Panel(app, togglePanel);
const root = h('div', { class: 'app' }, stage, transport.element, panel.element, toaster.element, reveal);
root.classList.toggle('panel-closed', !settings.panel);
(document.getElementById('app') as HTMLElement).replaceWith(root);

function stageRatio(): number {
  const rect = stage.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 16 / 9;
}

/** Letterboxes the canvas to the chosen format and renders it at device resolution. */
function layout(): void {
  const rect = stage.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const ratio = aspectRatio(settings.aspect, rect.width / rect.height);
  let width = rect.width;
  let height = width / ratio;
  if (height > rect.height) {
    height = rect.height;
    width = height * ratio;
  }
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const over = Math.sqrt((width * dpr * height * dpr) / MAX_PREVIEW_PIXELS);
  const scale = over > 1 ? dpr / over : dpr;
  renderer.resize(width * scale, height * scale);
}
new ResizeObserver(layout).observe(stage);

let analyzer: Analyzer | null = null;
engine.addEventListener('graph', () => {
  if (engine.tap) analyzer = new Analyzer(new NodeSampleSource(engine.tap));
});
engine.addEventListener('change', () => {
  updateEmptyState();
  const track = engine.track;
  assets.title = track ? trackTitle(track.name) : '';
  refreshLyrics();
});
engine.addEventListener('notice', (event) => toaster.show((event as CustomEvent<string>).detail));

let saveTimer = 0;
store.addEventListener('change', (event) => {
  const kind = (event as CustomEvent).detail;
  if (kind === 'structure') renderer.clearTrails();
  if (kind === 'view') return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    if (!storeScene(store.scene)) warnStorage();
  }, 400);
});

reducedMotion.addEventListener('change', () => {
  renderer.reducedMotion = reducedMotion.matches;
});
document.addEventListener('fullscreenchange', () => transport.setFullscreen(document.fullscreenElement !== null));

// Drag and drop: audio plays, an image becomes the background.
let dragDepth = 0;
const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
window.addEventListener('dragenter', (event) => {
  if (!hasFiles(event)) return;
  dragDepth++;
  dropHint.textContent =
    settings.panel && settings.tab === 'canvas'
      ? 'Loslassen: Audio abspielen oder Bild als Cover'
      : 'Loslassen: Audio abspielen oder Bild als Hintergrund';
  root.classList.add('dragging');
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) root.classList.remove('dragging');
});
window.addEventListener('dragover', (event) => {
  if (hasFiles(event)) event.preventDefault();
});
window.addEventListener('drop', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth = 0;
  root.classList.remove('dragging');
  if (exporting) return;
  const files = [...(event.dataTransfer?.files ?? [])];
  const audio = files.filter(isAudioFile);
  if (audio.length > 0) {
    engine.activate();
    playFiles(audio);
    return;
  }
  const image = files.find((file) => file.type.startsWith('image/'));
  if (!image) {
    toaster.error('Diese Datei kann hier nicht verwendet werden. Ziehe eine Audiodatei oder ein Bild hinein.');
    return;
  }
  if (settings.panel && settings.tab === 'canvas') {
    void panel.canvas.useCoverFile(image);
    return;
  }
  decodeImage(image)
    .then((bitmap) => {
      assets.background = bitmap;
      assets.backgroundName = image.name;
      store.scene.background.mode = 'image';
      store.changed('structure');
      toaster.show(`„${image.name}“ ist jetzt der Hintergrund.`);
    })
    .catch((error) => toaster.error(messageOf(error, 'Das Bild konnte nicht geladen werden.')));
});

document.addEventListener('pointermove', nudgeReveal);
document.addEventListener('pointerdown', nudgeReveal);

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || exportDialog.isOpen) return;
  const target = event.target as Element;
  // Form controls keep their own keys (arrows move sliders, space toggles checkboxes).
  if (target.closest('input, select, textarea, [contenteditable]')) return;
  const onControl = target.closest('button, a, summary, [role="tab"]') !== null;
  switch (event.key) {
    case ' ':
      if (onControl) return;
      event.preventDefault();
      engine.togglePlay();
      break;
    case 'ArrowLeft':
    case 'ArrowRight':
      if (onControl) return;
      event.preventDefault();
      engine.seekBy(event.key === 'ArrowLeft' ? -5 : 5);
      break;
    case 'f':
    case 'F':
      toggleFullscreen();
      break;
    case 'h':
    case 'H':
      setInterfaceHidden(!root.classList.contains('ui-hidden'));
      break;
    case 'p':
    case 'P':
      togglePanel();
      break;
    case 'n':
      panel.presets.step(1);
      break;
    case 'N':
      panel.presets.step(-1);
      break;
    case 'e':
    case 'E':
      void exportDialog.open();
      break;
  }
});

// Phones taller than 9:16 (e.g. 19.5:9) fill their height and crop the sides: about 9 % each.
const PHONE_CROP = (1 - 16 / 19.5) / 2;

/** Preview only (the export renders elsewhere): marks where long phones cut off a Canvas. */
function drawPhoneGuide(): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width, height } = canvas;
  const inset = width * PHONE_CROP;
  const unit = Math.max(1, width / 400);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.setLineDash([6 * unit, 6 * unit]);
  ctx.lineWidth = unit;
  ctx.strokeStyle = 'rgb(255 255 255 / 0.45)';
  ctx.beginPath();
  ctx.moveTo(inset, 0);
  ctx.lineTo(inset, height);
  ctx.moveTo(width - inset, 0);
  ctx.lineTo(width - inset, height);
  ctx.stroke();
  ctx.restore();
}

const silent = createSilentFrame();
let last = performance.now();
let time = 0;
let failed = false;
function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (exporting) return;
  time += dt;
  let frame: AudioFrame = silent;
  if (analyzer) {
    analyzer.update(dt, store.scene.audio);
    frame = analyzer;
  }
  try {
    renderer.render(store.scene, frame, time, dt, engine.source === 'file' ? engine.element.currentTime : null);
    if (settings.panel && settings.tab === 'canvas' && settings.aspect === '9:16') drawPhoneGuide();
    failed = false;
  } catch (error) {
    // Keep the loop alive, but report a broken frame only once.
    if (!failed) console.error(error);
    failed = true;
  }
  panel.updateMeters(frame);
}

updateEmptyState();
layout();
requestAnimationFrame(loop);
