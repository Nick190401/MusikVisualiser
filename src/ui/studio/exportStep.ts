import { messageOf } from '../../errors';
import type { ExportResult } from '../../export/exporter';
import { snapToLoop } from '../../export/loop';
import { estimateBytes, probeDuration } from '../../export/media';
import {
  CANVAS_CROSSFADE,
  CANVAS_FPS,
  canvasBitrate,
  canvasSize,
  outputSize,
  settingsSchema,
  videoBitrate,
} from '../../export/settings';
import { snapshotScene } from '../../scene/scene';
import type { AppContext } from '../context';
import { renderParams } from '../controls';
import { button, download, formatBytes, formatTime, h, icon, safeFileName, trackTitle, uid } from '../dom';
import { activeQuality, CLIP_LENGTHS, goalInfo, QUALITY_PRESETS } from './goals';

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
  /** Locks the rest of the interface and pauses the live preview while exporting. */
  onStart(): void;
  /** `finished`: the file was made (not canceled, not failed). */
  onEnd(finished: boolean): void;
  /** Shows a frame of the running export on the stage. */
  preview(frame: HTMLCanvasElement): void;
  /** Aspect ratio of the preview area, used by the "fill window" format. */
  viewportRatio(): number;
  /** Fullscreen with the interface hidden. */
  startLive(): void;
}

interface Plan {
  readonly canvas: boolean;
  /** null: a Canvas without a track, moved by a steady demo beat. */
  readonly file: File | null;
  readonly from: number;
  readonly to: number;
}

/** Step ④: what the chosen goal ends with – a video, a Canvas loop or the live show. */
export class ExportStep {
  readonly element = h('div', { class: 'step-content export-step' });
  private controller: AbortController | null = null;
  private renderToken = 0;

  constructor(
    private readonly app: AppContext,
    private readonly hooks: ExportHooks,
  ) {
    // A finished search for objects may lift the wait shown here.
    app.objectFinder.addEventListener('change', () => {
      if (this.element.isConnected && !this.busy) void this.render();
    });
  }

  get busy(): boolean {
    return this.controller !== null;
  }

  /** Builds the step for the current goal and sources. */
  async render(): Promise<void> {
    if (this.busy) return;
    const token = ++this.renderToken;
    const { app } = this;
    const finish = goalInfo(app.settings.goal).finish;
    if (finish === 'live') {
      this.renderLive();
      return;
    }
    const waiting = this.objectsPending();
    if (waiting) {
      this.element.replaceChildren(this.notice(waiting, null));
      return;
    }
    const file = app.engine.currentFile;
    if (finish === 'canvas' && this.coverMissing()) {
      this.element.replaceChildren(
        this.notice('Für den Canvas fehlt noch das Cover.', button([icon('image'), 'Cover wählen…'], () => void app.cover.choose().then(() => this.render()), { class: 'btn btn-primary' })),
      );
      return;
    }
    if (finish === 'video' && !file) {
      this.element.replaceChildren(
        this.notice(
          'Für ein Video brauchst du einen Song.',
          button([icon('music'), 'Song wählen…'], () => app.openAudioFiles(), { class: 'btn btn-primary' }),
        ),
      );
      return;
    }
    let duration = 0;
    if (file) {
      this.element.replaceChildren(h('p', { class: 'hint', role: 'status' }, 'Song wird geprüft …'));
      const media = app.engine.element;
      duration = Number.isFinite(media.duration) ? media.duration : await probeDuration(file).catch(() => Number.NaN);
      if (token !== this.renderToken) return;
      if (!Number.isFinite(duration) || duration <= 0) {
        this.element.replaceChildren(
          this.notice('Die Länge des Songs ist noch unbekannt.', button('Erneut prüfen', () => void this.render(), { class: 'btn' })),
        );
        return;
      }
    }
    if (finish === 'canvas') this.renderCanvasForm(file, duration);
    else if (file) this.renderVideoForm(file, duration);
  }

  private notice(text: string, action: HTMLElement | null): HTMLElement {
    return h('div', { class: 'step-notice' }, h('p', {}, text), action);
  }

  /** The object light needs the objects found in the picture; while the search runs, export waits. */
  private objectsPending(): string | null {
    const { store, assets, objectFinder } = this.app;
    const { mode, objectMode } = store.scene.background;
    const image = assets.background;
    if (mode !== 'image' || objectMode === 'off' || !image || assets.objects.has(image)) return null;
    return objectFinder.state(image)?.status === 'running'
      ? 'Die KI sucht noch die Objekte im Hintergrundbild. Sobald sie fertig ist, geht es hier weiter.'
      : null;
  }

