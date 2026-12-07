import { messageOf } from '../errors';
import type { ExportResult } from '../export/exporter';
import { snapToLoop } from '../export/loop';
import { estimateBytes, probeDuration } from '../export/media';
import {
  CANVAS_CROSSFADE,
  CANVAS_FPS,
  canvasBitrate,
  canvasSize,
  outputSize,
  settingsSchema,
  videoBitrate,
} from '../export/settings';
import { snapshotScene } from '../scene/scene';
import type { AppContext } from './context';
import { renderParams } from './controls';
import { button, download, formatBytes, formatTime, h, safeFileName, trackTitle, uid } from './dom';

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: { description: string; accept: Record<string, string[]> }[];
}
type SaveFilePicker = (options: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;

function savePicker(): SaveFilePicker | undefined {
  const picker = (window as unknown as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
  return typeof picker === 'function' ? picker.bind(window) : undefined;
}

export interface ExportHooks {
  /** Pauses playback and the live preview while exporting. */
  onStart(): void;
  onEnd(): void;
  /** Aspect ratio of the preview area, used by the "fill window" format. */
  viewportRatio(): number;
}

export type ExportMode = 'video' | 'canvas';

interface Plan {
  readonly mode: ExportMode;
  /** null: a Canvas without a track, moved by a steady demo beat. */
  readonly file: File | null;
  readonly from: number;
  readonly to: number;
}

export class ExportDialog {
  private readonly dialog: HTMLDialogElement;
  private readonly titleId = uid('export-title');
  private controller: AbortController | null = null;

  constructor(
    private readonly app: AppContext,
    private readonly hooks: ExportHooks,
  ) {
    this.dialog = h('dialog', { class: 'export-dialog', 'aria-labelledby': this.titleId });
    // While exporting, Escape must not silently close the dialog; "Abbrechen" stops the export.
    this.dialog.addEventListener('cancel', (event) => {
      if (this.controller) event.preventDefault();
    });
    document.body.append(this.dialog);
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  async open(mode: ExportMode = 'video'): Promise<void> {
    if (this.isOpen) return;
    if (this.objectsPending()) return;
    const file = this.app.engine.currentFile;
    if (mode === 'canvas') {
      // Images are not stored with the scene: after a reload the cover slots are empty.
      if (this.coverMissing()) {
        this.app.toaster.error('Im Canvas fehlt noch das Cover. Wähle es im Tab „Canvas“.');
        return;
      }
    } else if (!file) {
      this.app.toaster.show('Für den Video-Export zuerst eine Audiodatei öffnen.', {
        action: { label: 'Datei öffnen', run: () => this.app.openAudioFiles() },
      });
      return;
    }
    let duration = 0;
    if (file) {
      const media = this.app.engine.element;
      duration = Number.isFinite(media.duration) ? media.duration : await probeDuration(file).catch(() => Number.NaN);
      if (!Number.isFinite(duration) || duration <= 0) {
        this.app.toaster.error('Die Länge der Audiodatei ist unbekannt. Warte, bis sie geladen ist, und versuche es erneut.');
        return;
      }
    }
    if (mode === 'canvas') {
      // Show what will be exported: the Canvas is always vertical.
      if (this.app.settings.aspect !== '9:16') {
        this.app.settings.aspect = '9:16';
        this.app.settingsChanged();
      }
      this.renderCanvasForm(file, duration);
    }
    else if (file) this.renderForm(file, duration);
    this.dialog.showModal();
  }

  /**
   * The object light needs the objects found in the picture; without them the video would miss
   * it silently. While the search runs, export waits; otherwise it goes ahead with a notice.
   */
  private objectsPending(): boolean {
    const { store, assets, objectFinder, toaster } = this.app;
    const { mode, objectMode } = store.scene.background;
    const image = assets.background;
    if (mode !== 'image' || objectMode === 'off' || !image || assets.objects.has(image)) return false;
    if (objectFinder.state(image)?.status === 'running') {
      toaster.show('Die KI sucht noch die Objekte im Bild. Exportiere, sobald sie fertig ist, sonst leuchtet im Video nichts.');
      return true;
    }
    toaster.show('Die Objekte im Bild sind nicht erkannt, deshalb leuchtet im Video nichts. Sieh im Tab „Szene“ unter „Objekt-Licht“ nach.');
    return false;
  }

  private coverMissing(): boolean {
    const { store, assets } = this.app;
    const emptyLayer = store.scene.layers.some((layer) => layer.enabled && layer.type === 'image' && !assets.images.has(layer.id));
    return emptyLayer || (store.scene.background.mode === 'image' && !assets.background);
  }

  private renderForm(file: File, duration: number): void {
    const { settings } = this.app;
    const canPick = savePicker() !== undefined;
    const startId = uid('start');
    const endId = uid('end');
    const start = h('input', { type: 'number', id: startId, min: 0, max: duration.toFixed(1), step: 0.1, value: 0 });
    const end = h('input', {
      type: 'number',
      id: endId,
      min: 0,
      max: duration.toFixed(1),
      step: 0.1,
      value: duration.toFixed(1),
    });
    const startHint = h('span', { class: 'time-hint' });
    const endHint = h('span', { class: 'time-hint' });
    const rangeError = h('p', { class: 'field-error', hidden: true });
    const summary = h('p', { class: 'summary' });
    const create = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Video erstellen');

    const range = () => ({ from: Number(start.value), to: Number(end.value) });
    const update = () => {
      const { from, to } = range();
      startHint.textContent = formatTime(from);
      endHint.textContent = formatTime(to);
      const valid = Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to <= duration + 0.05 && to - from >= 0.5;
      rangeError.hidden = valid;
      rangeError.textContent = valid ? '' : 'Der Zeitraum muss mindestens 0,5 Sekunden lang sein und innerhalb des Titels liegen.';
      start.setAttribute('aria-invalid', String(!valid));
      end.setAttribute('aria-invalid', String(!valid));
      create.disabled = !valid;
      const { width, height } = outputSize(settings, this.hooks.viewportRatio());
      const seconds = Math.max(0, Math.min(to, duration) - Math.max(0, from));
      const bytes = estimateBytes(seconds, videoBitrate(settings, width, height), settings.audio);
      summary.textContent = `${width} × ${height} · ${settings.fps} fps · ${formatTime(seconds)} · ca. ${formatBytes(bytes)}`;
    };
    start.addEventListener('input', update);
    end.addEventListener('input', update);

    const options = renderParams(settingsSchema, settings, {
      only: ['aspect', 'resolution', 'fps', 'quality', 'container', 'audio', ...(canPick ? ['saveToDisk'] : []), 'fadeIn', 'fadeOut'],
      onChange: () => {
        this.app.settingsChanged();
        update();
      },
    });

    const form = h(
      'form',
      { class: 'export-form', method: 'dialog' },
      h('h2', { id: this.titleId }, 'Video exportieren'),
      h('p', { class: 'dialog-sub' }, 'Audio: ', h('strong', {}, file.name), ` · ${formatTime(duration)}`),
      options,
      h(
        'fieldset',
        { class: 'range-fields' },
        h('legend', {}, 'Zeitraum (Sekunden)'),
        h('div', { class: 'range-field' }, h('label', { for: startId }, 'Von'), start, startHint),
        h('div', { class: 'range-field' }, h('label', { for: endId }, 'Bis'), end, endHint),
        rangeError,
      ),
      summary,
      h(
        'p',
        { class: 'hint' },
        'Das Video wird Bild für Bild berechnet, nicht in Echtzeit: Es wird ruckelfrei, auch wenn das je nach Rechner länger oder kürzer dauert als der Titel.',
      ),
      h(
        'div',
        { class: 'dialog-actions' },
        button('Abbrechen', () => this.dialog.close(), { class: 'btn' }),
        create,
      ),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const { from, to } = range();
      void this.start({ mode: 'video', file, from, to });
    });
    this.dialog.replaceChildren(form);
    update();
  }

  private renderCanvasForm(file: File | null, duration: number): void {
    const { settings } = this.app;
    const startId = uid('start');
    const lead = () => (settings.canvasLoop ? CANVAS_CROSSFADE : 0);
    // The loop replays the moment just before the start, so the start needs that much room.
    const playhead = this.app.engine.element.currentTime;
    const initial = Math.max(lead(), Math.min(playhead > 1 ? playhead : duration * 0.3, duration - settings.canvasLength));
    const start = h('input', { type: 'number', id: startId, min: 0, max: duration.toFixed(1), step: 0.1, value: initial.toFixed(1) });
    const startHint = h('span', { class: 'time-hint' });
    const startError = h('p', { class: 'field-error', hidden: true });
    const summary = h('p', { class: 'summary' });
    const turns = h('p', { class: 'hint', hidden: true });
    const create = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Canvas erstellen');

    const update = () => {
      const length = settings.canvasLength;
      const from = Number(start.value);
      let error = '';
      if (file) {
        const latest = duration - length;
        if (latest < lead()) error = 'Der Song ist für diese Canvas-Länge zu kurz.';
        else if (!Number.isFinite(from) || from < lead() - 1e-6 || from > latest + 0.05) {
          error = `Wähle einen Start zwischen ${lead().toLocaleString('de-DE')} und ${(Math.floor(latest * 10) / 10).toLocaleString('de-DE')} Sekunden.`;
        }
      }
      startHint.textContent = formatTime(from);
      startError.hidden = error === '';
      startError.textContent = error;
      start.setAttribute('aria-invalid', String(error !== ''));
      create.disabled = error !== '';
      const { width, height } = canvasSize(settings);
      const bytes = estimateBytes(length, canvasBitrate(width, height), false);
      summary.textContent = `${width} × ${height} · ${CANVAS_FPS} fps · ${length.toLocaleString('de-DE')} s · ohne Ton · ca. ${formatBytes(bytes)}`;
      turns.hidden = !settings.canvasLoop || !this.rotationsChange(length);
    };
    start.addEventListener('input', update);

    const options = renderParams(settingsSchema, settings, {
      only: ['canvasLength', 'canvasSize', 'canvasLoop'],
      onChange: () => {
        this.app.settingsChanged();
        update();
      },
    });
    turns.textContent =
      'Für die nahtlose Schleife machen Drehungen pro Durchlauf ganze Umdrehungen: Sie laufen etwas schneller oder langsamer als in der Vorschau, sehr langsame stehen still.';

    const form = h(
      'form',
      { class: 'export-form', method: 'dialog' },
      h('h2', { id: this.titleId }, 'Spotify-Canvas exportieren'),
      file
        ? h('p', { class: 'dialog-sub' }, 'Musik: ', h('strong', {}, file.name), ` · ${formatTime(duration)}`)
        : h('p', { class: 'dialog-sub' }, 'Ohne Song: Die Bewegung folgt einem gleichmäßigen Takt (120 BPM).'),
      options,
      file
        ? h(
            'fieldset',
            { class: 'range-fields' },
            h('legend', {}, 'Stelle im Song'),
            h('div', { class: 'range-field' }, h('label', { for: startId }, 'Ab Sekunde'), start, startHint),
            startError,
          )
        : null,
      summary,
      turns,
      h(
        'p',
        { class: 'hint' },
        'Spotify zeigt den Canvas stumm zum laufenden Song, nicht im Takt. Lade die Datei bei Spotify for Artists unter „Canvas“ hoch.',
      ),
      h(
        'div',
        { class: 'dialog-actions' },
        button('Abbrechen', () => this.dialog.close(), { class: 'btn' }),
        create,
      ),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const from = file ? Number(start.value) : 0;
      void this.start({ mode: 'canvas', file, from, to: from + settings.canvasLength });
    });
    this.dialog.replaceChildren(form);
    update();
  }

  /** Whether making rotations loop changes any speed noticeably. */
  private rotationsChange(seconds: number): boolean {
    const scene = this.app.store.scene;
    const snapped = snapshotScene(scene);
    snapToLoop(snapped, seconds);
    const differs = (a: Record<string, unknown>, b: Record<string, unknown>) =>
      Object.keys(a).some((key) => typeof a[key] === 'number' && Math.abs((a[key] as number) - (b[key] as number)) > 1e-6);
    return differs(scene.effects, snapped.effects) || scene.layers.some((layer, i) => differs(layer.params, snapped.layers[i].params));
  }

  private async start(plan: Plan): Promise<void> {
    const { settings } = this.app;
    const canvas = plan.mode === 'canvas';
    const { width, height } = canvas ? canvasSize(settings) : outputSize(settings, this.hooks.viewportRatio());
    const container = canvas ? 'mp4' : settings.container;
    const base = safeFileName(plan.file?.name ?? this.app.assets.cover?.name ?? 'canvas');
    const fileName = canvas ? `${base}-spotify-canvas-${width}x${height}.mp4` : `${base}-${width}x${height}.${container}`;

    // The save dialog needs the click's user activation, so it opens before any other await.
    let writable: FileSystemWritableFileStream | undefined;
    const picker = !canvas && settings.saveToDisk ? savePicker() : undefined;
    if (picker) {
      try {
        const handle = await picker({
          suggestedName: fileName,
          types: [
            container === 'mp4'
              ? { description: 'MP4-Video', accept: { 'video/mp4': ['.mp4'] } }
              : { description: 'WebM-Video', accept: { 'video/webm': ['.webm'] } },
          ],
        });
        writable = await handle.createWritable();
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        this.app.toaster.error('Der Speicherort konnte nicht geöffnet werden.');
        return;
      }
    }

    const controller = new AbortController();
    this.controller = controller;
    const progress = this.renderProgress(width, height, canvas, () => controller.abort());
    this.hooks.onStart();
    const startedAt = performance.now();
    try {
      // The encoder (and its media library) only loads when a video is actually made.
      const { exportVideo } = await import('../export/exporter');
      const result = await exportVideo({
        file: plan.file,
        scene: this.app.store.scene,
        width,
        height,
        fps: canvas ? CANVAS_FPS : Number(settings.fps),
        bitrate: canvas ? canvasBitrate(width, height) : videoBitrate(settings, width, height),
        container,
        start: plan.from,
        end: plan.to,
        fadeIn: canvas ? 0 : settings.fadeIn,
        fadeOut: canvas ? 0 : settings.fadeOut,
        includeAudio: !canvas && settings.audio,
        loopCrossfade: canvas && settings.canvasLoop ? CANVAS_CROSSFADE : 0,
        // Spotify expects MP4 with H.264, the format every phone plays.
        videoCodecs: canvas ? ['avc'] : undefined,
        writable,
        signal: controller.signal,
        assets: {
          images: this.app.assets.images,
          background: this.app.assets.background,
          title: plan.file ? trackTitle(plan.file.name) : this.app.assets.title,
          lyrics: plan.file ? this.app.assets.lyrics : null,
          objects: this.app.assets.objects,
        },
        onProgress: (done, total) => progress.update(done, total, performance.now() - startedAt),
        onPreview: (frame) => progress.preview(frame),
      });
      this.renderDone(result, fileName, canvas, performance.now() - startedAt);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        this.app.toaster.show('Export abgebrochen.');
      } else {
        console.error(error);
        this.app.toaster.error(
          messageOf(error, 'Der Export ist fehlgeschlagen. Versuche eine kleinere Auflösung oder den anderen Dateityp.'),
        );
      }
      this.dialog.close();
    } finally {
      this.controller = null;
      this.hooks.onEnd();
    }
  }

  private renderProgress(width: number, height: number, canvas: boolean, cancel: () => void) {
    const scale = Math.min(360 / width, 202 / height);
    const preview = h('canvas', {
      class: 'export-preview',
      width: Math.round(width * scale),
      height: Math.round(height * scale),
      'aria-hidden': 'true',
    });
    const context = preview.getContext('2d');
    const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Fortschritt' });
    const text = h('p', { class: 'progress-text' }, 'Audio wird vorbereitet …');
    const stop = button('Export abbrechen', cancel, { class: 'btn' });
    this.dialog.replaceChildren(
      h(
        'div',
        { class: 'export-progress' },
        h('h2', { id: this.titleId }, canvas ? 'Canvas wird erstellt' : 'Video wird erstellt'),
        preview,
        bar,
        text,
        h('p', { class: 'hint' }, 'Lass diesen Tab geöffnet, bis der Export fertig ist.'),
        h('div', { class: 'dialog-actions' }, stop),
      ),
    );
    stop.focus();
    let lastText = 0;
    return {
      update: (done: number, total: number, elapsed: number) => {
        bar.value = done / total;
        const now = performance.now();
        if (now - lastText < 250 && done < total) return;
        lastText = now;
        const remaining = done > 0 ? ((total - done) * elapsed) / done / 1000 : 0;
        text.textContent = `Bild ${done.toLocaleString('de-DE')} von ${total.toLocaleString('de-DE')} · ${Math.floor((done / total) * 100)} % · noch etwa ${formatTime(remaining)}`;
      },
      preview: (source: HTMLCanvasElement) => context?.drawImage(source, 0, 0, preview.width, preview.height),
    };
  }

  private renderDone(result: ExportResult, fileName: string, canvas: boolean, elapsed: number): void {
    const close = button('Schließen', () => this.dialog.close(), { class: 'btn btn-primary' });
    const actions = h('div', { class: 'dialog-actions' });
    let message: string;
    if (result.blob) {
      const blob = result.blob;
      download(blob, fileName);
      message = `„${fileName}“ wurde heruntergeladen (${formatBytes(blob.size)}).`;
      actions.append(button('Erneut herunterladen', () => download(blob, fileName), { class: 'btn' }));
    } else {
      message = `„${fileName}“ wurde gespeichert.`;
    }
    actions.append(close);
    this.dialog.replaceChildren(
      h(
        'div',
        { class: 'export-done' },
        h('h2', { id: this.titleId }, canvas ? 'Canvas fertig' : 'Video fertig'),
        h('p', {}, message),
        canvas
          ? h(
              'p',
              { class: 'hint' },
              fileName.includes('1080x1920')
                ? 'Hochladen kannst du ihn bei Spotify for Artists beim jeweiligen Song. Lehnt Spotify die Größe ab, exportiere mit 594 × 1056.'
                : 'Hochladen kannst du ihn bei Spotify for Artists beim jeweiligen Song.',
            )
          : null,
        h('p', { class: 'hint' }, `Berechnet in ${formatTime(elapsed / 1000)}.`),
        actions,
      ),
    );
    close.focus();
  }
}
