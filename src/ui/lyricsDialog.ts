import { messageOf } from '../errors';
import { alignLyrics } from '../lyrics/align';
import { decodeForRecognition, modelAvailable, recognizeWords } from '../lyrics/recognizer';
import { MAX_OFFSET, trackKey, type TrackLyrics } from '../lyrics/store';
import { MAX_LYRICS_CHARS, formatLrc, guessLanguage, looksLikeLrc, lyricLines, parseLrc, type TimedLine } from '../lyrics/text';
import { MAX_LAYERS, createLayer } from '../scene/scene';
import type { AppContext } from './context';
import { button, download, h, icon, iconButton, pickFiles, safeFileName, uid } from './dom';

const MAX_LRC_BYTES = 256 * 1024;
const LANGUAGES: [string, string][] = [
  ['', 'Automatisch (aus dem Text)'],
  ['de', 'Deutsch'],
  ['en', 'Englisch'],
  ['es', 'Spanisch'],
  ['fr', 'Französisch'],
  ['it', 'Italienisch'],
  ['nl', 'Niederländisch'],
  ['pt', 'Portugiesisch'],
  ['tr', 'Türkisch'],
  ['pl', 'Polnisch'],
];

function clock(seconds: number): string {
  const tenths = Math.max(0, Math.round(seconds * 10));
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  return `${minutes}:${rest.toFixed(1).padStart(4, '0').replace('.', ',')}`;
}

/**
 * Lyrics of the current track: paste the text, let a model on this device find when each
 * line is sung, then fine-tune single lines or the whole timing.
 */
export class LyricsDialog {
  private readonly dialog: HTMLDialogElement;
  private readonly titleId = uid('lyrics-title');
  private controller: AbortController | null = null;
  private file: File | null = null;
  private language = '';

  constructor(private readonly app: AppContext) {
    this.dialog = h('dialog', { class: 'sheet-dialog lyrics-dialog', 'aria-labelledby': this.titleId });
    // While recognizing, Escape must not silently drop the work; "Abbrechen" stops it.
    this.dialog.addEventListener('cancel', (event) => {
      if (this.controller) event.preventDefault();
    });
    this.dialog.addEventListener('close', () => this.controller?.abort());
    document.body.append(this.dialog);
  }

  async open(): Promise<void> {
    if (this.dialog.open) return;
    const file = this.app.engine.currentFile;
    if (!file) {
      this.app.toaster.show('Öffne zuerst den Song, dann kannst du seinen Text einfügen.', {
        action: { label: 'Datei öffnen', run: () => this.app.openAudioFiles() },
      });
      return;
    }
    this.file = file;
    this.render();
    this.dialog.showModal();
    const entry = this.entry();
    const focus = entry && entry.lines.length > 0 ? '.lyrics-sync' : 'textarea';
    this.dialog.querySelector<HTMLElement>(focus)?.focus();
  }

  private entry(): TrackLyrics | null {
    return this.file ? this.app.lyrics.get(trackKey(this.file)) : null;
  }

  private save(lyrics: TrackLyrics | null): void {
    if (!this.file) return;
    if (!this.app.lyrics.set(trackKey(this.file), lyrics)) {
      this.app.toaster.error('Der Songtext konnte im Browser nicht gespeichert werden und geht beim Neuladen verloren.');
    }
    this.app.lyricsChanged();
  }

