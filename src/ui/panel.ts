import { analysisSchema, type AudioFrame } from '../audio/analysis';
import { messageOf } from '../errors';
import type { Settings } from '../export/settings';
import { webglAvailable } from '../render/gl';
import { POST_EFFECT_KEYS, SHADER_BACKGROUNDS, backgroundSchema, effectsSchema } from '../render/schemas';
import type { ParamPrimitive } from '../params/schema';
import { CanvasTab } from './canvasTab';
import { BACKGROUND_PALETTES, FILTER_LOOKS, lookValues, type FilterLook } from './catalog';
import { IMAGE_ACCEPT, decodeImage, type AppContext } from './context';
import { paletteRow, renderParams, rerender, type ExtraRow } from './controls';
import { button, h, icon, iconButton, pickFiles, uid, type IconName } from './dom';
import { LayersTab } from './layersTab';
import { ObjectLightStatus } from './objectLight';
import { PresetsTab } from './presetsTab';

type TabId = Settings['tab'];

/** Settings panel with tabs following the WAI-ARIA tabs pattern (automatic activation). */
export class Panel {
  readonly element: HTMLElement;
  readonly presets: PresetsTab;
  readonly canvas: CanvasTab;
  private readonly tabs = new Map<TabId, { tab: HTMLButtonElement; panel: HTMLElement }>();
  private readonly detail: HTMLElement;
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
    this.canvas = new CanvasTab(app);

