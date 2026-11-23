import { messageOf } from '../errors';
import type { ExportResult } from '../export/exporter';
import { estimateBytes, probeDuration } from '../export/media';
import { outputSize, settingsSchema, videoBitrate } from '../export/settings';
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

  async open(): Promise<void> {
    if (this.isOpen) return;
    const file = this.app.engine.currentFile;
    if (!file) {
      this.app.toaster.show('Für den Video-Export zuerst eine Audiodatei öffnen.', {
        action: { label: 'Datei öffnen', run: () => this.app.openAudioFiles() },
      });
      return;
    }
    const media = this.app.engine.element;
    const duration = Number.isFinite(media.duration) ? media.duration : await probeDuration(file).catch(() => Number.NaN);
    if (!Number.isFinite(duration) || duration <= 0) {
      this.app.toaster.error('Die Länge der Audiodatei ist unbekannt. Warte, bis sie geladen ist, und versuche es erneut.');
      return;
    }
    this.renderForm(file, duration);
    this.dialog.showModal();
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
      void this.start(file, from, to);
    });
    this.dialog.replaceChildren(form);
    update();
  }

  private async start(file: File, from: number, to: number): Promise<void> {
    const { settings } = this.app;
    const { width, height } = outputSize(settings, this.hooks.viewportRatio());
    const container = settings.container;
    const fileName = `${safeFileName(file.name)}-${width}x${height}.${container}`;

    // The save dialog needs the click's user activation, so it opens before any other await.
    let writable: FileSystemWritableFileStream | undefined;
    const picker = settings.saveToDisk ? savePicker() : undefined;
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
    const progress = this.renderProgress(width, height, () => controller.abort());
    this.hooks.onStart();
    const startedAt = performance.now();
    try {
      // The encoder (and its media library) only loads when a video is actually made.
      const { exportVideo } = await import('../export/exporter');
      const result = await exportVideo({
        file,
        scene: this.app.store.scene,
        width,
        height,
        fps: Number(settings.fps),
        bitrate: videoBitrate(settings, width, height),
        container,
        start: from,
        end: to,
        fadeIn: settings.fadeIn,
        fadeOut: settings.fadeOut,
        includeAudio: settings.audio,
        writable,
        signal: controller.signal,
        assets: { images: this.app.assets.images, background: this.app.assets.background, title: trackTitle(file.name) },
        onProgress: (done, total) => progress.update(done, total, performance.now() - startedAt),
        onPreview: (canvas) => progress.preview(canvas),
      });
      this.renderDone(result, fileName, performance.now() - startedAt);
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

  private renderProgress(width: number, height: number, cancel: () => void) {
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
        h('h2', { id: this.titleId }, 'Video wird erstellt'),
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
      preview: (canvas: HTMLCanvasElement) => context?.drawImage(canvas, 0, 0, preview.width, preview.height),
    };
  }

  private renderDone(result: ExportResult, fileName: string, elapsed: number): void {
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
        h('h2', { id: this.titleId }, 'Video fertig'),
        h('p', {}, message),
        h('p', { class: 'hint' }, `Berechnet in ${formatTime(elapsed / 1000)}.`),
        actions,
      ),
    );
    close.focus();
  }
}
