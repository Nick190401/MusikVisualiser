import { coverColors } from '../../render/coverColors';
import { webglAvailable } from '../../render/gl';
import { FILTER_LOOKS } from '../catalog';
import type { AppContext } from '../context';
import { button, h, icon, keepFocus, uid } from '../dom';
import { ObjectLightStatus } from '../objectLight';
import { chooseBackground, chooseLayerImage } from './pictures';
import {
  activeStyle,
  applyColors,
  applyStyle,
  BACKGROUND_STYLES,
  backgroundStyle,
  COLOR_SETS,
  hasLayer,
  reactionLevel,
  REACTIONS,
  setLayer,
  setReaction,
  showsColors,
  type ExtraLayer,
} from './quick';

/** Step ③: a few plain controls over the whole look; everything else is under "Erweitert". */
export class AdjustStep {
  readonly element = h('div', { class: 'step-content adjust-step' });
  private readonly objectStatus: ObjectLightStatus;
  /** Re-reads the state shown by chips and switches after a change elsewhere. */
  private sync: () => void = () => undefined;

  constructor(
    private readonly app: AppContext,
    private readonly openAdvanced: () => void,
  ) {
    this.objectStatus = new ObjectLightStatus(app);
    app.store.addEventListener('change', (event) => {
      if (!this.element.isConnected) return;
      const kind = (event as CustomEvent).detail;
      // Rebuilding while a slider is dragged would end the drag, so value changes only resync.
      if (kind === 'structure') this.render();
      else this.sync();
    });
    app.engine.addEventListener('change', () => {
      if (this.element.isConnected) this.render();
    });
  }

  render(): void {
    const syncs: (() => void)[] = [];
    keepFocus(this.element, () => this.element.replaceChildren(
      this.colorsSection(syncs),
      this.backgroundSection(syncs),
      this.styleSection(syncs),
      this.motionSection(syncs),
      this.contentSection(syncs),
      h(
        'div',
        { class: 'advanced-entry' },
        button(['Alle Einstellungen', h('span', { class: 'btn-note' }, 'Ebenen, Effekte, Audio'), icon('arrowRight')], () => this.openAdvanced(), { class: 'btn btn-block advanced-button' }),
      ),
    ));
    this.sync = () => {
      for (const sync of syncs) sync();
    };
    this.sync();
  }

  private changed(kind: 'params' | 'structure' = 'params'): void {
    this.app.store.changed(kind);
    if (kind === 'params') this.sync();
  }

  private section(title: string, ...children: (HTMLElement | null)[]): HTMLElement {
    const id = uid('adjust');
    return h('section', { class: 'adjust-section', 'aria-labelledby': id }, h('h3', { class: 'section-title', id }, title), ...children);
  }

  private chips<T>(label: string, items: readonly T[], name: (item: T) => string, pressed: (item: T) => boolean, pick: (item: T) => void, decorate?: (item: T) => HTMLElement | null): { row: HTMLElement; sync: () => void } {
    const row = h('div', { class: 'chip-row', role: 'group', 'aria-label': label });
    const buttons = items.map((item) => {
      const chip = button([decorate?.(item) ?? null, name(item)], () => pick(item), { class: 'chip', 'aria-pressed': 'false' });
      row.append(chip);
      return [chip, item] as const;
    });
    return {
      row,
      sync: () => {
        for (const [chip, item] of buttons) chip.setAttribute('aria-pressed', String(pressed(item)));
      },
    };
  }

  private colorsSection(syncs: (() => void)[]): HTMLElement {
    const { app } = this;
    const picture = app.assets.cover?.image ?? app.assets.background;
    const pictureColors = picture ? coverColors(picture) : null;
    const sets = [...(pictureColors ? [{ name: 'Aus dem Bild', colors: pictureColors }] : []), ...COLOR_SETS];
    const chips = this.chips(
      'Farben',
      sets,
      (set) => set.name,
      (set) => showsColors(app.store.scene, set.colors),
      (set) => {
        applyColors(app.store.scene, set.colors);
        this.changed();
      },
      (set) => {
        const dots = h('span', { class: 'chip-dots', 'aria-hidden': 'true' });
        for (const color of [set.colors.primary, set.colors.secondary]) {
          const dot = h('span', { class: 'chip-dot' });
          dot.style.backgroundColor = color;
          dots.append(dot);
        }
        return dots;
      },
    );
    syncs.push(chips.sync);
    return this.section('Farben', chips.row);
  }

