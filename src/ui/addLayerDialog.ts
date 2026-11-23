import { LAYER_TYPES } from '../layers/registry';
import { LAYER_CATALOG, LAYER_CATEGORIES } from './catalog';
import { button, h, icon, iconButton, uid } from './dom';

/** Modal picker: every layer type with an icon and a one-line description, by category. */
export class AddLayerDialog {
  private readonly dialog: HTMLDialogElement;
  private onPick: ((type: string) => void) | null = null;

  constructor() {
    const titleId = uid('add-title');
    const body = h('div', { class: 'dialog-inner' });
    const close = iconButton('close', 'Schließen', () => this.dialog.close(), { class: 'icon-btn dialog-close' });
    body.append(h('div', { class: 'dialog-head' }, h('h2', { id: titleId }, 'Ebene hinzufügen'), close));
    for (const category of LAYER_CATEGORIES) {
      const types = LAYER_TYPES.filter((t) => LAYER_CATALOG[t.type]?.category === category);
      if (types.length === 0) continue;
      const grid = h('div', { class: 'add-grid' });
      for (const type of types) {
        const entry = LAYER_CATALOG[type.type];
        grid.append(
          button(
            [
              h('span', { class: 'add-icon' }, icon(entry.icon)),
              h('span', { class: 'add-text' }, h('strong', {}, type.label), h('span', {}, entry.description)),
            ],
            () => this.pick(type.type),
            { class: 'add-card' },
          ),
        );
      }
      body.append(h('section', { class: 'add-section' }, h('h3', {}, category), grid));
    }
    this.dialog = h('dialog', { class: 'sheet-dialog add-dialog', 'aria-labelledby': titleId }, body);
    // The inner wrapper fills the dialog, so a click on the dialog element itself is a backdrop click.
    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog) this.dialog.close();
    });
    document.body.append(this.dialog);
  }

  open(onPick: (type: string) => void): void {
    this.onPick = onPick;
    this.dialog.showModal();
    this.dialog.querySelector<HTMLElement>('.add-card')?.focus();
  }

  private pick(type: string): void {
    this.dialog.close();
    this.onPick?.(type);
  }
}