    const tablist = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Einstellungen' });
    const content: [TabId, string, IconName, HTMLElement][] = [
      ['layers', 'Ebenen', 'layers', layers.element],
      ['scene', 'Szene', 'sun', scene.element],
      ['audio', 'Audio', 'wave', audio.element],
      ['presets', 'Presets', 'grid', this.presets.element],
      ['canvas', 'Canvas', 'phone', this.canvas.element],
    ];
    const panels = h('div', { class: 'tab-panels' });
    for (const [id, label, iconName, body] of content) {
      const tabId = uid('tab');
      const panelId = uid('tabpanel');
      const tab = h('button', { type: 'button', role: 'tab', id: tabId, 'aria-controls': panelId }, icon(iconName), h('span', {}, label));
      const panel = h('div', { role: 'tabpanel', id: panelId, 'aria-labelledby': tabId, tabindex: 0 }, body);
      tab.addEventListener('click', () => this.select(id));
      tab.addEventListener('keydown', (event) => this.onTabKey(event, id));
      tablist.append(tab);
      panels.append(panel);
      this.tabs.set(id, { tab, panel });
    }
    const close = iconButton('close', 'Einstellungen schließen', onClose, { class: 'icon-btn panel-close' });
    this.detail = this.detailToggle();
    this.element = h(
      'aside',
      { class: 'panel', 'aria-label': 'Einstellungen' },
      h('div', { class: 'panel-head' }, tablist, close),
      this.detail,
      panels,
    );
    this.select(app.settings.tab, false);
  }

  /** "Wichtiges" shows a short list of essential controls; "Alle Optionen" shows everything. */
  private detailToggle(): HTMLElement {
    const name = uid('detail');
    const group = h('div', { class: 'segments detail-toggle', role: 'radiogroup', 'aria-label': 'Umfang der Einstellungen' });
    for (const [value, label] of [['basic', 'Wichtiges'], ['all', 'Alle Optionen']] as const) {
      const radio = h('input', { type: 'radio', class: 'segment-input', name, value, checked: this.app.settings.detail === value });
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        this.app.settings.detail = value;
        this.app.settingsChanged();
        this.app.store.changed('view');
      });
      group.append(h('label', { class: 'segment' }, radio, h('span', {}, label)));
    }
    // Keep the toggle in sync when another control ("Alle Optionen anzeigen") switches the view.
    this.app.store.addEventListener('change', (event) => {
      if ((event as CustomEvent).detail !== 'view') return;
      for (const radio of group.querySelectorAll<HTMLInputElement>('input')) radio.checked = radio.value === this.app.settings.detail;
    });
    return h('div', { class: 'panel-detail' }, group);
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
    if (id === 'presets') this.presets.onShow();
    if (id === 'canvas') this.canvas.onShow();
    // Presets and Canvas show no parameter lists, so the essentials switch would do nothing.
    this.detail.hidden = id === 'presets' || id === 'canvas';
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
  private looks: [HTMLButtonElement, FilterLook][] = [];
  private readonly objectStatus: ObjectLightStatus;

  constructor(private readonly app: AppContext) {
    this.objectStatus = new ObjectLightStatus(app);
    app.store.addEventListener('change', (event) => {
      const kind = (event as CustomEvent).detail;
      if (kind === 'structure' || kind === 'view') this.render();
      else if (kind === 'params') this.syncLooks();
    });
    this.render();
  }

  private render(): void {
    const { scene } = this.app.store;
    const onChange = () => this.app.store.changed('params');
    const essentialsOnly = this.app.settings.detail === 'basic';
    const shaderOnly = { key: 'mode', values: [...SHADER_BACKGROUNDS.keys()] };
    const note = (text: string) => h('p', { class: 'note' }, text);

    this.objectStatus.refresh();
    const backgroundExtras: ExtraRow[] = [
      { group: 'Bild', element: this.imagePicker(), showIf: { key: 'mode', values: ['image'] }, essential: true },
      { group: 'Objekt-Licht', element: this.objectStatus.element, showIf: { key: 'mode', values: ['image'] }, essential: true, before: 'objectBoost' },
      {
        group: 'Hintergrund',
        element: paletteRow(BACKGROUND_PALETTES, (palette) =>
          this.assign(scene.background, { shaderColor1: palette.colors[0], shaderColor2: palette.colors[1] }, `Farben „${palette.name}“ übernommen.`),
        ),
        showIf: shaderOnly,
        essential: true,
        before: 'shaderGlow',
      },
    ];
    const effectsExtras: ExtraRow[] = [];
    if (!webglAvailable()) {
      backgroundExtras.push({
        group: 'Hintergrund',
        element: note('Dein Browser bietet kein WebGL 2. Animierte Hintergründe erscheinen deshalb als einfacher Verlauf.'),
        showIf: shaderOnly,
        essential: true,
        before: 'shaderColor1',
      });
      effectsExtras.push({
        group: 'Farbe',
        element: note('Dein Browser bietet kein WebGL 2. Filter-Looks, Farbe, Retro, Verzerrung, Zoom-Schub, RGB-Versatz und Glitch wirken deshalb nicht.'),
        essential: true,
        before: 'saturation',
      });
    }
    effectsExtras.push({ group: 'Farbe', element: this.lookRow(), essential: true, before: 'saturation' });
    if (this.app.reducedMotion()) {
      effectsExtras.push({
        group: 'Beat-Effekte',
        element: note('Die Beat-Effekte sind in der Vorschau aus, weil dein System „Bewegung reduzieren“ verwendet. Im exportierten Video sind sie enthalten.'),
      });
    }
    this.element.replaceChildren(
      renderParams(backgroundSchema, scene.background, { onChange, extras: backgroundExtras, essentialsOnly }),
      renderParams(effectsSchema, scene.effects, {
        onChange,
        collapsed: ['Retro', 'Verzerrung'],
        extras: effectsExtras,
        essentialsOnly,
      }),
    );
  }

  /** Applies several values at once, with an undo button in the toast. */
  private assign(target: Record<string, ParamPrimitive>, values: Readonly<Record<string, ParamPrimitive>>, message: string): void {
    const previous = { ...target };
    Object.assign(target, values);
    this.app.store.changed('params');
    rerender(this.element, () => this.render());
    this.app.toaster.show(message, {
      action: {
        label: 'Rückgängig',
        run: () => {
          Object.assign(target, previous);
          this.app.store.changed('params');
          rerender(this.element, () => this.render());
        },
      },
    });
  }

  private lookRow(): HTMLElement {
    const { effects } = this.app.store.scene;
    const row = h('div', { class: 'chip-row', role: 'group', 'aria-label': 'Filter-Looks' });
    this.looks = FILTER_LOOKS.map((look) => {
      const chip = button(look.name, () => this.assign(effects, lookValues(look), `Look „${look.name}“ übernommen.`), {
        class: 'chip',
        'aria-pressed': 'false',
      });
      row.append(chip);
      return [chip, look];
    });
    this.syncLooks();
    return h('div', { class: 'param' }, h('div', { class: 'param-head' }, h('span', { class: 'param-label' }, 'Filter-Look')), row);
  }

  /** Marks the look whose values are currently set, if any. */
  private syncLooks(): void {
    const { effects } = this.app.store.scene;
    for (const [chip, look] of this.looks) {
      const values = lookValues(look);
      chip.setAttribute('aria-pressed', String(POST_EFFECT_KEYS.every((key) => effects[key] === values[key])));
    }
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
      const kind = (event as CustomEvent).detail;
      if (kind === 'structure' || kind === 'view') this.render();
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
        essentialsOnly: this.app.settings.detail === 'basic',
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