  private render(): void {
    const entry = this.entry();
    const close = iconButton('close', 'Schließen', () => this.dialog.close(), { class: 'icon-btn dialog-close' });
    const textId = uid('lyrics-text');
    const languageId = uid('lyrics-language');
    const textarea = h('textarea', {
      id: textId,
      class: 'lyrics-text',
      rows: 10,
      maxlength: MAX_LYRICS_CHARS,
      spellcheck: false,
      placeholder: 'Songtext hier einfügen – eine Zeile pro gesungener Zeile.',
    });
    textarea.value = entry?.text ?? '';
    const language = h('select', { id: languageId });
    for (const [value, label] of LANGUAGES) language.append(h('option', { value, selected: value === this.language }, label));
    language.addEventListener('change', () => (this.language = language.value));

    const sync = button([icon('lyrics'), 'Automatisch synchronisieren'], () => void this.synchronize(textarea.value), {
      class: 'btn btn-primary lyrics-sync',
    });
    const updateSyncLabel = () => {
      sync.lastChild?.replaceWith(looksLikeLrc(textarea.value) ? 'Zeiten übernehmen' : 'Automatisch synchronisieren');
    };
    textarea.addEventListener('input', updateSyncLabel);
    updateSyncLabel();

    const status = h('div', { class: 'lyrics-status', role: 'status', 'aria-live': 'polite' });
    this.dialog.replaceChildren(
      h(
        'div',
        { class: 'dialog-inner lyrics-inner' },
        h('div', { class: 'dialog-head' }, h('h2', { id: this.titleId }, 'Songtext'), close),
        h('p', { class: 'dialog-sub' }, 'Song: ', h('strong', {}, this.file?.name ?? '')),
        h('label', { for: textId, class: 'param-label' }, 'Text'),
        textarea,
        h(
          'p',
          { class: 'hint' },
          'Jede Zeile wird einzeln eingeblendet. Alles in eckigen Klammern wie [Refrain] oder [Backing: yeah] wird weggelassen, „(2x)“ am Zeilenende wiederholt eine Zeile. Text mit LRC-Zeiten wird direkt übernommen.',
        ),
        h(
          'div',
          { class: 'lyrics-run' },
          h('label', { for: languageId, class: 'param-label' }, 'Sprache'),
          h('div', { class: 'select-wrap' }, language),
          sync,
        ),
        h(
          'p',
          { class: 'hint' },
          'Die Erkennung läuft nur auf diesem Gerät: Der Song verlässt den Browser nicht. Beim ersten Mal wird das Modell (rund 100 MB) von dieser Seite geladen.',
        ),
        status,
        entry && entry.lines.length > 0 ? this.linesSection(entry) : null,
        h(
          'div',
          { class: 'dialog-actions lyrics-actions' },
          button([icon('upload'), 'LRC laden…'], () => void this.importLrc(), { class: 'btn' }),
          button([icon('download'), 'Als LRC speichern'], () => this.exportLrc(), { class: 'btn', disabled: !entry || entry.lines.length === 0 }),
          button([icon('trash'), 'Löschen'], () => this.remove(), { class: 'btn', disabled: !entry }),
          button('Fertig', () => this.dialog.close(), { class: 'btn btn-primary' }),
        ),
      ),
    );
  }

  private linesSection(entry: TrackLyrics): HTMLElement {
    const offsetId = uid('lyrics-offset');
    const offset = h('input', {
      id: offsetId,
      type: 'range',
      class: 'slider',
      min: -MAX_OFFSET,
      max: MAX_OFFSET,
      step: 0.05,
      value: entry.offset,
    });
    const offsetValue = h('span', { class: 'time-hint' }, `${entry.offset >= 0 ? '+' : ''}${entry.offset.toFixed(2).replace('.', ',')} s`);
    const fill = () => offset.style.setProperty('--fill', `${((Number(offset.value) + MAX_OFFSET) / (2 * MAX_OFFSET)) * 100}%`);
    fill();
    // Shown times include the shift; they follow the slider while it moves.
    const times: [HTMLElement, number][] = [];
    const label = (element: HTMLElement, start: number, shift: number) => {
      const at = clock(Math.max(0, start + shift));
      element.textContent = at;
      element.setAttribute('aria-label', `Zu ${at} springen`);
    };
    offset.addEventListener('input', () => {
      const value = Number(offset.value);
      offsetValue.textContent = `${value >= 0 ? '+' : ''}${value.toFixed(2).replace('.', ',')} s`;
      fill();
      for (const [element, start] of times) label(element, start, value);
      const current = this.entry();
      if (current) this.save({ ...current, offset: value });
    });

    const list = h('ol', { class: 'lyrics-lines' });
    entry.lines.forEach((line, index) => {
      let time: HTMLElement;
      if (line.start === null) {
        time = h('span', { class: 'lyrics-time' }, '–');
      } else {
        const start = line.start;
        time = button('', () => this.app.engine.seekTo(Math.max(0, start + (this.entry()?.offset ?? 0))), { class: 'lyrics-time' });
        label(time, start, entry.offset);
        times.push([time, start]);
      }
      const badge =
        line.confidence === 0 ? h('span', { class: 'lyrics-badge' }, 'geschätzt') : line.confidence < 0.5 ? h('span', { class: 'lyrics-badge' }, 'unsicher') : null;
      list.append(
        h(
          'li',
          {},
          time,
          h('span', { class: 'lyrics-line-text' }, line.text),
          badge,
          iconButton('playhead', `Zeile ${index + 1} auf die Abspielposition setzen`, () => this.setToPlayhead(index), {
            class: 'icon-btn',
            title: 'Auf die aktuelle Abspielposition setzen',
          }),
        ),
      );
    });
    return h(
      'section',
      { class: 'lyrics-result' },
      h('h3', {}, `${entry.lines.length} Zeilen`),
      entry.lines.some((line) => line.start !== null) && !entry.lines.some((line) => line.words)
        ? h('p', { class: 'hint lyrics-words-hint' }, 'Diese Zeiten gelten nur für ganze Zeilen. „Automatisch synchronisieren“ findet auch, wann jedes einzelne Wort gesungen wird.')
        : null,
      h('div', { class: 'lyrics-offset' }, h('label', { for: offsetId }, 'Alle Zeilen verschieben'), offset, offsetValue),
      list,
      h('p', { class: 'hint' }, 'Tippe eine Zeit an, um dorthin zu springen. Liegt eine Zeile daneben, spiele die Stelle ab und setze sie mit dem Knopf rechts auf die Abspielposition.'),
    );
  }