  private coverMissing(): boolean {
    const { store, assets } = this.app;
    const emptyLayer = store.scene.layers.some((layer) => layer.enabled && layer.type === 'image' && !assets.images.has(layer.id));
    return emptyLayer || (store.scene.background.mode === 'image' && !assets.background);
  }

  private qualityChoice(onChange: () => void): { element: HTMLElement; sync: () => void } {
    const { settings } = this.app;
    const name = uid('quality');
    const group = h('fieldset', { class: 'choice-row' }, h('legend', {}, 'Qualität'));
    const own = h('p', { class: 'hint', hidden: true }, 'Eigene Einstellung (unter „Mehr Optionen“).');
    const sync = () => {
      const active = activeQuality(settings);
      for (const input of group.querySelectorAll<HTMLInputElement>('input')) input.checked = input.value === active?.id;
      own.hidden = active !== null;
    };
    for (const preset of QUALITY_PRESETS) {
      const input = h('input', { type: 'radio', name, value: preset.id, class: 'choice-input' });
      input.addEventListener('change', () => {
        if (!input.checked) return;
        settings.resolution = preset.resolution;
        settings.quality = preset.quality;
        settings.fps = preset.fps;
        this.app.settingsChanged();
        onChange();
      });
      group.append(h('label', { class: 'choice' }, input, h('span', { class: 'choice-name' }, preset.name), h('span', { class: 'choice-detail' }, preset.detail)));
    }
    group.append(own);
    sync();
    return { element: group, sync };
  }

