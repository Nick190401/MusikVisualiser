import { AUTOMATIC, selectObjects, setChoice } from '../objects/choices';
import type { PictureObject, PictureObjects } from '../objects/detect';
import { objectNames } from '../objects/labels';
import { OBJECT_REACTIONS, type ObjectReaction } from '../objects/light';
import { isHexColor } from '../params/schema';
import type { AppContext } from './context';
import { button, h, uid } from './dom';

const REACTIONS: Readonly<Record<ObjectReaction, string>> = {
  inherit: 'Wie oben eingestellt',
  beat: 'Jeder Beat',
  bass: 'Bass',
  mid: 'Mitten',
  treble: 'Höhen',
};
// Thumbnails are drawn at twice their CSS size, sharp on high-density screens.
const THUMB = 72;

interface Row {
  readonly index: number;
  readonly lit: HTMLInputElement;
}

/**
 * The objects found in the background picture, one row each: whether it lights up, and if
 * wanted its own reaction and colour. Pointing at or focusing a row marks the object in the
 * preview. One instance lives as long as the editor; its element is placed again on every render.
 */
export class ObjectList {
  readonly element = h('div', { class: 'param object-list' });
  private shown: PictureObjects | null = null;
  private rows: Row[] = [];

  constructor(private readonly app: AppContext) {
    app.objectFinder.addEventListener('change', () => this.refresh());
    // Kinds and count decide for objects without an own choice; only the boxes follow.
    app.store.addEventListener('change', () => this.sync());
    // A shortcut can switch the step while a row has focus; once the list is out of sight, so is the mark.
    new IntersectionObserver((entries) => {
      if (entries.every((entry) => !entry.isIntersecting)) app.highlightObject(null);
    }).observe(this.element);
  }

  /** Builds the rows when the picture or its result changed, otherwise only updates them. */
  refresh(): void {
    const image = this.app.assets.background;
    const found = image ? (this.app.assets.objects.get(image) ?? null) : null;
    if (found === this.shown) {
      this.sync();
      return;
    }
    this.shown = found;
    this.app.highlightObject(null);
    this.build();
  }

  private build(): void {
    const found = this.shown;
    this.rows = [];
    if (!found || found.objects.length === 0) {
      this.element.replaceChildren();
      return;
    }
    const names = objectNames(found.objects);
    const setAll = (lit: boolean) => {
      found.objects.forEach((_, index) => setChoice(found.choices, index, { lit }));
      this.sync();
    };
    const head = h(
      'div',
      { class: 'object-list-head' },
      h('span', { class: 'param-label' }, 'Welche Objekte leuchten'),
      h(
        'div',
        { class: 'object-list-actions' },
        button('Alle', () => setAll(true), { class: 'btn btn-small' }),
        button('Keine', () => setAll(false), { class: 'btn btn-small' }),
        button(
          'Automatisch',
          () => {
            found.choices.clear();
            this.build();
          },
          { class: 'btn btn-small', title: 'Eigene Auswahl, Reaktionen und Farben verwerfen' },
        ),
      ),
    );
    const list = h('ul', { class: 'object-rows', 'aria-label': 'Gefundene Objekte' });
    found.objects.forEach((object, index) => list.append(this.row(found, object, index, names[index])));
    this.element.replaceChildren(
      head,
      list,
      h('p', { class: 'hint' }, 'Zeig auf ein Objekt, um es in der Vorschau zu sehen. Die Auswahl gilt für dieses Bild, bis die Seite neu geladen wird.'),
    );
    this.sync();
  }

  private row(found: PictureObjects, object: PictureObject, index: number, name: string): HTMLLIElement {
    const choice = found.choices.get(index) ?? AUTOMATIC;
    const litId = uid('object-lit');
    const lit = h('input', { type: 'checkbox', id: litId });
    lit.addEventListener('change', () => {
      setChoice(found.choices, index, { lit: lit.checked });
      this.sync();
    });
    this.rows.push({ index, lit });

    const reactionId = uid('object-reaction');
    const reaction = h(
      'select',
      { id: reactionId },
      ...OBJECT_REACTIONS.map((value) => h('option', { value, selected: value === choice.reaction }, REACTIONS[value])),
    );
    reaction.addEventListener('change', () => setChoice(found.choices, index, { reaction: reaction.value as ObjectReaction }));

    const ownId = uid('object-own-color');
    const own = h('input', { type: 'checkbox', id: ownId, checked: choice.color !== null });
    const color = h('input', { type: 'color', class: 'swatch', value: choice.color ?? object.tone, 'aria-label': `${name}: Lichtfarbe` });
    const applyColor = () => setChoice(found.choices, index, { color: own.checked && isHexColor(color.value) ? color.value.toLowerCase() : null });
    own.addEventListener('change', applyColor);
    color.addEventListener('input', () => {
      own.checked = true;
      applyColor();
    });

    const more = h(
      'details',
      { class: 'object-more' },
      h('summary', {}, 'Reaktion und Farbe'),
      h('div', { class: 'object-more-body' }, h('label', { for: reactionId }, 'Reagiert auf'), reaction, h('label', { class: 'object-own', for: ownId }, own, 'Eigene Farbe'), color),
    );
    const item = h('li', { class: 'object-row' }, this.thumbnail(object), h('label', { class: 'object-name', for: litId }, lit, name), more);
    // Pointer and keyboard both mark the object while they are on its row.
    item.addEventListener('pointerenter', () => this.app.highlightObject(index));
    item.addEventListener('pointerleave', () => this.app.highlightObject(null));
    item.addEventListener('focusin', () => this.app.highlightObject(index));
    item.addEventListener('focusout', (event) => {
      if (!item.contains(event.relatedTarget as Node | null)) this.app.highlightObject(null);
    });
    return item;
  }

  private thumbnail(object: PictureObject): HTMLCanvasElement {
    const thumb = h('canvas', { class: 'object-thumb', width: THUMB, height: THUMB, 'aria-hidden': 'true' });
    const ctx = thumb.getContext('2d');
    if (ctx) {
      const { cutout } = object;
      const scale = Math.min(THUMB / cutout.width, THUMB / cutout.height);
      const w = cutout.width * scale;
      const height = cutout.height * scale;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(cutout, (THUMB - w) / 2, (THUMB - height) / 2, w, height);
    }
    return thumb;
  }

  /** Each box shows whether its object lights up now: by own choice or by the automatic one. */
  private sync(): void {
    const found = this.shown;
    if (!found) return;
    const lit = new Set(selectObjects(found.objects, this.app.store.scene.background, found.choices).map((entry) => entry.index));
    for (const row of this.rows) row.lit.checked = lit.has(row.index);
  }
}
