import type { AppContext } from '../context';
import { button, formatTime, h, icon, iconButton } from '../dom';

export interface PlaybackActions {
  toggleFullscreen(): void;
  hideInterface(): void;
  togglePanel(): void;
}

/** Under the preview: playback, what is playing (changed in step ①) and the view. */
export class PlaybackBar {
  readonly element: HTMLElement;
  private readonly previous: HTMLButtonElement;
  private readonly play: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly title = h('span', { class: 'track-title' });
  private readonly change: HTMLButtonElement;
  private readonly position = h('span', { class: 'time' }, '0:00');
  private readonly duration = h('span', { class: 'time' }, '0:00');
  private readonly seek = h('input', {
    type: 'range',
    class: 'slider seek',
    min: 0,
    max: 0,
    step: 0.1,
    value: 0,
    'aria-label': 'Position im Song',
  });
  private readonly timeline: HTMLElement;
  private readonly mute: HTMLButtonElement;
  private readonly volume = h('input', { type: 'range', class: 'slider volume', min: 0, max: 1, step: 0.01, 'aria-label': 'Lautstärke' });
  private readonly fullscreen: HTMLButtonElement;
  private readonly panelToggle: HTMLButtonElement;
  private dragging = false;
  private lastVolume = 0.8;

  constructor(
    private readonly app: AppContext,
    actions: PlaybackActions,
  ) {
    const { engine } = app;
    this.previous = iconButton('previous', 'Vorheriger Song', () => engine.previous());
    this.play = iconButton('play', 'Abspielen', () => engine.togglePlay(), { class: 'icon-btn play' });
    this.next = iconButton('next', 'Nächster Song', () => engine.next());
    this.change = button('ändern', () => app.goTo('start'), { class: 'link-btn source-change' });

    this.seek.addEventListener('pointerdown', () => (this.dragging = true));
    this.seek.addEventListener('pointerup', () => (this.dragging = false));
    this.seek.addEventListener('input', () => {
      engine.seekTo(Number(this.seek.value));
      this.updateTime();
    });
    this.seek.addEventListener('change', () => (this.dragging = false));

    this.lastVolume = engine.volume > 0 ? engine.volume : 0.8;
    this.volume.addEventListener('input', () => this.setVolume(Number(this.volume.value)));
    this.mute = iconButton('volume', 'Stummschalten', () => this.setVolume(engine.volume > 0 ? 0 : this.lastVolume));
    this.syncVolume();

    this.fullscreen = iconButton('fullscreen', 'Vollbild (F)', () => actions.toggleFullscreen());
    this.fullscreen.hidden = !document.fullscreenEnabled;
    this.panelToggle = iconButton('sliders', 'Schritte ein- und ausblenden (P)', () => actions.togglePanel());

    this.timeline = h('div', { class: 'timeline' }, this.position, this.seek, this.duration);
    this.element = h(
      'footer',
      { class: 'playback-bar' },
      h('div', { class: 'playback' }, this.previous, this.play, this.next),
      h('div', { class: 'track' }, h('div', { class: 'track-line' }, this.title, this.change), this.timeline),
      h('div', { class: 'volume-group' }, this.mute, this.volume),
      h(
        'div',
        { class: 'view-group' },
        this.fullscreen,
        iconButton('hide', 'Bedienung ausblenden (H)', () => actions.hideInterface()),
        this.panelToggle,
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
    const isFile = engine.source === 'file';
    const track = engine.track;
    const playlist = isFile && track !== null && track.total > 1;
    this.previous.hidden = !playlist;
    this.next.hidden = !playlist;
    this.next.disabled = !engine.hasNext;
    this.play.disabled = !isFile;
    const playing = isFile && !engine.element.paused;
    this.play.replaceChildren(icon(playing ? 'pause' : 'play'));
    const label = playing ? 'Pause (Leertaste)' : 'Abspielen (Leertaste)';
    this.play.setAttribute('aria-label', label);
    this.play.title = label;

    this.title.textContent =
      engine.source === 'mic'
        ? 'Mikrofon aktiv'
        : engine.source === 'display'
          ? 'System-Audio aktiv'
          : track
            ? playlist
              ? `${track.name} (${track.index + 1}/${track.total})`
              : track.name
            : settings.goal === 'canvas'
              ? 'Kein Song gewählt – der Canvas braucht keinen'
              : 'Beispiel-Takt: noch kein Song gewählt';
    this.title.title = this.title.textContent;
    this.change.textContent = engine.source === 'none' ? (settings.goal === 'live' ? 'Quelle wählen' : 'Song wählen') : 'ändern';
    this.change.setAttribute('aria-label', engine.source === 'none' ? this.change.textContent : 'Quelle ändern');
    this.timeline.hidden = !isFile;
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
