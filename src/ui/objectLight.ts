import type { PictureObjects } from '../objects/detect';
import type { AppContext } from './context';
import { button, h } from './dom';

/** "Person ×2, Auto, Himmel": what was found, largest first, repeats counted. */
export function foundSummary(found: PictureObjects): string {
  const counts = new Map<string, number>();
  for (const object of found.objects) counts.set(object.name, (counts.get(object.name) ?? 0) + 1);
  return [...counts].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name)).join(', ');
}

/**
 * Status of the object detection for the background picture, in the Szene tab: starts it when
 * the light is switched on, shows progress, what was found, or what went wrong. One instance
 * lives as long as the tab; its element is placed again on every render.
 */
export class ObjectLightStatus {
  readonly element = h('div', { class: 'param file-param object-status' });

  constructor(private readonly app: AppContext) {
    app.objectFinder.addEventListener('change', () => this.refresh());
    app.store.addEventListener('change', () => this.refresh());
  }

  refresh(): void {
    const { assets, objectFinder: finder, store } = this.app;
    const image = assets.background;
    const status = h('p', { class: 'hint', role: 'status', 'aria-live': 'polite' });
    const parts: (HTMLElement | null)[] = [status];
    // The row is hidden unless the background is a picture, but it still runs: nothing may start then.
    const lightOn = store.scene.background.mode === 'image' && store.scene.background.objectMode !== 'off';
    if (!image || !lightOn) finder.pause();
    if (!image) {
      status.textContent = 'Wähle oben ein Bild, dann findet die KI darin die Objekte.';
    } else if (!lightOn) {
      status.textContent = 'Wähle oben, wie die Objekte leuchten. Dann sucht eine KI sie auf diesem Gerät im Bild; beim ersten Mal wird dafür ein Modell (rund 87 MB) von dieser Seite geladen.';
    } else {
      if (!finder.state(image)) finder.start(image);
      const state = finder.state(image);
      if (state?.status === 'running') {
        const progress = state.progress;
        const bar = h('progress', { max: 1, 'aria-label': 'Fortschritt der Objekterkennung' });
        if (progress?.stage === 'model') bar.value = progress.fraction;
        status.textContent =
          progress?.stage === 'model'
            ? `Modell wird geladen (einmalig rund 87 MB) … ${Math.round(progress.fraction * 100)} %`
            : 'Die KI sucht Objekte im Bild …';
        parts.unshift(bar);
        parts.push(button('Abbrechen', () => finder.cancel(), { class: 'btn btn-small' }));
      } else if (state?.status === 'done') {
        const { objects } = state.found;
        status.textContent =
          objects.length === 0
            ? 'Im Bild wurde nichts erkannt. Es wird ohne Objekt-Licht gezeigt.'
            : `Gefunden: ${foundSummary(state.found)}.`;
      } else if (state?.status === 'failed') {
        status.classList.add('field-error');
        status.textContent = state.missingModel
          ? 'Das Erkennungsmodell liegt nicht auf diesem Server. Einmalig „npm run fetch-model“ ausführen und die Seite neu bauen.'
          : state.message;
        if (!state.missingModel) parts.push(button('Erneut versuchen', () => finder.start(image), { class: 'btn btn-small' }));
      } else if (state?.status === 'cancelled') {
        status.textContent = 'Die Objekterkennung wurde abgebrochen.';
        parts.push(button('Objekte erkennen', () => finder.start(image), { class: 'btn btn-small' }));
      }
      if (this.app.reducedMotion()) {
        parts.push(h('p', { class: 'note' }, 'In der Vorschau leuchtet nichts, weil dein System „Bewegung reduzieren“ verwendet. Im exportierten Video ist das Licht enthalten.'));
      }
    }
    // Keeps the focused button focused when only the progress changed.
    const focused = this.element.contains(document.activeElement) ? (document.activeElement as HTMLElement).textContent : null;
    this.element.replaceChildren(...parts.filter((part): part is HTMLElement => part !== null));
    if (focused) [...this.element.querySelectorAll('button')].find((candidate) => candidate.textContent === focused)?.focus();
  }
}