  /** Moves one line to the playhead and pushes neighbours that would now be out of order. */
  private setToPlayhead(index: number): void {
    const entry = this.entry();
    if (!entry) return;
    const at = Math.max(0, this.app.engine.element.currentTime - entry.offset);
    const lines = entry.lines.map((line) => ({ ...line }));
    const duration = Math.max(0.4, (lines[index].end ?? at + 2) - (lines[index].start ?? at));
    lines[index] = { ...lines[index], start: at, end: at + duration, confidence: 1 };
    for (let i = index + 1; i < lines.length; i++) {
      const previous = lines[i - 1].start as number;
      if (lines[i].start === null || (lines[i].start as number) <= previous) lines[i] = { ...lines[i], start: previous + 0.05 };
    }
    for (let i = index - 1; i >= 0; i--) {
      const next = lines[i + 1].start as number;
      if (lines[i].start !== null && (lines[i].start as number) >= next) lines[i] = { ...lines[i], start: Math.max(0, next - 0.05) };
    }
    this.save({ ...entry, lines: tidyEnds(lines) });
    this.rerenderKeepingFocus(`[aria-label="Zeile ${index + 1} auf die Abspielposition setzen"]`);
  }

  private rerenderKeepingFocus(selector: string): void {
    const scroll = this.dialog.querySelector('.lyrics-lines')?.scrollTop ?? 0;
    this.render();
    const list = this.dialog.querySelector('.lyrics-lines');
    if (list) list.scrollTop = scroll;
    this.dialog.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }

  private async synchronize(text: string): Promise<void> {
    const file = this.file;
    if (!file || this.controller) return;
    if (looksLikeLrc(text)) {
      const lines = parseLrc(text);
      if (lines.length === 0) {
        this.showStatus('Im Text wurden keine gültigen LRC-Zeiten gefunden.', true);
        return;
      }
      this.save({ text: lines.map((line) => line.text).join('\n'), lines, offset: 0 });
      this.afterTiming(lines.length);
      return;
    }
    const lines = lyricLines(text);
    if (lines.length === 0) {
      this.showStatus('Füge zuerst den Songtext ein.', true);
      return;
    }
    // Keep the text even if recognition fails or is cancelled.
    const previous = this.entry();
    this.save({ text, lines: previous?.text === text ? previous.lines : lines.map((line) => ({ text: line, start: null, end: null, confidence: 0 })), offset: previous?.offset ?? 0 });

    // Without a language the model assumes English, so it is taken from the lyrics if not chosen.
    const language = this.language || guessLanguage(text);
    const languageName = LANGUAGES.find(([code]) => code === language)?.[1] ?? 'Englisch';
    const languageNote = language ? '' : ' Die Sprache war nicht zu erkennen, Englisch wurde angenommen – wähle sie sonst oben aus.';
    const controller = new AbortController();
    this.controller = controller;
    const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Fortschritt der Erkennung' });
    const label = h('p', { class: 'progress-text' }, 'Song wird vorbereitet …');
    const cancel = button('Abbrechen', () => controller.abort(), { class: 'btn btn-small' });
    this.statusArea().replaceChildren(bar, label, cancel);
    this.dialog.querySelectorAll<HTMLButtonElement>('.lyrics-sync, .lyrics-actions button').forEach((el) => (el.disabled = true));
    try {
      if (!(await modelAvailable())) {
        throw new Error('model-missing');
      }
      const audio = await decodeForRecognition(file);
      const words = await recognizeWords(
        audio,
        language,
        (progress) => {
          bar.value = progress.fraction;
          label.textContent =
            progress.stage === 'model'
              ? `Modell wird geladen … ${Math.round(progress.fraction * 100)} %`
              : `Hört zu (${languageName}) … ${Math.round(progress.fraction * 100)} %`;
        },
        controller.signal,
      );
      const timed = alignLyrics(lines, words);
      if (timed.every((line) => line.start === null)) {
        this.save({ text, lines: timed, offset: 0 });
        this.render();
        this.showStatus('Im Song wurden keine passenden Wörter erkannt. Prüfe die Sprache oder setze die Zeilen von Hand.', true);
        return;
      }
      this.save({ text, lines: timed, offset: 0 });
      this.afterTiming(timed.length, languageNote);
    } catch (error) {
      this.render();
      if (error instanceof DOMException && error.name === 'AbortError') {
        this.showStatus('Erkennung abgebrochen. Der Text bleibt gespeichert.', false);
      } else if (error instanceof Error && error.message === 'model-missing') {
        this.showStatus('Das Erkennungsmodell liegt nicht auf diesem Server. Einmalig „npm run fetch-model“ ausführen und die Seite neu bauen.', true);
      } else {
        console.error(error);
        this.showStatus(messageOf(error, 'Die Erkennung ist fehlgeschlagen.'), true);
      }
    } finally {
      this.controller = null;
    }
  }