  private backgroundSection(syncs: (() => void)[]): HTMLElement {
    const { app } = this;
    const bg = app.store.scene.background;
    const chips = this.chips(
      'Hintergrund',
      BACKGROUND_STYLES,
      (style) => style.name,
      (style) => backgroundStyle(app.store.scene).id === style.id,
      (style) => {
        if (style.mode === 'image' && !app.assets.background) {
          void chooseBackground(app);
          return;
        }
        app.store.scene.background.mode = style.mode;
        this.changed('structure');
      },
    );
    syncs.push(chips.sync);
    const parts: (HTMLElement | null)[] = [chips.row];
    if (!webglAvailable() && ['nebula', 'aurora', 'plasma', 'waves'].includes(bg.mode)) {
      parts.push(h('p', { class: 'note' }, 'Dein Browser bietet kein WebGL 2. Animierte Hintergründe erscheinen deshalb als einfacher Verlauf.'));
    }
    if (bg.mode === 'image') {
      const lightId = uid('object-light');
      const light = h('input', { type: 'checkbox', role: 'switch', class: 'switch', id: lightId, checked: bg.objectMode !== 'off' });
      light.addEventListener('change', () => {
        // A Canvas moves without the music, so its objects take turns by time instead of by beat.
        app.store.scene.background.objectMode = light.checked ? (app.settings.goal === 'canvas' ? 'drift' : 'cycle') : 'off';
        this.changed('structure');
      });
      this.objectStatus.refresh();
      parts.push(
        h(
          'div',
          { class: 'file-row' },
          h('span', { class: 'file-status' }, app.assets.backgroundName ?? 'Kein Bild gewählt'),
          button([icon('image'), app.assets.background ? 'Anderes Bild…' : 'Bild wählen…'], () => void chooseBackground(app), { class: 'btn btn-small', 'data-key': 'background-picker' }),
        ),
        h(
          'div',
          { class: 'switch-row' },
          h(
            'label',
            { for: lightId },
            app.settings.goal === 'canvas' ? 'Objekte im Bild leuchten nacheinander (KI)' : 'Objekte im Bild leuchten im Takt (KI)',
            h('span', { class: 'hint' }, 'Die KI läuft auf deinem Gerät. Beim ersten Mal lädt die Seite dafür ein Modell (rund 87 MB).'),
          ),
          light,
        ),
        bg.objectMode !== 'off' ? this.objectStatus.element : null,
      );
    }
    return this.section('Hintergrund', ...parts);
  }

  private styleSection(syncs: (() => void)[]): HTMLElement {
    const { app } = this;
    const chips = this.chips(
      'Stil',
      FILTER_LOOKS,
      (look) => look.name,
      (look) => activeStyle(app.store.scene)?.name === look.name,
      (look) => {
        applyStyle(app.store.scene, look);
        this.changed();
      },
    );
    syncs.push(chips.sync);
    return this.section('Stil', chips.row, webglAvailable() ? null : h('p', { class: 'note' }, 'Dein Browser bietet kein WebGL 2; die Stile wirken deshalb nicht.'));
  }

