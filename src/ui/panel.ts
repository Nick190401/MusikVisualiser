import { analysisSchema, type AudioFrame } from '../audio/analysis';
import { messageOf } from '../errors';
import type { Settings } from '../export/settings';
import { backgroundSchema, effectsSchema } from '../render/schemas';
import { IMAGE_ACCEPT, decodeImage, type AppContext } from './context';
import { renderParams } from './controls';
import { button, h, icon, iconButton, pickFiles, uid } from './dom';
import { LayersTab } from './layersTab';
import { PresetsTab } from './presetsTab';

type TabId = Settings['tab'];

/** Settings panel with tabs following the WAI-ARIA tabs pattern (automatic activation). */
export class Panel {
  readonly element: HTMLElement;
  readonly presets: PresetsTab;
  private readonly tabs = new Map<TabId, { tab: HTMLButtonElement; panel: HTMLElement }>();
  private readonly meters: AudioMeters;

  constructor(
    private readonly app: AppContext,
    onClose: () => void,
  ) {
    const layers = new LayersTab(app);
    const scene = new SceneTab(app);
    this.meters = new AudioMeters();
    const audio = new AudioTab(app, this.meters);
    this.presets = new PresetsTab(app);

    const tablist = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Einstellungen' });
    const content: [TabId, string, HTMLElement][] = [
      ['layers', 'Ebenen', layers.element],
      ['scene', 'Szene', scene.element],
      ['audio', 'Audio', audio.element],
      ['presets', 'Presets', this.presets.element],
    ];
    const panels = h('div', { class: 'tab-panels' });
    for (const [id, label, body] of content) {
      const tabId = uid('tab');
      const panelId = uid('tabpanel');
      const tab = h('button', { type: 'button', role: 'tab', id: tabId, 'aria-controls': panelId }, label);
      const panel = h('div', { role: 'tabpanel', id: panelId, 'aria-labelledby': tabId, tabindex: 0 }, body);
      tab.addEventListener('click', () => this.select(id));
      tab.addEventListener('keydown', (event) => this.onTabKey(event, id));
      tablist.append(tab);
      panels.append(panel);
      this.tabs.set(id, { tab, panel });
    }
    const close = iconButton('close', 'Einstellungen schließen', onClose, { class: 'icon-btn panel-close' });
    this.element = h(
      'aside',
      { class: 'panel', 'aria-label': 'Einstellungen' },
      h('div', { class: 'panel-head' }, tablist, close),
      panels,
    );
    this.select(app.settings.tab, false);
  }

  get activeTab(): TabId {
    return this.app.settings.tab;
  }

  select(id: TabId, persist = true): void {
    for (const [key, { tab, panel }] of this.tabs) {
      const active = key === id;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      panel.hidden = !active;
    }
    if (persist && this.app.settings.tab !== id) {
      this.app.settings.tab = id;
      this.app.settingsChanged();
    }
  }

  /** Live audio readouts; only touches the DOM while the audio tab is visible. */
  updateMeters(frame: AudioFrame): void {
    if (this.app.settings.tab === 'audio' && this.app.settings.panel) this.meters.update(frame);
  }

  private onTabKey(event: KeyboardEvent, id: TabId): void {
    const ids = [...this.tabs.keys()];
    const index = ids.indexOf(id);
    const next =
      event.key === 'ArrowRight'
        ? ids[(index + 1) % ids.length]
        : event.key === 'ArrowLeft'
          ? ids[(index - 1 + ids.length) % ids.length]
          : event.key === 'Home'
            ? ids[0]
            : event.key === 'End'
              ? ids[ids.length - 1]
              : null;
    if (!next) return;
    event.preventDefault();
    this.select(next);
    this.tabs.get(next)?.tab.focus();
  }
}

class SceneTab {
  readonly element = h('div', { class: 'tab-content' });

  constructor(private readonly app: AppContext) {
    app.store.addEventListener('change', (event) => {
      if ((event as CustomEvent).detail === 'structure') this.render();
    });
    this.render();
  }

