import { messageOf } from '../../errors';
import { CANVAS_TEMPLATES } from '../../scene/canvasTemplates';
import { BUILT_IN_PRESETS } from '../../scene/presets';
import { cloneScene, sanitizeScene, type Scene } from '../../scene/scene';
import {
  MAX_PRESETS,
  MAX_PRESET_NAME,
  loadUserPresets,
  presetFileContent,
  readPresetFile,
  sanitizePresetName,
  storeUserPresets,
  type UserPreset,
} from '../../scene/storage';
import type { AppContext } from '../context';
import { button, download, h, icon, iconButton, keepFocus, pickFiles, safeFileName, uid } from '../dom';
import { Thumbnails, type ThumbnailImages } from '../thumbnails';
import { chooseBackground } from './pictures';
import { carryContent } from './quick';

interface LookEntry {
  readonly key: string;
  readonly name: string;
  readonly scene: () => Scene;
  /** A look built around the cover: it fills every image slot with it. */
  readonly template?: boolean;
  readonly description?: string;
}

/** Step ②: a gallery of finished looks; one click puts a look on the preview. */
export class LookStep {
  readonly element = h('div', { class: 'step-content look-step' });
  /** Key of the look applied last, if any. */
  current: string | null = null;
  private user: UserPreset[] = loadUserPresets();
  private shown = false;
  private readonly wide: Thumbnails;
  private readonly tall: Thumbnails;

  constructor(private readonly app: AppContext) {
    const fill = (scene: Scene, slots: ThumbnailImages) => {
      const image = this.app.cover.previewImage;
      if (!image) return;
      for (const layer of scene.layers) if (layer.type === 'image') slots.images.set(layer.id, image);
      if (scene.background.mode === 'image') slots.background = image;
    };
    this.wide = new Thumbnails({ width: 320, height: 180, fill });
    this.tall = new Thumbnails({ width: 180, height: 320, fill });
    // A new cover changes how the Canvas looks (and pictured looks) appear.
    app.cover.addEventListener('change', () => {
      this.wide.invalidateAll();
      this.tall.invalidateAll();
      if (this.element.isConnected) this.render();
    });
  }

  private get tallFormat(): boolean {
    const goal = this.app.settings.goal;
    return goal === 'clip' || goal === 'canvas';
  }

  /**
   * Every look offered for the current goal, in gallery order. A Canvas gets only the
   * templates built around the cover (and the user's own looks): the other looks are made
   * to react to music, which a Canvas does not.
   */
  get entries(): LookEntry[] {
    const colors = this.app.cover.colors;
    const canvas = this.app.settings.goal === 'canvas';
    const templates: LookEntry[] = canvas
      ? CANVAS_TEMPLATES.map((template) => ({
          key: `template:${template.name}`,
          name: template.name,
          description: template.description,
          template: true,
          scene: () => sanitizeScene(template.scene(colors)),
        }))
      : [];
    const presets: LookEntry[] = canvas
      ? []
      : BUILT_IN_PRESETS.map((preset) => ({ key: `builtin:${preset.name}`, name: preset.name, scene: () => sanitizeScene(preset.scene) }));
    return [
      ...templates,
      ...presets,
      ...this.user.map((preset) => ({ key: `user:${preset.name}`, name: preset.name, scene: () => cloneScene(preset.scene) })),
    ];
  }

  /** Previews are only rendered once the step is shown; the stand-in cover loads then too. */
  onShow(): void {
    if (!this.shown) {
      this.shown = true;
      void this.app.cover.loadDemo();
    }
    this.render();
  }

  render(): void {
    const entries = this.entries;
    const templates = entries.filter((entry) => entry.template);
    const presets = entries.filter((entry) => entry.key.startsWith('builtin:'));
    const surprise = button([icon('shuffle'), 'Überrasch mich'], () => this.surprise(), { class: 'btn btn-small' });
    const parts: (HTMLElement | null)[] = [
      h('div', { class: 'look-intro' }, h('p', { class: 'hint' }, 'Ein Klick legt den Look auf die Vorschau. ↶ oben macht ihn rückgängig.'), surprise),
      templates.length > 0 ? this.section('Mit deinem Cover', templates) : null,
      presets.length > 0 ? this.section('Looks', presets) : null,
      this.ownSection(),
    ];
    keepFocus(this.element, () => this.element.replaceChildren(...parts.filter((part): part is HTMLElement => part !== null)));
  }