  private slider(label: string, min: number, max: number, step: number, read: () => number, write: (value: number) => void, valueText: (value: number) => string, ends: [string, string]): { row: HTMLElement; sync: () => void } {
    const id = uid('quick');
    const range = h('input', { type: 'range', class: 'slider', id, min, max, step });
    const shown = h('span', { class: 'slider-value' });
    const show = (value: number) => {
      range.value = String(value);
      range.style.setProperty('--fill', `${(((value - min) / (max - min)) * 100).toFixed(2)}%`);
      range.setAttribute('aria-valuetext', valueText(value));
      shown.textContent = valueText(value);
    };
    range.addEventListener('input', () => {
      const value = Number(range.value);
      write(value);
      show(value);
      this.changed();
    });
    return {
      row: h(
        'div',
        { class: 'quick-slider' },
        h('div', { class: 'param-head' }, h('label', { for: id }, label), shown),
        range,
        h('div', { class: 'slider-ends', 'aria-hidden': 'true' }, h('span', {}, ends[0]), h('span', {}, ends[1])),
      ),
      sync: () => {
        if (document.activeElement !== range) show(read());
      },
    };
  }

  private motionSection(syncs: (() => void)[]): HTMLElement {
    const { app } = this;
    // A Canvas never follows the music, so it has no reaction to set.
    const reaction = app.settings.goal === 'canvas' ? null : this.slider(
      'Reaktion auf die Musik',
      0,
      REACTIONS.length - 1,
      1,
      () => reactionLevel(app.store.scene),
      (level) => setReaction(app.store.scene, level),
      (level) => REACTIONS[level]?.name ?? '',
      ['ruhig', 'wild'],
    );
    const glow = this.slider(
      'Leuchten',
      0,
      2,
      0.05,
      () => app.store.scene.effects.bloom,
      (value) => {
        app.store.scene.effects.bloom = value;
      },
      (value) => (value === 0 ? 'aus' : `${Math.round(value * 50)} %`),
      ['aus', 'stark'],
    );
    syncs.push(glow.sync);
    if (!reaction) return this.section('Licht', glow.row);
    syncs.push(reaction.sync);
    return this.section('Bewegung und Licht', reaction.row, glow.row);
  }

  private contentSection(syncs: (() => void)[]): HTMLElement {
    const { app } = this;
    const hasSong = app.engine.source === 'file';
    const rows: HTMLElement[] = [];
    const add = (type: ExtraLayer, label: string, hint: string | null, disabled = false) => {
      const id = uid('content');
      const input = h('input', { type: 'checkbox', role: 'switch', class: 'switch', id, disabled });
      input.addEventListener('change', () => void this.toggle(type, input.checked));
      syncs.push(() => {
        input.checked = hasLayer(app.store.scene, type);
      });
      rows.push(h('div', { class: 'switch-row' }, h('label', { for: id }, label, hint ? h('span', { class: 'hint' }, hint) : null), input));
    };
    add('text', 'Songtitel einblenden', 'Der Name der Audiodatei, änderbar unter „Alle Einstellungen“.');
    // Lyrics follow the song position, which a Canvas never uses.
    if (app.settings.goal !== 'canvas') {
      add('lyrics', 'Songtext einblenden', hasSong ? 'Läuft Wort für Wort mit.' : 'Öffne zuerst einen Song (Schritt Start).', !hasSong);
    }
    add('image', 'Bild in der Mitte', 'Cover oder Logo.');
    return this.section('Text und Bild', ...rows);
  }

  private async toggle(type: ExtraLayer, on: boolean): Promise<void> {
    const { app } = this;
    const scene = app.store.scene;
    if (!setLayer(scene, type, on)) {
      app.toaster.error('Es passen keine weiteren Ebenen hinein. Blende unter „Alle Einstellungen“ eine aus.');
      this.sync();
      return;
    }
    this.changed('structure');
    if (!on) return;
    if (type === 'lyrics' && !app.assets.lyrics) app.openLyrics();
    if (type === 'image') {
      const layer = scene.layers.find((entry) => entry.type === 'image' && entry.enabled);
      if (!layer || app.assets.images.has(layer.id)) return;
      if (app.assets.cover) {
        app.assets.images.set(layer.id, app.assets.cover.image);
        app.assets.imageNames.set(layer.id, app.assets.cover.name);
        app.store.changed('view');
      } else {
        await chooseLayerImage(app, layer.id);
      }
    }
  }
}
