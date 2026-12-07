import { messageOf } from '../../errors';
import { coverColors, NEUTRAL_COLORS, type CoverColors } from '../../render/coverColors';
import { IMAGE_ACCEPT, decodeImage, type AppContext } from '../context';
import { demoCover } from '../demoCover';
import { pickFiles } from '../dom';

/**
 * The release cover: chosen once, its colours read for the Canvas templates, and shown in
 * every image slot that is free. A generated stand-in only ever appears in previews.
 */
export class CoverService extends EventTarget {
  private demo: { image: ImageBitmap; colors: CoverColors } | null = null;

  constructor(private readonly app: AppContext) {
    super();
  }

  /** Colours of the cover, else of the stand-in, else neutral. */
  get colors(): CoverColors {
    return this.app.assets.cover?.colors ?? this.demo?.colors ?? NEUTRAL_COLORS;
  }

  /** The picture previews show: the cover or the stand-in. */
  get previewImage(): ImageBitmap | null {
    return this.app.assets.cover?.image ?? this.demo?.image ?? null;
  }

  /** Loads the stand-in for previews (once). */
  async loadDemo(): Promise<void> {
    if (this.demo) return;
    try {
      const image = await demoCover();
      this.demo = { image, colors: coverColors(image) };
      this.dispatchEvent(new Event('change'));
    } catch {
      // Previews then simply show no picture.
    }
  }

  async choose(): Promise<boolean> {
    const [file] = await pickFiles(IMAGE_ACCEPT);
    return file ? this.useFile(file) : false;
  }

  async useFile(file: File): Promise<boolean> {
    try {
      const image = await decodeImage(file);
      const previous = this.app.assets.cover?.image ?? null;
      this.app.assets.cover = { image, name: file.name, colors: coverColors(image) };
      this.fillSlots(previous);
      this.dispatchEvent(new Event('change'));
      return true;
    } catch (error) {
      this.app.toaster.error(messageOf(error, 'Das Cover konnte nicht geladen werden.'));
      return false;
    }
  }

  /**
   * Shows the cover in the scene's image layers and image background: in empty ones and in
   * those showing `replaced` (the previous cover), never over a separately chosen picture
   * unless `force` (a template built around the cover).
   */
  fillSlots(replaced: ImageBitmap | null = null, force = false): void {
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
}
