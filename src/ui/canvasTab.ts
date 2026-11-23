import { messageOf } from '../errors';
import { coverColors, NEUTRAL_COLORS, type CoverColors } from '../render/coverColors';
import { CANVAS_TEMPLATES, type CanvasTemplate } from '../scene/canvasTemplates';
import { sanitizeScene, type Scene } from '../scene/scene';
import { IMAGE_ACCEPT, decodeImage, type AppContext } from './context';
import { demoCover } from './demoCover';
import { button, h, icon, pickFiles } from './dom';
import { Thumbnails } from './thumbnails';

const SWATCHES: [keyof CoverColors, string][] = [
  ['primary', 'Hauptfarbe'],
  ['secondary', 'Zweitfarbe'],
  ['dark', 'Grundton'],
  ['light', 'Lichtfarbe'],
];

/**
 * Spotify Canvas workflow: choose the cover, pick a vertical template drawn in the cover's
 * colours, export a short seamless loop.
 */
export class CanvasTab {
  readonly element = h('div', { class: 'tab-content canvas-tab' });
  private demo: { image: ImageBitmap; colors: CoverColors } | null = null;
  private shown = false;
  private readonly thumbnails = new Thumbnails({
    width: 180,
    height: 320,
    fill: (scene, slots) => {
      const image = this.app.assets.cover?.image ?? this.demo?.image ?? null;
      if (!image) return;
      for (const layer of scene.layers) if (layer.type === 'image') slots.images.set(layer.id, image);
      if (scene.background.mode === 'image') slots.background = image;
    },
  });

  constructor(private readonly app: AppContext) {
    this.render();
  }

  /** Previews are only rendered once the tab is visible; the stand-in cover loads then too. */
  onShow(): void {
    if (this.shown) return;
    this.shown = true;
    void demoCover()
      .then((image) => {
        this.demo = { image, colors: coverColors(image) };
      })
      .catch(() => undefined)
      .finally(() => this.render());
  }

  /** Takes an image file as the cover, e.g. one dropped on the window. */
  async useCoverFile(file: File, refocus = false): Promise<void> {
    try {
      const image = await decodeImage(file);
      const previous = this.app.assets.cover?.image ?? null;
      this.app.assets.cover = { image, name: file.name, colors: coverColors(image) };
      this.fillSlots(previous);
      this.thumbnails.invalidateAll();
      this.render();
      // The cover button was rebuilt with a new label; keep keyboard users on it.
      if (refocus) this.element.querySelector<HTMLButtonElement>('.cover-details button')?.focus();
      this.app.toaster.show(`„${file.name}“ ist jetzt das Cover. Tippe eine Vorlage an, um sie in seinen Farben zu laden.`);
    } catch (error) {
      this.app.toaster.error(messageOf(error, 'Das Cover konnte nicht geladen werden.'));
    }
  }

  private get colors(): CoverColors {
    return this.app.assets.cover?.colors ?? this.demo?.colors ?? NEUTRAL_COLORS;
  }

  /**
   * Shows the cover in the scene's image layers and image background: in empty ones and in
   * those showing `replaced` (the previous cover), never over a separately chosen picture
   * unless `force` (a template that is built around the cover).
   */
  private fillSlots(replaced: ImageBitmap | null = null, force = false): void {
    const { assets, store } = this.app;
    const cover = assets.cover;
    if (!cover) return;
    const free = (current: ImageBitmap | null | undefined) => force || !current || current === replaced;
    for (const layer of store.scene.layers) {
      if (layer.type !== 'image' || !free(assets.images.get(layer.id))) continue;
      assets.images.set(layer.id, cover.image);
      assets.imageNames.set(layer.id, cover.name);
    }
    if (store.scene.background.mode === 'image' && free(assets.background)) {
      assets.background = cover.image;
      assets.backgroundName = cover.name;
    }
    store.changed('view');
  }

  private apply(template: CanvasTemplate): void {
    const { settings, store, toaster } = this.app;
    const previousAspect = settings.aspect;
    const { assets } = this.app;
    const background = { image: assets.background, name: assets.backgroundName };
    const previous = store.replace(sanitizeScene(template.scene(this.colors)));
    settings.aspect = '9:16';
    this.app.settingsChanged();
    this.fillSlots(null, true);
    const message = this.app.assets.cover ? `„${template.name}“ geladen.` : `„${template.name}“ geladen. Wähle jetzt dein Cover.`;
    toaster.show(message, {
      action: {
        label: 'Rückgängig',
        run: () => {
          assets.background = background.image;
          assets.backgroundName = background.name;
          store.replace(previous);
          settings.aspect = previousAspect;
          this.app.settingsChanged();
        },
      },
    });
  }

