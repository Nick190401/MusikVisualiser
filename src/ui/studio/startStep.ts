import { messageOf } from '../../errors';
import type { AppContext } from '../context';
import { button, formatTime, h, icon, keepFocus, uid } from '../dom';
import { GOALS, goalInfo, type Goal } from './goals';

const SWATCH_LABELS = { primary: 'Hauptfarbe', secondary: 'Zweitfarbe', dark: 'Grundton', light: 'Lichtfarbe' } as const;

/** Step ①: what to make, and the sound (and cover) it is made from. */
export class StartStep {
  readonly element = h('div', { class: 'step-content start-step' });
  private readonly sourceArea = h('div', { class: 'source-area' });
  private readonly goalName = uid('goal');

  constructor(private readonly app: AppContext) {
    const legendId = uid('goal-legend');
    const cards = h('div', { class: 'goal-cards', role: 'radiogroup', 'aria-labelledby': legendId });
    for (const goal of GOALS) {
      const input = h('input', { type: 'radio', name: this.goalName, value: goal.id, class: 'goal-input' });
      input.addEventListener('change', () => {
        if (input.checked) this.setGoal(goal.id);
      });
      cards.append(
        h(
          'label',
          { class: 'goal-card' },
          input,
          h('span', { class: 'goal-icon', 'aria-hidden': 'true' }, icon(goal.icon)),
          h('span', { class: 'goal-text' }, h('span', { class: 'goal-name' }, goal.name), h('span', { class: 'goal-summary' }, goal.summary)),
        ),
      );
    }
    this.element.append(
      h('section', { class: 'source-section' }, h('h3', { class: 'section-title', id: legendId }, 'Was möchtest du erstellen?'), cards),
      this.sourceArea,
    );
    app.engine.addEventListener('change', () => this.renderSource());
    app.engine.element.addEventListener('loadedmetadata', () => this.renderSource());
    app.cover.addEventListener('change', () => this.renderSource());
    this.render();
  }

  render(): void {
    for (const input of this.element.querySelectorAll<HTMLInputElement>('.goal-input')) input.checked = input.value === this.app.settings.goal;
    this.renderSource();
  }

  private setGoal(goal: Goal): void {
    const { settings } = this.app;
    settings.goal = goal;
    // The goal decides the format; "Mehr Optionen" in the last step can still change it.
    settings.aspect = goalInfo(goal).aspect;
    this.app.settingsChanged();
    this.renderSource();
  }

  private renderSource(): void {
    const goal = this.app.settings.goal;
    keepFocus(this.sourceArea, () => {
      if (goal === 'live') this.sourceArea.replaceChildren(...this.liveSource());
      else if (goal === 'canvas') this.sourceArea.replaceChildren(this.coverRow(), this.songRow(true));
      else this.sourceArea.replaceChildren(this.songRow(false));
    });
  }

  private songRow(optional: boolean): HTMLElement {
    const { engine } = this.app;
    const track = engine.source === 'file' ? engine.track : null;
    const title = h('h3', { class: 'section-title' }, optional ? 'Song (freiwillig)' : 'Dein Song');
    if (!track) {
      return h(
        'section',
        { class: 'source-section' },
        title,
        button(
          [icon('music'), h('span', { class: 'drop-main' }, 'Song wählen'), h('span', { class: 'drop-sub' }, 'oder eine Audiodatei hierher ziehen')],
          () => this.app.openAudioFiles(),
          { class: 'drop-zone', 'data-key': 'song-picker' },
        ),
        h(
          'p',
          { class: 'hint' },
          optional
            ? 'Nur zum Mithören beim Gestalten: Der Canvas selbst reagiert nicht auf Musik.'
            : 'MP3, WAV, FLAC, M4A und mehr. Mehrere Dateien werden eine Wiedergabeliste. Der Song bleibt auf deinem Gerät.',
        ),
      );
    }
    const duration = Number.isFinite(engine.element.duration) ? ` · ${formatTime(engine.element.duration)}` : '';
    const name = track.total > 1 ? `${track.name} (${track.index + 1} von ${track.total})` : track.name;
    return h(
      'section',
      { class: 'source-section' },
      title,
      h(
        'div',
        { class: 'source-card' },
        h('span', { class: 'source-icon', 'aria-hidden': 'true' }, icon('music')),
        h('span', { class: 'source-name' }, h('strong', {}, name), duration),
        button('Anderen wählen…', () => this.app.openAudioFiles(), { class: 'btn btn-small', 'data-key': 'song-picker' }),
      ),
    );
  }

