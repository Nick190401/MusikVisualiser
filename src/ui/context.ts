import type { AudioEngine } from '../audio/engine';
import { UserFacingError } from '../errors';
import type { Settings } from '../export/settings';
import type { LyricsLibrary } from '../lyrics/store';
import type { ObjectFinder } from '../objects/finder';
import type { CoverService } from './studio/cover';
import type { StepId } from './studio/goals';
import type { CoverColors } from '../render/coverColors';
import type { RenderAssets } from '../render/renderer';
import type { SceneStore } from '../scene/store';
import type { Toaster } from './toast';

export interface Assets extends RenderAssets {
  readonly images: Map<string, ImageBitmap>;
  readonly imageNames: Map<string, string>;
  backgroundName: string | null;
  /** The release cover for Canvas templates; like all images, kept only until reload. */
  cover: { readonly image: ImageBitmap; readonly name: string; readonly colors: CoverColors } | null;
}

/** Shared services handed to the UI modules. */
export interface AppContext {
  readonly store: SceneStore;
  readonly engine: AudioEngine;
  readonly toaster: Toaster;
  readonly assets: Assets;
  readonly settings: Settings;
  readonly reducedMotion: () => boolean;
  /** Persists settings and applies layout-relevant ones (format, panel). */
  settingsChanged(): void;
  openAudioFiles(): void;
  useMicrophone(): void;
  useDisplayAudio(): void;
  /** Shows a step of the studio. */
  goTo(step: StepId): void;
  /** The release cover for Canvas looks. */
  readonly cover: CoverService;
  /** Stored lyrics of all tracks. */
  readonly lyrics: LyricsLibrary;
  /** Opens the lyrics editor for the current track. */
  openLyrics(): void;
  /** Call after the current track's lyrics changed, so the preview follows. */
  lyricsChanged(): void;
  /** Finds the objects in background pictures for the object light. */
  readonly objectFinder: ObjectFinder;
  /** Marks an object of the background picture in the preview (never in exports); null clears. */
  highlightObject(index: number | null): void;
}

const IMAGE_TYPES = /^image\/(png|jpeg|webp|gif|avif|bmp)$/;
const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
const MAX_IMAGE_SIDE = 4096;
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp';

/** Decodes a user image, downscaled so huge photos cannot exhaust memory per frame. */
export async function decodeImage(file: File): Promise<ImageBitmap> {
  if (!IMAGE_TYPES.test(file.type)) {
    throw new UserFacingError('Bitte ein Bild im Format PNG, JPEG, WebP, GIF oder AVIF wählen.');
  }
  if (file.size > MAX_IMAGE_BYTES) throw new UserFacingError('Das Bild ist zu groß (höchstens 40 MB).');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new UserFacingError('Das Bild konnte nicht gelesen werden.');
  }
  const scale = MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height);
  if (scale >= 1) return bitmap;
  const resized = await createImageBitmap(bitmap, {
    resizeWidth: Math.round(bitmap.width * scale),
    resizeHeight: Math.round(bitmap.height * scale),
    resizeQuality: 'high',
  });
  bitmap.close();
  return resized;
}