  private section(title: string, entries: readonly LookEntry[]): HTMLElement {
    const gallery = h('ul', { class: `look-gallery${this.tallFormat ? ' tall' : ''}` });
    for (const entry of entries) gallery.append(h('li', {}, this.card(entry)));
    return h('section', { class: 'look-section' }, h('h3', { class: 'section-title' }, title), gallery);
  }

  private card(entry: LookEntry): HTMLElement {
    const thumbnails = this.tallFormat ? this.tall : this.wide;
    const thumb = h('canvas', { class: 'look-thumb', 'aria-hidden': 'true' });
    const coverKey = this.app.assets.cover?.name ?? 'demo';
    if (this.shown) thumbnails.request(`${entry.key}:${coverKey}`, entry.scene, thumb);
    return button([thumb, h('span', { class: 'look-name' }, entry.name)], () => this.apply(entry), {
      class: 'look-card',
      'aria-pressed': String(entry.key === this.current),
      title: entry.description ?? `Look „${entry.name}“ übernehmen`,
    });
  }

  /** Puts a look on the preview, keeping the title, lyrics and pictures that were shown. */
  apply(entry: LookEntry): void {
    const { store, assets, cover, toaster } = this.app;
    const next = entry.scene();
    for (const { from, to } of carryContent(store.scene, next)) {
      const image = assets.images.get(from.id);
      if (image) {
        assets.images.set(to.id, image);
        assets.imageNames.set(to.id, assets.imageNames.get(from.id) ?? '');
      }
    }
    // Set first: the step bar reads it when the new scene is announced.
    this.current = entry.key;
    store.replace(next);
    cover.fillSlots(null, entry.template === true);
    this.render();
    const emptyLayer = next.layers.some((layer) => layer.enabled && layer.type === 'image' && !assets.images.has(layer.id));
    const emptyBackground = next.background.mode === 'image' && !assets.background;
    if ((entry.template || this.app.settings.goal === 'canvas') && !assets.cover && (emptyLayer || emptyBackground)) {
      // Looks for the Canvas are built around the cover; it fills every free picture slot.
      toaster.show(`„${entry.name}“ zeigt dein Cover. Wähle es, dann erscheint es in der Vorschau.`, {
        action: { label: 'Cover wählen…', run: () => void cover.choose() },
      });
    } else if (emptyBackground) {
      toaster.show(`„${entry.name}“ braucht ein Bild im Hintergrund.`, {
        action: { label: 'Bild wählen…', run: () => void chooseBackground(this.app) },
      });
    }
  }

  /** N / Umschalt+N: the next or previous look of the goal. */
  step(direction: 1 | -1): void {
    const entries = this.entries;
    const index = entries.findIndex((entry) => entry.key === this.current);
    const next = entries[(index + direction + entries.length) % entries.length];
    if (next) this.apply(next);
  }

  private surprise(): void {
    const entries = this.entries.filter((entry) => entry.key !== this.current && !entry.key.startsWith('user:'));
    const pick = entries[Math.floor(Math.random() * entries.length)];
    if (pick) this.apply(pick);
  }