  private coverRow(): HTMLElement {
    const { cover, assets } = this.app;
    const chosen = assets.cover;
    const preview = h('canvas', { class: 'cover-preview', width: 96, height: 96, 'aria-hidden': 'true' });
    const ctx = preview.getContext('2d');
    if (chosen && ctx) {
      const side = Math.min(chosen.image.width, chosen.image.height);
      ctx.drawImage(chosen.image, (chosen.image.width - side) / 2, (chosen.image.height - side) / 2, side, side, 0, 0, 96, 96);
    }
    const parts: (HTMLElement | null)[] = [
      h(
        'div',
        { class: 'source-card cover-card' },
        preview,
        h('span', { class: 'source-name' }, chosen ? h('strong', {}, chosen.name) : 'Noch kein Cover gewählt'),
        button([icon('image'), chosen ? 'Anderes Cover…' : 'Cover wählen…'], () => void cover.choose(), {
          class: chosen ? 'btn btn-small' : 'btn btn-primary btn-small',
          'data-key': 'cover-picker',
        }),
      ),
    ];
    if (chosen) {
      const swatches = h('ul', { class: 'cover-swatches', 'aria-label': 'Farben aus dem Cover' });
      for (const [key, label] of Object.entries(SWATCH_LABELS) as [keyof typeof SWATCH_LABELS, string][]) {
        const dot = h('span', { class: 'swatch-dot' });
        dot.style.backgroundColor = chosen.colors[key];
        swatches.append(h('li', {}, dot, h('span', {}, label)));
      }
      parts.push(swatches, h('p', { class: 'hint' }, 'Die Canvas-Looks übernehmen diese Farben.'));
    } else {
      parts.push(h('p', { class: 'hint' }, 'Am besten das quadratische Release-Cover. Es bleibt auf deinem Gerät, bis du die Seite neu lädst.'));
    }
    return h('section', { class: 'source-section' }, h('h3', { class: 'section-title' }, 'Dein Cover'), ...parts);
  }

  private liveSource(): HTMLElement[] {
    const { engine } = this.app;
    const displayAvailable = typeof navigator.mediaDevices?.getDisplayMedia === 'function';
    const mic = button([icon('mic'), 'Mikrofon'], () => this.app.useMicrophone(), { class: 'btn source-button', 'aria-pressed': String(engine.source === 'mic') });
    const display = button([icon('monitor'), 'System-Audio'], () => this.app.useDisplayAudio(), {
      class: 'btn source-button',
      'aria-pressed': String(engine.source === 'display'),
      disabled: !displayAvailable,
    });
    const devices = h('div', { class: 'device-row' });
    if (engine.source === 'mic') void this.renderDevices(devices);
    return [
      h(
        'section',
        { class: 'source-section' },
        h('h3', { class: 'section-title' }, 'Woher kommt der Ton?'),
        h('div', { class: 'button-row' }, mic, display),
        devices,
        h(
          'p',
          { class: 'hint' },
          displayAvailable
            ? 'System-Audio teilt den Ton eines Tabs oder des ganzen Systems (Chrome, Edge). Der Ton bleibt auf deinem Gerät.'
            : 'System-Audio braucht Chrome oder Edge am Computer. Das Mikrofon geht überall.',
        ),
        button('Oder eine Audiodatei abspielen', () => this.app.openAudioFiles(), { class: 'link-btn' }),
      ),
    ];
  }

  private async renderDevices(target: HTMLElement): Promise<void> {
    const { engine } = this.app;
    const list = await engine.inputDevices().catch(() => []);
    if (list.length < 2) return;
    const id = uid('device');
    const select = h('select', { id });
    for (const device of list) select.append(h('option', { value: device.deviceId, selected: device.deviceId === engine.deviceId }, device.label || 'Eingang'));
    select.addEventListener('change', () => {
      engine.useMicrophone(select.value).catch((error) => this.app.toaster.error(messageOf(error, 'Eingang konnte nicht gewechselt werden.')));
    });
    target.replaceChildren(h('div', { class: 'param' }, h('label', { for: id }, 'Eingabegerät'), h('div', { class: 'select-wrap' }, select)));
  }

  /** Whether this step's job is done: a song, a cover or a live source is there. */
  get done(): boolean {
    const { engine, assets, settings } = this.app;
    if (settings.goal === 'canvas') return assets.cover !== null;
    if (settings.goal === 'live') return engine.source !== 'none';
    return engine.source === 'file';
  }
}
