import { settingsSchema } from '../export/settings';
import type { AppContext } from './context';
import { button, formatTime, h, icon, iconButton } from './dom';

export interface TransportActions {
  useMicrophone(): void;
  useDisplayAudio(): void;
  toggleFullscreen(): void;
  hideInterface(): void;
  togglePanel(): void;
  openExport(): void;
}

const ASPECT_SHORT: Record<string, string> = { fill: 'Fenster' };

export class Transport {
  readonly element: HTMLElement;
  private readonly sources: Record<'file' | 'mic' | 'display', HTMLButtonElement>;
  private readonly previous: HTMLButtonElement;
  private readonly play: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly title = h('span', { class: 'track-title' });
  private readonly position = h('span', { class: 'time' }, '0:00');
  private readonly duration = h('span', { class: 'time' }, '0:00');
  private readonly seek = h('input', {
    type: 'range',
    class: 'slider seek',
    min: 0,
    max: 0,
    step: 0.1,
    value: 0,
    'aria-label': 'Position im Titel',
  });
  private readonly timeline: HTMLElement;
  private readonly mute: HTMLButtonElement;
  private readonly volume = h('input', { type: 'range', class: 'slider volume', min: 0, max: 1, step: 0.01, 'aria-label': 'Lautstärke' });
  private readonly aspect = h('select', { class: 'aspect', 'aria-label': 'Bildformat' });
  private readonly fullscreen: HTMLButtonElement;
  private readonly panelToggle: HTMLButtonElement;
  private dragging = false;
  private lastVolume = 0.8;

  constructor(
    private readonly app: AppContext,
    actions: TransportActions,
  ) {
    const { engine } = app;
    this.sources = {
      file: button([icon('music'), h('span', { class: 'btn-label' }, 'Datei')], () => app.openAudioFiles(), {
        class: 'btn btn-source',
        title: 'Audiodateien öffnen (mehrere möglich)',
      }),
      mic: button([icon('mic'), h('span', { class: 'btn-label' }, 'Mikrofon')], () => actions.useMicrophone(), { class: 'btn btn-source' }),
      display: button([icon('monitor'), h('span', { class: 'btn-label' }, 'System')], () => actions.useDisplayAudio(), {
        class: 'btn btn-source',
        title: 'Ton eines Tabs oder des Systems teilen (Chrome, Edge)',
      }),
    };
    this.previous = iconButton('previous', 'Vorheriger Titel', () => engine.previous());
    this.play = iconButton('play', 'Abspielen', () => engine.togglePlay(), { class: 'icon-btn play' });
    this.next = iconButton('next', 'Nächster Titel', () => engine.next());

    this.seek.addEventListener('pointerdown', () => (this.dragging = true));
    this.seek.addEventListener('pointerup', () => (this.dragging = false));
    this.seek.addEventListener('input', () => {
      engine.seekTo(Number(this.seek.value));
      this.updateTime();
    });
    this.seek.addEventListener('change', () => (this.dragging = false));

    this.lastVolume = engine.volume > 0 ? engine.volume : 0.8;
    this.volume.addEventListener('input', () => this.setVolume(Number(this.volume.value)));
    this.mute = iconButton('volume', 'Stummschalten', () =>
      this.setVolume(engine.volume > 0 ? 0 : this.lastVolume),
    );
    this.syncVolume();

    for (const option of settingsSchema.aspect.options) {
      this.aspect.append(
        h('option', { value: option.value, selected: option.value === app.settings.aspect }, ASPECT_SHORT[option.value] ?? option.value),
      );
    }
    this.aspect.addEventListener('change', () => {
      app.settings.aspect = this.aspect.value as typeof app.settings.aspect;
      app.settingsChanged();
    });

    this.fullscreen = iconButton('fullscreen', 'Vollbild (F)', () => actions.toggleFullscreen());
    this.fullscreen.hidden = !document.fullscreenEnabled;
    this.panelToggle = iconButton('sliders', 'Einstellungen ein/aus (P)', () => actions.togglePanel());

    this.timeline = h('div', { class: 'timeline' }, this.position, this.seek, this.duration);
    this.element = h(
      'footer',
      { class: 'transport' },
      h('div', { class: 'source-group', role: 'group', 'aria-label': 'Audioquelle' }, this.sources.file, this.sources.mic, this.sources.display),
      h('div', { class: 'playback' }, this.previous, this.play, this.next),
      h('div', { class: 'track' }, this.title, this.timeline),
      h('div', { class: 'volume-group' }, this.mute, this.volume),
      h(
        'div',
        { class: 'view-group' },
        this.aspect,
        this.fullscreen,
        iconButton('hide', 'Oberfläche ausblenden (H)', () => actions.hideInterface()),
        this.panelToggle,
        button([icon('film'), h('span', { class: 'btn-label' }, 'Video exportieren')], () => actions.openExport(), {
          class: 'btn btn-primary export-button',
          title: 'Video exportieren (E)',
        }),
      ),
    );

    for (const type of ['play', 'pause', 'ended', 'emptied', 'durationchange', 'loadedmetadata'] as const) {
      engine.element.addEventListener(type, () => this.update());
    }
    engine.element.addEventListener('timeupdate', () => this.updateTime());
    engine.addEventListener('change', () => this.update());
    this.update();
  }

