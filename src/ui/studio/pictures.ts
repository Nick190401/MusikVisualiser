import { messageOf } from '../../errors';
import { IMAGE_ACCEPT, decodeImage, type AppContext } from '../context';
import { pickFiles } from '../dom';

/** Lets the user pick the background picture; true when one was set. */
export async function chooseBackground(app: AppContext): Promise<boolean> {
  const [file] = await pickFiles(IMAGE_ACCEPT);
  if (!file) return false;
  try {
    const image = await decodeImage(file);
    app.assets.background = image;
    app.assets.backgroundName = file.name;
    app.store.scene.background.mode = 'image';
    app.store.changed('structure');
    return true;
  } catch (error) {
    app.toaster.error(messageOf(error, 'Das Bild konnte nicht geladen werden.'));
    return false;
  }
}

/** Lets the user pick the picture of an image layer; true when one was set. */
export async function chooseLayerImage(app: AppContext, layerId: string): Promise<boolean> {
  const [file] = await pickFiles(IMAGE_ACCEPT);
  if (!file) return false;
  try {
    app.assets.images.set(layerId, await decodeImage(file));
    app.assets.imageNames.set(layerId, file.name);
    app.store.changed('view');
    return true;
  } catch (error) {
    app.toaster.error(messageOf(error, 'Das Bild konnte nicht geladen werden.'));
    return false;
  }
}