  /** After new timings: show them and make sure a lyrics layer is there to display them. */
  private afterTiming(count: number, note = ''): void {
    const { store } = this.app;
    let added = false;
    if (!store.scene.layers.some((layer) => layer.type === 'lyrics') && store.scene.layers.length < MAX_LAYERS) {
      const layer = createLayer('lyrics');
      if (layer) {
        store.scene.layers.push(layer);
        store.selectedId = layer.id;
        store.changed('structure');
        added = true;
      }
    }
    this.render();
    this.showStatus(`${count} Zeilen haben jetzt Zeiten.${added ? ' Die Ebene „Songtext“ wurde hinzugefügt.' : ''}${note}`, false);
    this.dialog.querySelector<HTMLElement>('.lyrics-sync')?.focus();
  }

  private statusArea(): HTMLElement {
    return this.dialog.querySelector('.lyrics-status') as HTMLElement;
  }

  private showStatus(message: string, error: boolean): void {
    this.statusArea().replaceChildren(h('p', { class: error ? 'field-error' : 'lyrics-done' }, message));
  }

  private async importLrc(): Promise<void> {
    const [file] = await pickFiles('.lrc,.txt,text/plain');
    if (!file) return;
    if (file.size > MAX_LRC_BYTES) {
      this.showStatus('Die Datei ist zu groß für einen Songtext.', true);
      return;
    }
    const lines = parseLrc(await file.text());
    if (lines.length === 0) {
      this.showStatus('In der Datei wurden keine LRC-Zeiten gefunden.', true);
      return;
    }
    this.save({ text: lines.map((line) => line.text).join('\n'), lines, offset: 0 });
    this.afterTiming(lines.length);
  }

  private exportLrc(): void {
    const entry = this.entry();
    if (!entry || !this.file) return;
    const blob = new Blob([formatLrc(entry.lines, entry.offset)], { type: 'text/plain;charset=utf-8' });
    download(blob, `${safeFileName(this.file.name)}.lrc`);
  }

  private remove(): void {
    const entry = this.entry();
    if (!entry) return;
    this.save(null);
    this.render();
    this.app.toaster.show('Songtext gelöscht.', {
      action: {
        label: 'Rückgängig',
        run: () => {
          this.save(entry);
          if (this.dialog.open) this.render();
        },
      },
    });
  }
}

/** Ends never reach past the next line and never come before their own start. */
function tidyEnds(lines: TimedLine[]): TimedLine[] {
  return lines.map((line, i) => {
    if (line.start === null) return line;
    const next = lines[i + 1]?.start ?? null;
    let end = Math.max(line.end ?? line.start + 0.4, line.start + 0.4);
    if (next !== null) end = Math.min(end, Math.max(line.start, next));
    return { ...line, end };
  });
}