  private ownSection(): HTMLElement {
    const nameId = uid('look-name');
    const nameInput = h('input', { type: 'text', id: nameId, maxlength: MAX_PRESET_NAME, autocomplete: 'off', required: true, placeholder: 'z. B. Mein Kanal-Look' });
    const form = h(
      'form',
      { class: 'save-form' },
      h('label', { for: nameId }, 'Aktuellen Look speichern als'),
      h('div', { class: 'inline-field' }, nameInput, h('button', { type: 'submit', class: 'btn' }, 'Speichern')),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.save(nameInput.value);
    });
    const list = h('ul', { class: 'user-presets' });
    if (this.user.length === 0) list.append(h('li', { class: 'empty' }, 'Noch keine eigenen Looks. Speichere deinen, um ihn später wiederzufinden.'));
    this.user.forEach((preset, index) => {
      const key = `user:${preset.name}`;
      list.append(
        h(
          'li',
          { class: 'user-preset' },
          button(preset.name, () => this.apply({ key, name: preset.name, scene: () => cloneScene(preset.scene) }), {
            class: 'preset-name',
            'aria-pressed': String(key === this.current),
            title: `„${preset.name}“ übernehmen`,
          }),
          iconButton('download', `„${preset.name}“ als Datei sichern`, () => this.exportFile(preset.name, preset.scene)),
          iconButton('trash', `„${preset.name}“ löschen`, () => this.remove(index)),
        ),
      );
    });
    return h(
      'section',
      { class: 'look-section own-looks' },
      h('h3', { class: 'section-title' }, 'Meine Looks'),
      list,
      form,
      h(
        'div',
        { class: 'button-row' },
        button([icon('upload'), 'Look-Datei laden…'], () => void this.importFile(), { class: 'btn btn-small' }),
        button([icon('download'), 'Aktuellen Look als Datei'], () => this.exportFile('Mein Look', this.app.store.scene), { class: 'btn btn-small' }),
      ),
      h('p', { class: 'hint' }, 'Looks sind kleine Dateien zum Teilen. Bilder sind darin nicht enthalten.'),
    );
  }

  private persist(): boolean {
    if (storeUserPresets(this.user)) return true;
    this.app.toaster.error('Looks konnten im Browser nicht gespeichert werden (Speicher voll oder gesperrt).');
    return false;
  }

  private save(rawName: string): void {
    const name = sanitizePresetName(rawName);
    if (!name) {
      this.app.toaster.error('Bitte einen Namen eingeben.');
      return;
    }
    const preset = { name, scene: cloneScene(this.app.store.scene) };
    const existing = this.user.findIndex((p) => p.name === name);
    if (existing >= 0) {
      this.user[existing] = preset;
    } else {
      if (this.user.length >= MAX_PRESETS) {
        this.app.toaster.error(`Höchstens ${MAX_PRESETS} eigene Looks. Lösche zuerst einen alten.`);
        return;
      }
      this.user.push(preset);
    }
    this.wide.invalidateAll();
    this.tall.invalidateAll();
    if (this.persist()) this.app.toaster.show(existing >= 0 ? `„${name}“ aktualisiert.` : `„${name}“ gespeichert.`);
    this.current = `user:${name}`;
    this.render();
  }

  private remove(index: number): void {
    const [removed] = this.user.splice(index, 1);
    this.persist();
    this.render();
    this.app.toaster.show(`„${removed.name}“ gelöscht.`, {
      action: {
        label: 'Rückgängig',
        run: () => {
          this.user.splice(Math.min(index, this.user.length), 0, removed);
          this.persist();
          this.render();
        },
      },
    });
  }

  private exportFile(name: string, scene: Scene): void {
    download(new Blob([presetFileContent(name, scene)], { type: 'application/json' }), `${safeFileName(name)}.json`);
  }

  private async importFile(): Promise<void> {
    const [file] = await pickFiles('.json,application/json');
    if (!file) return;
    try {
      const { preset: imported, droppedLayers } = await readPresetFile(file);
      if (this.user.length >= MAX_PRESETS) {
        this.app.toaster.error(`Höchstens ${MAX_PRESETS} eigene Looks. Lösche zuerst einen alten.`);
        return;
      }
      let name = imported.name;
      for (let n = 2; this.user.some((p) => p.name === name); n++) name = `${imported.name.slice(0, MAX_PRESET_NAME - 5)} (${n})`;
      const preset = { ...imported, name };
      this.user.push(preset);
      this.persist();
      this.apply({ key: `user:${name}`, name, scene: () => cloneScene(preset.scene) });
      if (droppedLayers > 0) this.app.toaster.show(`${droppedLayers} unbekannte oder überzählige Ebene(n) wurden ausgelassen.`);
    } catch (error) {
      this.app.toaster.error(messageOf(error, 'Der Look konnte nicht geladen werden.'));
    }
  }

  /** Whether a look was chosen in this session. */
  get done(): boolean {
    return this.current !== null;
  }
}
