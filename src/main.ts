import './styles.css';
import { Analyzer, NodeSampleSource, createSilentFrame, type AudioFrame } from './audio/analysis';
import { DemoFrame } from './audio/demo';
import { AudioEngine, isAudioFile } from './audio/engine';
import { messageOf } from './errors';
import { aspectRatio, migrateSettings, settingsSchema } from './export/settings';
import { sanitizeParams, sanitizeValue } from './params/schema';
import { LyricsLibrary, shiftedLines, trackKey } from './lyrics/store';
import { ObjectFinder } from './objects/finder';
import { Renderer } from './render/renderer';
import { BUILT_IN_PRESETS } from './scene/presets';
import { sanitizeScene } from './scene/scene';
import { loadSettings, loadStoredScene, storeScene, storeSettings } from './scene/storage';
import { SceneStore } from './scene/store';
import { decodeImage, type AppContext, type Assets } from './ui/context';
import { DevicePreview } from './ui/device/frame';
import { deviceGeometry, MIN_DEVICE_STAGE, resolveDevice, type Device } from './ui/device/geometry';
import { button, h, icon, pickFiles, trackTitle } from './ui/dom';
import { LyricsDialog } from './ui/lyricsDialog';
import { CoverService } from './ui/studio/cover';
import { PlaybackBar } from './ui/studio/playbackBar';
import { Studio } from './ui/studio/studio';
import { Toaster } from './ui/toast';

const AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.ogg,.oga,.opus,.flac,.m4a,.aac,.weba,.webm,.mp4';
const MAX_PREVIEW_PIXELS = 3840 * 2160;
// Height of the view choice on the stage plus its margins (see .stage-tools).
const STAGE_TOOLS_SPACE = 52;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const settings = sanitizeParams(settingsSchema, migrateSettings(loadSettings()));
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

const canvas = h('canvas', { class: 'stage-canvas', role: 'img', 'aria-label': 'Vorschau der Musik-Visualisierung' });
const renderer = new Renderer(canvas, assets);
renderer.reducedMotion = reducedMotion.matches;

let storageWarned = false;
function warnStorage(): void {
  if (storageWarned) return;
  storageWarned = true;
  toaster.error('Einstellungen können in diesem Browser nicht gespeichert werden und gehen beim Neuladen verloren.');
}

