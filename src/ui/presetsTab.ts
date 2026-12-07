import { messageOf } from '../errors';
import { BUILT_IN_PRESETS } from '../scene/presets';
import { cloneScene, sanitizeScene, type Scene } from '../scene/scene';
import {
  MAX_PRESETS,
  MAX_PRESET_NAME,
  loadUserPresets,
  presetFileContent,
  readPresetFile,
  sanitizePresetName,
  storeUserPresets,
  type UserPreset,
} from '../scene/storage';
import type { AppContext } from './context';
import { demoCover } from './demoCover';
import { button, download, h, icon, iconButton, pickFiles, safeFileName, uid } from './dom';
import { Thumbnails } from './thumbnails';

interface PresetEntry {
  readonly name: string;
  readonly scene: () => Scene;
}

export class PresetsTab {
  readonly element = h('div', { class: 'tab-content' });
  private user: UserPreset[] = loadUserPresets();
  private current = -1;
  private demo: ImageBitmap | null = null;
  private readonly thumbnails = new Thumbnails({
    width: 320,
    height: 180,
    // Presets carry no pictures; looks built on one show a stand-in picture in their preview.
    fill: (scene, slots) => {
      if (scene.background.mode === 'image') slots.background = this.demo;
    },
  });
  private shown = false;
  private pending: (() => void)[] = [];

  constructor(private readonly app: AppContext) {
    this.render();
  }

  /** Previews are only rendered once the tab is actually visible; the stand-in picture loads then too. */
  onShow(): void {
    if (this.shown) return;
    this.shown = true;
    void demoCover()
      .then((image) => {
        this.demo = image;
      })
      .catch(() => undefined)
      .finally(() => {
        for (const request of this.pending) request();
        this.pending = [];
      });
  }

  /** Built-in presets first, then the user's own; used by the N / Shift+N shortcuts. */
  private get entries(): PresetEntry[] {
    return [
      ...BUILT_IN_PRESETS.map((p) => ({ name: p.name, scene: () => sanitizeScene(p.scene) })),
      ...this.user.map((p) => ({ name: p.name, scene: () => cloneScene(p.scene) })),
    ];
  }

  step(direction: 1 | -1): void {
    const entries = this.entries;
    this.current = (this.current + direction + entries.length) % entries.length;
    const entry = entries[this.current];
    this.load(entry.scene(), entry.name);
  }

  load(scene: Scene, name: string): void {
    const previous = this.app.store.replace(scene);
    // A look built on a picture shows nothing of it until one is chosen.
    const needsPicture = scene.background.mode === 'image' && !this.app.assets.background;
    this.app.toaster.show(needsPicture ? `„${name}“ geladen. Wähle im Tab „Szene“ ein Bild für den Hintergrund.` : `„${name}“ geladen.`, {
      action: { label: 'Rückgängig', run: () => this.app.store.replace(previous) },
    });
  }

  private thumb(key: string, scene: () => Scene, className: string): HTMLCanvasElement {
    const canvas = h('canvas', { class: className, 'aria-hidden': 'true', width: 320, height: 180 });
    const request = () => this.thumbnails.request(key, scene, canvas);
    if (this.shown) request();
    else this.pending.push(request);
    return canvas;
  }

  private persist(): boolean {
    if (storeUserPresets(this.user)) return true;
    this.app.toaster.error('Presets konnten im Browser nicht gespeichert werden (Speicher voll oder gesperrt).');
    return false;
  }

  private render(): void {
    this.pending = [];
    const gallery = h('ul', { class: 'preset-gallery' });
    BUILT_IN_PRESETS.forEach((preset, index) => {
      gallery.append(
        h(
          'li',
          {},
          button(
            [this.thumb(`builtin:${preset.name}`, () => sanitizeScene(preset.scene), 'preset-thumb'), h('span', { class: 'preset-label' }, preset.name)],
            () => {
              this.current = index;
              this.load(sanitizeScene(preset.scene), preset.name);
            },
            { class: 'preset-card', 'aria-label': `Vorlage ${preset.name} laden` },
          ),
        ),
      );
    });

    const nameId = uid('preset-name');
    const nameInput = h('input', {
      type: 'text',
      id: nameId,
      maxlength: MAX_PRESET_NAME,
      autocomplete: 'off',
      required: true,
      placeholder: 'z. B. Mein Kanal-Look',
    });
    const form = h(
      'form',
      { class: 'save-form' },
      h('label', { for: nameId }, 'Aktuelle Szene speichern als'),
      h('div', { class: 'inline-field' }, nameInput, h('button', { type: 'submit', class: 'btn btn-primary' }, 'Speichern')),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.save(nameInput.value);
    });

    const own = h('ul', { class: 'user-presets' });
    if (this.user.length === 0) {
      own.append(h('li', { class: 'empty' }, 'Noch keine eigenen Presets. Speichere deine Szene, um sie später wiederzufinden.'));
    }
    this.user.forEach((preset, index) => {
      own.append(
        h(
          'li',
          { class: 'user-preset' },
          button(
            [this.thumb(`user:${preset.name}`, () => cloneScene(preset.scene), 'user-thumb'), h('span', { class: 'preset-name-text' }, preset.name)],
            () => {
              this.current = BUILT_IN_PRESETS.length + index;
              this.load(cloneScene(preset.scene), preset.name);
            },
            { class: 'preset-name', title: `„${preset.name}“ laden` },
          ),
          iconButton('download', `„${preset.name}“ als Datei exportieren`, () => this.exportFile(preset.name, preset.scene)),
          iconButton('trash', `„${preset.name}“ löschen`, () => this.remove(index)),
        ),
      );
    });

    this.element.replaceChildren(
      h('h2', { class: 'section-title' }, 'Vorlagen'),
      gallery,
      h('h2', { class: 'section-title' }, 'Eigene Presets'),
      form,
      own,
      h('h2', { class: 'section-title' }, 'Austausch'),
      h(
        'div',
        { class: 'button-row' },
        button([icon('download'), 'Szene exportieren'], () => this.exportFile('Meine Szene', this.app.store.scene), { class: 'btn' }),
        button([icon('upload'), 'Preset importieren…'], () => void this.importFile(), { class: 'btn' }),
      ),
      h('p', { class: 'hint' }, 'Presets sind kleine JSON-Dateien. Bilder sind darin nicht enthalten.'),
    );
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
        this.app.toaster.error(`Höchstens ${MAX_PRESETS} eigene Presets. Lösche zuerst ein altes.`);
        return;
      }
      this.user.push(preset);
    }
    this.thumbnails.invalidate(`user:${name}`);
    if (this.persist()) this.app.toaster.show(existing >= 0 ? `„${name}“ aktualisiert.` : `„${name}“ gespeichert.`);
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
        this.app.toaster.error(`Höchstens ${MAX_PRESETS} eigene Presets. Lösche zuerst ein altes.`);
        return;
      }
      let name = imported.name;
      for (let n = 2; this.user.some((p) => p.name === name); n++) {
        name = `${imported.name.slice(0, MAX_PRESET_NAME - 5)} (${n})`;
      }
      const preset = { ...imported, name };
      this.user.push(preset);
      this.thumbnails.invalidate(`user:${preset.name}`);
      this.persist();
      this.render();
      this.load(cloneScene(preset.scene), preset.name);
      if (droppedLayers > 0) this.app.toaster.show(`${droppedLayers} unbekannte oder überzählige Ebene(n) wurden ausgelassen.`);
    } catch (error) {
      this.app.toaster.error(messageOf(error, 'Das Preset konnte nicht importiert werden.'));
    }
  }
}