  private async chooseCover(): Promise<void> {
    const [file] = await pickFiles(IMAGE_ACCEPT);
    if (file) await this.useCoverFile(file, true);
  }

  private coverSection(): HTMLElement {
    const cover = this.app.assets.cover;
    const preview = h('canvas', { class: 'cover-preview', width: 128, height: 128, 'aria-hidden': 'true' });
    const ctx = preview.getContext('2d');
    if (cover && ctx) {
      const side = Math.min(cover.image.width, cover.image.height);
      ctx.drawImage(cover.image, (cover.image.width - side) / 2, (cover.image.height - side) / 2, side, side, 0, 0, 128, 128);
    }
    const choose = button([icon('image'), cover ? 'Anderes Cover…' : 'Cover wählen…'], () => void this.chooseCover(), {
      class: cover ? 'btn' : 'btn btn-primary',
    });
    const details = h(
      'div',
      { class: 'cover-details' },
      h('p', { class: 'cover-name' }, cover ? cover.name : 'Noch kein Cover gewählt'),
      choose,
    );
    const parts: HTMLElement[] = [h('div', { class: 'cover-row' }, preview, details)];
    if (cover) {
      const swatches = h('ul', { class: 'cover-swatches', 'aria-label': 'Farben aus dem Cover' });
      for (const [key, label] of SWATCHES) {
        const dot = h('span', { class: 'swatch-dot' });
        dot.style.backgroundColor = cover.colors[key];
        swatches.append(h('li', { title: `${label} ${cover.colors[key]}` }, dot, h('span', {}, label)));
      }
      parts.push(swatches, h('p', { class: 'hint' }, 'Die Vorlagen übernehmen diese Farben automatisch.'));
    } else {
      parts.push(h('p', { class: 'hint' }, 'Am besten das quadratische Release-Cover. Es bleibt bis zum Neuladen der Seite und wird nirgends hochgeladen.'));
    }
    return h('section', { class: 'canvas-section' }, h('h2', { class: 'section-title' }, '1. Cover'), ...parts);
  }

  private templateSection(): HTMLElement {
    const gallery = h('ul', { class: 'canvas-gallery' });
    const coverKey = this.app.assets.cover?.name ?? 'demo';
    for (const template of CANVAS_TEMPLATES) {
      const thumb = h('canvas', { class: 'canvas-thumb', 'aria-hidden': 'true', width: 180, height: 320 });
      if (this.shown) {
        this.thumbnails.request(`${coverKey}:${template.name}`, (): Scene => sanitizeScene(template.scene(this.colors)), thumb);
      }
      gallery.append(
        h(
          'li',
          {},
          button([thumb, h('span', { class: 'canvas-label' }, template.name)], () => this.apply(template), {
            class: 'canvas-card',
            title: template.description,
            'aria-label': `Vorlage ${template.name} laden: ${template.description}`,
          }),
        ),
      );
    }
    return h(
      'section',
      { class: 'canvas-section' },
      h('h2', { class: 'section-title' }, '2. Vorlage'),
      gallery,
      h('p', { class: 'hint' }, 'Danach lässt sich alles in Ebenen und Szene anpassen. Die gestrichelten Linien in der Vorschau zeigen, wo sehr lange Handys den Rand ungefähr abschneiden.'),
    );
  }

  private exportSection(): HTMLElement {
    return h(
      'section',
      { class: 'canvas-section' },
      h('h2', { class: 'section-title' }, '3. Exportieren'),
      button([icon('film'), 'Canvas exportieren'], () => this.app.openExport('canvas'), { class: 'btn btn-primary btn-block' }),
      h(
        'p',
        { class: 'hint' },
        'Hochformat 9:16, 3–8 Sekunden, MP4 ohne Ton, auf Wunsch als nahtlose Schleife. Ist ein Song geöffnet, reagiert der Canvas auf die gewählte Stelle, sonst auf einen gleichmäßigen Takt.',
      ),
    );
  }

  private render(): void {
    this.element.replaceChildren(
      h('p', { class: 'canvas-intro' }, 'Ein Spotify-Canvas ist die kurze Schleife im Hochformat, die Spotify beim Abspielen statt deines Covers zeigt.'),
      this.coverSection(),
      this.templateSection(),
      this.exportSection(),
    );
  }
}