  update(): void {
    const { engine, settings } = this.app;
    for (const [kind, el] of Object.entries(this.sources)) {
      el.setAttribute('aria-pressed', String(engine.source === kind));
    }
    const isFile = engine.source === 'file';
    const track = engine.track;
    this.previous.disabled = !isFile;
    this.next.disabled = !engine.hasNext;
    this.play.disabled = !isFile;
    const playing = isFile && !engine.element.paused;
    this.play.replaceChildren(icon(playing ? 'pause' : 'play'));
    this.play.setAttribute('aria-label', playing ? 'Pause (Leertaste)' : 'Abspielen (Leertaste)');
    this.play.title = playing ? 'Pause (Leertaste)' : 'Abspielen (Leertaste)';

    this.title.textContent =
      engine.source === 'mic'
        ? 'Mikrofon aktiv'
        : engine.source === 'display'
          ? 'System-Audio aktiv'
          : track
            ? track.total > 1
              ? `${track.name} (${track.index + 1}/${track.total})`
              : track.name
            : 'Keine Quelle gewählt';
    this.title.title = this.title.textContent;
    this.timeline.hidden = !isFile;
    this.aspect.value = settings.aspect;
    this.panelToggle.setAttribute('aria-pressed', String(settings.panel));
    this.updateTime();
  }

  setFullscreen(active: boolean): void {
    this.fullscreen.replaceChildren(icon(active ? 'fullscreenExit' : 'fullscreen'));
    const label = active ? 'Vollbild beenden (F)' : 'Vollbild (F)';
    this.fullscreen.setAttribute('aria-label', label);
    this.fullscreen.title = label;
  }

  private updateTime(): void {
    const media = this.app.engine.element;
    const duration = Number.isFinite(media.duration) ? media.duration : 0;
    this.seek.max = String(duration);
    if (!this.dragging) this.seek.value = String(media.currentTime);
    this.seek.style.setProperty('--fill', `${duration > 0 ? (Number(this.seek.value) / duration) * 100 : 0}%`);
    this.seek.setAttribute('aria-valuetext', `${formatTime(media.currentTime)} von ${formatTime(duration)}`);
    this.position.textContent = formatTime(media.currentTime);
    this.duration.textContent = formatTime(duration);
  }

  private setVolume(value: number): void {
    const { engine, settings } = this.app;
    if (value > 0) this.lastVolume = value;
    engine.setVolume(value);
    this.syncVolume();
    settings.volume = engine.volume;
    this.app.settingsChanged();
  }

  private syncVolume(): void {
    const { volume } = this.app.engine;
    this.volume.value = String(volume);
    this.volume.style.setProperty('--fill', `${volume * 100}%`);
    const muted = volume === 0;
    this.mute.replaceChildren(icon(muted ? 'mute' : 'volume'));
    this.mute.setAttribute('aria-label', muted ? 'Ton an' : 'Stummschalten');
    this.mute.title = muted ? 'Ton an' : 'Stummschalten';
  }
}