  private render(): void {
    const { scene } = this.app.store;
    const onChange = () => this.app.store.changed('params');
    const motionNote = h(
      'p',
      { class: 'note' },
      'Wackeln und Blitz sind ausgeschaltet, weil dein System „Bewegung reduzieren“ verwendet.',
    );
    this.element.replaceChildren(
      renderParams(backgroundSchema, scene.background, {
        onChange,
        extras: [{ group: 'Bild', element: this.imagePicker(), showIf: { key: 'mode', values: ['image'] } }],
      }),
      renderParams(effectsSchema, scene.effects, {
        onChange,
        extras: this.app.reducedMotion() ? [{ group: 'Beat-Effekte', element: motionNote }] : [],
      }),
    );
  }

  private imagePicker(): HTMLElement {
    const { assets } = this.app;
    const status = h('span', { class: 'file-status' }, assets.backgroundName ?? 'Kein Bild gewählt');
    const remove = button('Entfernen', () => {
      assets.background = null;
      assets.backgroundName = null;
      this.render();
    }, { class: 'btn btn-small', hidden: !assets.background });
    const choose = button(
      [icon('image'), assets.background ? 'Anderes Bild…' : 'Bild wählen…'],
      async () => {
        const [file] = await pickFiles(IMAGE_ACCEPT);
        if (!file) return;
        try {
          assets.background = await decodeImage(file);
          assets.backgroundName = file.name;
          this.render();
        } catch (error) {
          this.app.toaster.error(messageOf(error, 'Das Bild konnte nicht geladen werden.'));
        }
      },
      { class: 'btn' },
    );
    return h(
      'div',
      { class: 'param file-param' },
      h('div', { class: 'file-row' }, choose, remove, status),
      h('p', { class: 'hint' }, 'Das Bild bleibt bis zum Neuladen der Seite und wird nicht in Presets gespeichert.'),
    );
  }
}

class AudioMeters {
  readonly element: HTMLElement;
  private readonly bars: [HTMLMeterElement, keyof AudioFrame][] = [];
  private readonly beat = h('span', { class: 'beat-lamp' }, 'Beat');
  private last = 0;

  constructor() {
    const rows: HTMLElement[] = [];
    for (const [label, key] of [
      ['Bass', 'bass'],
      ['Mitten', 'mid'],
      ['Höhen', 'treble'],
    ] as const) {
      const id = uid('meter');
      const meter = h('meter', { id, min: 0, max: 1, value: 0 });
      this.bars.push([meter, key]);
      rows.push(h('div', { class: 'meter-row' }, h('label', { for: id }, label), meter));
    }
    this.element = h('div', { class: 'meters' }, ...rows, this.beat);
  }

  update(frame: AudioFrame): void {
    const now = performance.now();
    if (now - this.last < 60) return;
    this.last = now;
    for (const [meter, key] of this.bars) meter.value = frame[key] as number;
    this.beat.classList.toggle('on', frame.beatPulse > 0.5);
  }
}

class AudioTab {
  readonly element = h('div', { class: 'tab-content' });
  private readonly devices = h('div', { class: 'device-row' });

  constructor(
    private readonly app: AppContext,
    private readonly meters: AudioMeters,
  ) {
    app.store.addEventListener('change', (event) => {
      if ((event as CustomEvent).detail === 'structure') this.render();
    });
    app.engine.addEventListener('change', () => void this.renderDevices());
    this.render();
  }

  private render(): void {
    this.element.replaceChildren(
      h('h2', { class: 'section-title' }, 'Live-Pegel'),
      this.meters.element,
      this.devices,
      renderParams(analysisSchema, this.app.store.scene.audio, {
        onChange: () => this.app.store.changed('params'),
        collapsed: ['Analyse'],
      }),
    );
    void this.renderDevices();
  }

  private async renderDevices(): Promise<void> {
    const { engine } = this.app;
    if (engine.source !== 'mic') {
      this.devices.replaceChildren();
      return;
    }
    const list = await engine.inputDevices().catch(() => []);
    if (list.length < 2) {
      this.devices.replaceChildren();
      return;
    }
    const id = uid('device');
    const select = h('select', { id });
    for (const device of list) {
      select.append(
        h('option', { value: device.deviceId, selected: device.deviceId === engine.deviceId }, device.label || 'Eingang'),
      );
    }
    select.addEventListener('change', () => {
      engine.useMicrophone(select.value).catch((error) => this.app.toaster.error(messageOf(error, 'Eingang konnte nicht gewechselt werden.')));
    });
    this.devices.replaceChildren(h('div', { class: 'param' }, h('label', { for: id }, 'Eingabegerät'), select));
  }
}