  private renderVideoForm(file: File, duration: number): void {
    const { settings, engine } = this.app;
    const clip = settings.goal === 'clip';
    const canPick = savePicker() !== undefined;
    const startId = uid('start');
    const endId = uid('end');
    const playhead = Math.min(Math.max(0, engine.element.currentTime), Math.max(0, duration - 0.5));
    const initialEnd = clip ? Math.min(duration, playhead + 30) : duration;
    const start = h('input', { type: 'number', id: startId, min: 0, max: duration.toFixed(1), step: 0.1, value: (clip ? playhead : 0).toFixed(1) });
    const end = h('input', { type: 'number', id: endId, min: 0, max: duration.toFixed(1), step: 0.1, value: initialEnd.toFixed(1) });
    const startHint = h('span', { class: 'time-hint' });
    const endHint = h('span', { class: 'time-hint' });
    const rangeError = h('p', { class: 'field-error', hidden: true });
    const summary = h('p', { class: 'summary', role: 'status' });
    const create = h('button', { type: 'submit', class: 'btn btn-primary btn-block' }, icon('film'), clip ? 'Clip erstellen' : 'Video erstellen');

    const wholeId = uid('range');
    const whole = h('input', { type: 'radio', name: wholeId, value: 'whole', class: 'choice-input', checked: !clip });
    const part = h('input', { type: 'radio', name: wholeId, value: 'part', class: 'choice-input', checked: clip });
    const partFields = h('div', { class: 'range-fields' });
    const range = () => (whole.checked ? { from: 0, to: duration } : { from: Number(start.value), to: Number(end.value) });

    let syncQuality = () => {};
    const update = () => {
      partFields.hidden = whole.checked;
      const { from, to } = range();
      startHint.textContent = formatTime(from);
      endHint.textContent = formatTime(to);
      const valid = Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to <= duration + 0.05 && to - from >= 0.5;
      rangeError.hidden = valid;
      rangeError.textContent = valid ? '' : 'Der Ausschnitt muss mindestens 0,5 Sekunden lang sein und im Song liegen.';
      start.setAttribute('aria-invalid', String(!valid));
      end.setAttribute('aria-invalid', String(!valid));
      create.disabled = !valid;
      const { width, height } = outputSize(settings, this.hooks.viewportRatio());
      const seconds = Math.max(0, Math.min(to, duration) - Math.max(0, from));
      const bytes = estimateBytes(seconds, videoBitrate(settings, width, height), settings.audio);
      summary.textContent = `${width} × ${height} · ${settings.fps} fps · ${formatTime(seconds)} · ca. ${formatBytes(bytes)}`;
      syncQuality();
    };
    const quality = this.qualityChoice(update);
    syncQuality = quality.sync;
    for (const input of [start, end, whole, part]) input.addEventListener('input', update);
    for (const input of [whole, part]) input.addEventListener('change', update);

    const lengths = h('div', { class: 'chip-row', role: 'group', 'aria-label': 'Länge' });
    for (const seconds of CLIP_LENGTHS) {
      lengths.append(
        button(`${seconds} s`, () => {
          end.value = Math.min(duration, Number(start.value) + seconds).toFixed(1);
          update();
        }, { class: 'chip' }),
      );
    }
    partFields.append(
      h('div', { class: 'range-field' }, h('label', { for: startId }, 'Von (s)'), start, startHint),
      h('div', { class: 'range-field' }, h('label', { for: endId }, 'Bis (s)'), end, endHint),
      button('Aktuelle Stelle als Start', () => {
        const length = Number(end.value) - Number(start.value);
        start.value = Math.min(engine.element.currentTime, duration - 0.5).toFixed(1);
        end.value = Math.min(duration, Number(start.value) + Math.max(0.5, length)).toFixed(1);
        update();
      }, { class: 'link-btn' }),
      lengths,
      rangeError,
    );

    const audio = renderParams(settingsSchema, settings, {
      only: ['audio'],
      onChange: () => {
        this.app.settingsChanged();
        update();
      },
    });
    const more = h(
      'details',
      { class: 'more-options' },
      h('summary', {}, 'Mehr Optionen'),
      renderParams(settingsSchema, settings, {
        only: ['aspect', 'resolution', 'fps', 'quality', 'container', ...(canPick ? ['saveToDisk'] : []), 'fadeIn', 'fadeOut'],
        onChange: () => {
          this.app.settingsChanged();
          update();
        },
      }),
    );

    const form = h(
      'form',
      { class: 'export-form' },
      h('p', { class: 'export-source' }, icon('music'), h('span', {}, h('strong', {}, file.name), ` · ${formatTime(duration)}`)),
      quality.element,
      h(
        'fieldset',
        { class: 'choice-row' },
        h('legend', {}, 'Bereich'),
        h('label', { class: 'choice' }, whole, h('span', { class: 'choice-name' }, 'Ganzer Song')),
        h('label', { class: 'choice' }, part, h('span', { class: 'choice-name' }, 'Ausschnitt')),
      ),
      partFields,
      audio,
      more,
      summary,
      create,
      h('p', { class: 'hint' }, 'Das Video wird Bild für Bild berechnet und ruckelt deshalb nie, auch wenn das länger dauert als der Song.'),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const { from, to } = range();
      void this.start({ canvas: false, file, from, to });
    });
    this.element.replaceChildren(form);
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
    const summary = h('p', { class: 'summary', role: 'status' });
    const turns = h('p', { class: 'hint', hidden: true });
    const create = h('button', { type: 'submit', class: 'btn btn-primary btn-block' }, icon('film'), 'Canvas erstellen');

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
      'Für die nahtlose Schleife machen Drehungen pro Durchlauf ganze Umdrehungen: Sie laufen etwas schneller oder langsamer als in der Vorschau.';