let settingsTimer = 0;
let ready = false;
let coverService: CoverService;
const app: AppContext = {
  store,
  engine,
  toaster,
  assets,
  settings,
  reducedMotion: () => reducedMotion.matches,
  settingsChanged() {
    clearTimeout(settingsTimer);
    settingsTimer = window.setTimeout(() => {
      if (!storeSettings(settings)) warnStorage();
    }, 300);
    if (!ready) return;
    root.classList.toggle('panel-closed', !settings.panel);
    updateDemoChip();
    playback.update();
    studio.update();
    layout();
  },
  openAudioFiles() {
    engine.activate();
    void pickFiles(AUDIO_ACCEPT, true).then((files) => {
      if (files.length > 0) playFiles(files);
    });
  },
  useMicrophone() {
    engine.useMicrophone().catch((error) => toaster.error(messageOf(error, 'Das Mikrofon konnte nicht gestartet werden.')));
  },
  useDisplayAudio() {
    engine.useDisplayAudio().catch((error) => toaster.error(messageOf(error, 'Die Freigabe konnte nicht gestartet werden.')));
  },
  goTo(step) {
    studio.goTo(step);
  },
  get cover() {
    return coverService;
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
  highlightObject(index) {
    renderer.highlight = index;
  },
};
coverService = new CoverService(app);

function playFiles(files: File[]): void {
  engine
    .playFiles(files)
    .then((skipped) => {
      if (skipped > 0) toaster.show(`${skipped} Datei(en) übersprungen, weil sie keine Audiodateien sind.`);
    })
    .catch((error) => toaster.error(messageOf(error, 'Die Datei konnte nicht geöffnet werden.')));
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else if (document.fullscreenEnabled) void document.documentElement.requestFullscreen().catch(() => undefined);
}

function togglePanel(): void {
  settings.panel = !settings.panel;
  app.settingsChanged();
}

// Hidden interface: H or Esc brings it back; on touch screens a button appears on any tap.
const reveal = button([icon('sliders'), 'Bedienung einblenden'], () => setInterfaceHidden(false), {
  class: 'btn reveal-button',
});
let revealTimer = 0;
function setInterfaceHidden(hidden: boolean): void {
  root.classList.toggle('ui-hidden', hidden);
  if (hidden) {
    toaster.show('Bedienung ausgeblendet. Mit H, Esc oder der Schaltfläche unten rechts holst du sie zurück.');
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

/** Without a source the preview moves to a demo beat; this says so on the stage. */
const demoChip = h('p', { class: 'stage-chip', 'aria-hidden': 'true' }, 'Beispiel-Takt');
const dropHint = h('div', { class: 'drop-hint', 'aria-hidden': 'true' });
const device = new DevicePreview(canvas);
let shownDevice: Device = 'off';
const previewChoice = h(
  'select',
  {},
  ...settingsSchema.previewDevice.options.map((option) => h('option', { value: option.value, selected: option.value === settings.previewDevice }, option.label)),
);
previewChoice.addEventListener('change', () => {
  settings.previewDevice = sanitizeValue(settingsSchema.previewDevice, previewChoice.value) as typeof settings.previewDevice;
  app.settingsChanged();
});
const stageTools = h('label', { class: 'stage-tools' }, h('span', {}, 'Vorschau'), previewChoice);
const stage = h('main', { class: 'stage' }, device.element, demoChip, stageTools);

let exporting = false;
const lyricsDialog = new LyricsDialog(app);
const playback = new PlaybackBar(app, {
  toggleFullscreen,
  hideInterface: () => setInterfaceHidden(true),
  togglePanel,
});
const studio = new Studio(app, {
  onStart() {
    exporting = true;
    engine.element.pause();
    playback.element.inert = true;
  },
  onEnd() {
    exporting = false;
    playback.element.inert = false;
  },
  preview: showExportFrame,
  viewportRatio: () => stageRatio(),
  startLive() {
    if (!document.fullscreenElement && document.fullscreenEnabled) void document.documentElement.requestFullscreen().catch(() => undefined);
    setInterfaceHidden(true);
  },
});
const root = h('div', { class: 'app' }, studio.header, stage, playback.element, studio.panel, toaster.element, reveal, dropHint);
root.classList.toggle('panel-closed', !settings.panel);
(document.getElementById('app') as HTMLElement).replaceWith(root);
ready = true;

function stageRatio(): number {
  const rect = stage.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 16 / 9;
}

/** Letterboxes the canvas to the chosen format and renders it at device resolution. */
function layout(): void {
  // Small screens size the stage itself by the format (see the stylesheet).
  root.style.setProperty('--stage-ratio', aspectRatio(settings.aspect, 16 / 9).toFixed(4));
  const rect = stage.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const ratio = aspectRatio(settings.aspect, rect.width / rect.height);
  shownDevice = resolveDevice(settings.previewDevice, {
    goal: settings.goal,
    aspect: settings.aspect,
    stageWidth: rect.width,
    fullscreen: document.fullscreenElement !== null,
    uiHidden: root.classList.contains('ui-hidden'),
  });
  // On a narrow stage there is no room for a device, so its choice is not offered either.
  stageTools.hidden = rect.width < MIN_DEVICE_STAGE;
  previewChoice.value = settings.previewDevice;
  // A device leaves the stage's top free for the view choice lying over it there.
  const geometry = deviceGeometry(shownDevice, rect.width, rect.height, ratio, stageTools.hidden ? 0 : STAGE_TOOLS_SPACE);
  device.apply(shownDevice, geometry);
  const { w: width, h: height } = geometry.canvas;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const over = Math.sqrt((width * dpr * height * dpr) / MAX_PREVIEW_PIXELS);
  const scale = over > 1 ? dpr / over : dpr;
  renderer.resize(width * scale, height * scale);
}
new ResizeObserver(layout).observe(stage);

/** While exporting, the stage shows the frames being encoded instead of the live preview. */
function showExportFrame(frame: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || frame.width === 0 || frame.height === 0) return;
  const { width, height } = canvas;
  const scale = Math.min(width / frame.width, height / frame.height);
  const w = frame.width * scale;
  const h = frame.height * scale;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(frame, (width - w) / 2, (height - h) / 2, w, h);
  ctx.restore();
}

let analyzer: Analyzer | null = null;
engine.addEventListener('graph', () => {
  if (engine.tap) analyzer = new Analyzer(new NodeSampleSource(engine.tap));
});
/** Names the stand-in beat while no source plays; a Canvas has none, it never follows music. */
function updateDemoChip(): void {
  demoChip.hidden = engine.source !== 'none' || settings.goal === 'canvas';
}
engine.addEventListener('change', () => {
  updateDemoChip();
  const track = engine.track;
  assets.title = track ? trackTitle(track.name) : '';
  refreshLyrics();
});
engine.addEventListener('notice', (event) => toaster.show((event as CustomEvent<string>).detail));
updateDemoChip();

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
document.addEventListener('fullscreenchange', () => {
  const active = document.fullscreenElement !== null;
  playback.setFullscreen(active);
  // Esc ends fullscreen without reaching the page; the live show's hidden interface returns with it.
  if (!active && root.classList.contains('ui-hidden')) setInterfaceHidden(false);
  // Fullscreen shows the plain picture, never a device around it.
  layout();
});

// Drag and drop: audio plays; a picture becomes the cover of a Canvas, else the background.
let dragDepth = 0;
const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
window.addEventListener('dragenter', (event) => {
  if (!hasFiles(event)) return;
  dragDepth++;
  dropHint.textContent =
    settings.goal === 'canvas' ? 'Loslassen: Song abspielen oder Bild als Cover' : 'Loslassen: Song abspielen oder Bild als Hintergrund';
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
  if (settings.goal === 'canvas') {
    void coverService.useFile(image);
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

/** Text fields keep Strg+Z for their own text. */
const TYPING = 'textarea, [contenteditable], input:not([type="range"], [type="checkbox"], [type="radio"], [type="button"])';

document.addEventListener('keydown', (event) => {
  // Shortcuts rest while a dialog is open (it has its own keys) and while a video is made.
  if (event.defaultPrevented || exporting || document.querySelector('dialog[open]')) return;
  const target = event.target instanceof Element ? event.target : document.body;
  if ((event.ctrlKey || event.metaKey) && !event.altKey) {
    if (target.closest(TYPING)) return;
    const key = event.key.toLowerCase();
    if (key === 'z') {
      event.preventDefault();
      if (event.shiftKey) studio.redo();
      else studio.undo();
    } else if (key === 'y' && !event.shiftKey) {
      event.preventDefault();
      studio.redo();
    }
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Escape' && root.classList.contains('ui-hidden')) {
    setInterfaceHidden(false);
    return;
  }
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
      studio.look.step(1);
      break;
    case 'N':
      studio.look.step(-1);
      break;
    case 'e':
    case 'E':
      studio.goTo('finish');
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

const demo = new DemoFrame();
const silence = createSilentFrame();
let last = performance.now();
let time = 0;
let deviceInfoAt = Number.NEGATIVE_INFINITY;
let failed = false;
function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (exporting) return;
  time += dt;
  let frame: AudioFrame;
  // Spotify loops a Canvas beside the whole song without following it, so its preview ignores
  // the music (and the song position) just like its export does.
  const canvasGoal = settings.goal === 'canvas';
  if (canvasGoal) {
    frame = silence;
  } else if (analyzer && engine.source !== 'none') {
    analyzer.update(dt, store.scene.audio);
    frame = analyzer;
  } else {
    demo.update(time, dt);
    frame = demo;
  }
  try {
    renderer.render(store.scene, frame, time, dt, !canvasGoal && engine.source === 'file' ? engine.element.currentTime : null);
    // A phone frame shows the crop itself; the lines are for the plain picture only.
    if (settings.goal === 'canvas' && settings.aspect === '9:16' && shownDevice === 'off' && !root.classList.contains('ui-hidden')) drawPhoneGuide();
    if (shownDevice !== 'off' && now - deviceInfoAt > 250) {
      deviceInfoAt = now;
      const file = engine.source === 'file';
      device.setInfo({
        title: assets.title,
        cover: app.cover.previewImage,
        time: file ? engine.element.currentTime : 0,
        duration: file ? engine.element.duration : 0,
        playing: engine.source !== 'none' && !engine.element.paused,
      });
    }
    failed = false;
  } catch (error) {
    // Keep the loop alive, but report a broken frame only once.
    if (!failed) console.error(error);
    failed = true;
  }
  studio.updateMeters(frame);
}

layout();
requestAnimationFrame(loop);