    const form = h(
      'form',
      { class: 'export-form' },
      file
        ? h('p', { class: 'export-source' }, icon('music'), h('span', {}, h('strong', {}, file.name), ` · ${formatTime(duration)}`))
        : h('p', { class: 'export-source' }, icon('music'), h('span', {}, 'Ohne Song: Die Bewegung folgt einem gleichmäßigen Takt.')),
      options,
      file
        ? h(
            'div',
            { class: 'range-fields' },
            h('div', { class: 'range-field' }, h('label', { for: startId }, 'Stelle im Song (s)'), start, startHint),
            startError,
          )
        : null,
      summary,
      turns,
      create,
      h('p', { class: 'hint' }, 'Spotify zeigt den Canvas stumm zum laufenden Song. Hochladen kannst du ihn bei Spotify for Artists beim jeweiligen Song.'),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const from = file ? Number(start.value) : 0;
      void this.start({ canvas: true, file, from, to: from + settings.canvasLength });
    });
    this.element.replaceChildren(form);
    update();
  }

  private renderLive(): void {
    const { engine } = this.app;
    const live = engine.source === 'mic' || engine.source === 'display' || engine.source === 'file';
    const status =
      engine.source === 'mic' ? 'Mikrofon ist aktiv.' : engine.source === 'display' ? 'System-Audio ist aktiv.' : engine.source === 'file' ? 'Ein Song läuft als Quelle.' : 'Noch keine Quelle: Die Vorschau läuft mit einem Beispiel-Takt.';
    const parts: (HTMLElement | null)[] = [
      h('p', { class: live ? 'export-source' : 'step-notice' }, icon(engine.source === 'display' ? 'monitor' : engine.source === 'file' ? 'music' : 'mic'), h('span', {}, status)),
      live ? null : button('Quelle wählen', () => this.app.goTo('start'), { class: 'btn' }),
      button([icon('fullscreen'), 'Vollbild starten'], () => this.hooks.startLive(), { class: 'btn btn-primary btn-block' }),
      h(
        'ul',
        { class: 'tips' },
        h('li', {}, h('kbd', {}, 'H'), ' blendet die Bedienung aus und wieder ein'),
        h('li', {}, h('kbd', {}, 'F'), ' schaltet das Vollbild um, ', h('kbd', {}, 'Esc'), ' beendet es'),
        h('li', {}, h('kbd', {}, 'N'), ' wechselt zum nächsten Look'),
      ),
    ];
    this.element.replaceChildren(...parts.filter((part): part is HTMLElement => part !== null));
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
    const { canvas } = plan;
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
      const { exportVideo } = await import('../../export/exporter');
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
        onPreview: (frame) => {
          progress.preview(frame);
          this.hooks.preview(frame);
        },
      });
      this.controller = null;
      this.hooks.onEnd(true);
      this.renderDone(result, fileName, canvas, performance.now() - startedAt);
    } catch (error) {
      this.controller = null;
      this.hooks.onEnd(false);
      if (error instanceof DOMException && error.name === 'AbortError') {
        this.app.toaster.show('Export abgebrochen.');
      } else {
        console.error(error);
        this.app.toaster.error(messageOf(error, 'Der Export ist fehlgeschlagen. Versuche eine kleinere Auflösung oder den anderen Dateityp.'));
      }
      void this.render();
    }
  }

  private renderProgress(width: number, height: number, canvas: boolean, cancel: () => void) {
    const scale = Math.min(320 / width, 180 / height);
    const preview = h('canvas', { class: 'export-preview', width: Math.round(width * scale), height: Math.round(height * scale), 'aria-hidden': 'true' });
    const context = preview.getContext('2d');
    const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Fortschritt' });
    const text = h('p', { class: 'progress-text' }, 'Audio wird vorbereitet …');
    // Announced in quarter steps, so screen readers are not flooded.
    const milestone = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    const stop = button('Export abbrechen', cancel, { class: 'btn' });
    this.element.replaceChildren(
      h(
        'div',
        { class: 'export-progress' },
        h('h3', {}, canvas ? 'Canvas wird erstellt' : 'Video wird erstellt'),
        preview,
        bar,
        text,
        milestone,
        h('p', { class: 'hint' }, 'Lass diesen Tab geöffnet, bis der Export fertig ist.'),
        stop,
      ),
    );
    stop.focus();
    let lastText = 0;
    let lastQuarter = 0;
    return {
      update: (done: number, total: number, elapsed: number) => {
        bar.value = done / total;
        const quarter = Math.floor((done / total) * 4);
        if (quarter > lastQuarter && quarter < 4) {
          lastQuarter = quarter;
          milestone.textContent = `${quarter * 25} Prozent`;
        }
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
    const actions = h('div', { class: 'button-row' });
    let message: string;
    if (result.blob) {
      const blob = result.blob;
      download(blob, fileName);
      message = `„${fileName}“ wurde heruntergeladen (${formatBytes(blob.size)}).`;
      actions.append(button([icon('download'), 'Erneut herunterladen'], () => download(blob, fileName), { class: 'btn' }));
    } else {
      message = `„${fileName}“ wurde gespeichert.`;
    }
    const again = button(canvas ? 'Noch einen Canvas' : 'Noch ein Video', () => void this.render(), { class: 'btn' });
    actions.append(again);
    this.element.replaceChildren(
      h(
        'div',
        { class: 'export-done', role: 'status' },
        h('h3', {}, canvas ? 'Canvas fertig' : 'Video fertig'),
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
    again.focus();
  }
}
