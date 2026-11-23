import { messageOf } from '../errors';
import { LAYER_TYPES, layerTypes } from '../layers/registry';
import { defaultParams, randomizeParams } from '../params/schema';
import { MAX_LAYERS, createLayer, type LayerConfig } from '../scene/scene';
import { IMAGE_ACCEPT, decodeImage, type AppContext } from './context';
import { renderParams } from './controls';
import { button, h, icon, iconButton, pickFiles } from './dom';

export class LayersTab {
  readonly element: HTMLElement;
  private readonly list = h('ul', { class: 'layer-list', 'aria-label': 'Ebenen, vorderste zuerst' });
  private readonly editor = h('div', { class: 'layer-editor' });
  private readonly typeSelect = h('select', { 'aria-label': 'Art der neuen Ebene' });
  private readonly addButton: HTMLButtonElement;
  private readonly limitNote = h('p', { class: 'hint', hidden: true }, `Höchstens ${MAX_LAYERS} Ebenen möglich.`);

  constructor(private readonly app: AppContext) {
    for (const type of LAYER_TYPES) this.typeSelect.append(h('option', { value: type.type }, type.label));
    this.addButton = button([icon('plus'), 'Hinzufügen'], () => this.add(), { class: 'btn' });
    this.element = h(
      'div',
      { class: 'tab-content' },
      h('div', { class: 'add-row' }, this.typeSelect, this.addButton),
      this.limitNote,
      this.list,
      this.editor,
    );
    app.store.addEventListener('change', (event) => {
      if ((event as CustomEvent).detail === 'structure') this.render();
    });
    this.render();
  }

  render(focus?: { id: string; action: string }): void {
    this.renderList();
    this.renderEditor();
    if (focus) {
      const target = this.list.querySelector<HTMLElement>(`[data-id="${focus.id}"] [data-action="${focus.action}"]`);
      (target && !(target as HTMLButtonElement).disabled ? target : this.list.querySelector<HTMLElement>(`[data-id="${focus.id}"] .layer-name`))?.focus();
    }
  }

  private get layers(): LayerConfig[] {
    return this.app.store.scene.layers;
  }

  private name(layer: LayerConfig): string {
    const label = layerTypes.get(layer.type)?.label ?? layer.type;
    const sameType = this.layers.filter((l) => l.type === layer.type);
    return sameType.length > 1 ? `${label} ${sameType.indexOf(layer) + 1}` : label;
  }

  private renderList(): void {
    const full = this.layers.length >= MAX_LAYERS;
    this.addButton.disabled = full;
    this.typeSelect.disabled = full;
    this.limitNote.hidden = !full;
    this.list.replaceChildren();
    if (this.layers.length === 0) {
      this.list.append(h('li', { class: 'empty' }, 'Noch keine Ebene. Wähle oben eine Art und füge sie hinzu.'));
      return;
    }
    for (let index = this.layers.length - 1; index >= 0; index--) {
      this.list.append(this.row(this.layers[index], index));
    }
  }

  private row(layer: LayerConfig, index: number): HTMLElement {
    const name = this.name(layer);
    const selected = layer.id === this.app.store.selectedId;
    const visible = h('input', { type: 'checkbox', checked: layer.enabled, 'aria-label': `${name} anzeigen` });
    visible.addEventListener('change', () => {
      layer.enabled = visible.checked;
      this.app.store.changed('params');
    });
    const select = button(
      name,
      () => {
        this.app.store.selectedId = layer.id;
        this.render({ id: layer.id, action: 'select' });
      },
      { class: 'layer-name', 'aria-current': selected ? 'true' : undefined, 'data-action': 'select' },
    );
    const last = this.layers.length - 1;
    return h(
      'li',
      { class: `layer-row${selected ? ' selected' : ''}${layer.enabled ? '' : ' muted'}`, 'data-id': layer.id },
      visible,
      select,
      h(
        'span',
        { class: 'row-actions' },
        iconButton('up', `${name} nach vorne`, () => this.move(index, index + 1), {
          disabled: index === last,
          'data-action': 'up',
        }),
        iconButton('down', `${name} nach hinten`, () => this.move(index, index - 1), {
          disabled: index === 0,
          'data-action': 'down',
        }),
        iconButton('copy', `${name} duplizieren`, () => this.duplicate(index), {
          disabled: this.layers.length >= MAX_LAYERS,
          'data-action': 'copy',
        }),
        iconButton('trash', `${name} löschen`, () => this.remove(index), { 'data-action': 'remove' }),
      ),
    );
  }

  private add(): void {
    if (this.layers.length >= MAX_LAYERS) return;
    const layer = createLayer(this.typeSelect.value);
    if (!layer) return;
    this.layers.push(layer);
    this.app.store.selectedId = layer.id;
    this.app.store.changed('structure');
  }

  private move(from: number, to: number): void {
    if (to < 0 || to >= this.layers.length) return;
    const [layer] = this.layers.splice(from, 1);
    this.layers.splice(to, 0, layer);
    this.app.store.changed('params');
    this.render({ id: layer.id, action: to > from ? 'up' : 'down' });
  }

  private duplicate(index: number): void {
    const source = this.layers[index];
    const copy = createLayer(source.type, { ...source.params });
    if (!copy || this.layers.length >= MAX_LAYERS) return;
    copy.enabled = source.enabled;
    const image = this.app.assets.images.get(source.id);
    if (image) {
      this.app.assets.images.set(copy.id, image);
      this.app.assets.imageNames.set(copy.id, this.app.assets.imageNames.get(source.id) ?? '');
    }
    this.layers.splice(index + 1, 0, copy);
    this.app.store.selectedId = copy.id;
    this.app.store.changed('structure');
  }

  private remove(index: number): void {
    const [layer] = this.layers.splice(index, 1);
    const wasSelected = this.app.store.selectedId === layer.id;
    if (wasSelected) this.app.store.selectedId = this.layers[Math.min(index, this.layers.length - 1)]?.id ?? null;
    this.app.store.changed('structure');
    this.app.toaster.show(`„${this.nameAfterRemoval(layer)}“ gelöscht.`, {
      action: {
        label: 'Rückgängig',
        run: () => {
          this.layers.splice(Math.min(index, this.layers.length), 0, layer);
          if (wasSelected) this.app.store.selectedId = layer.id;
          this.app.store.changed('structure');
        },
      },
    });
  }

  private nameAfterRemoval(layer: LayerConfig): string {
    return layerTypes.get(layer.type)?.label ?? layer.type;
  }

  private renderEditor(): void {
    this.editor.replaceChildren();
    const layer = this.app.store.selected;
    const type = layer ? layerTypes.get(layer.type) : undefined;
    if (!layer || !type) return;

    const replaceParams = (next: LayerConfig['params'], message: string) => {
      const previous = layer.params;
      layer.params = next;
      this.app.store.changed('params');
      this.renderEditor();
      this.app.toaster.show(message, {
        action: {
          label: 'Rückgängig',
          run: () => {
            layer.params = previous;
            this.app.store.changed('params');
            this.renderEditor();
          },
        },
      });
    };

    const head = h(
      'div',
      { class: 'editor-head' },
      h('h2', { class: 'editor-title' }, this.name(layer)),
      h(
        'div',
        { class: 'editor-actions' },
        button([icon('shuffle'), 'Zufällig'], () => replaceParams(randomizeParams(type.schema, layer.params), 'Zufällige Werte gesetzt.'), {
          class: 'btn btn-small',
          title: 'Würfelt Form, Farben und Bewegung neu; Position und Größe bleiben.',
        }),
        button([icon('reset'), 'Standard'], () => replaceParams(defaultParams(type.schema), 'Ebene zurückgesetzt.'), {
          class: 'btn btn-small',
        }),
      ),
    );
    const firstGroup = Object.values(type.schema)[0]?.group ?? '';
    const params = renderParams(type.schema, layer.params, {
      onChange: () => this.app.store.changed('params'),
      collapsed: ['Darstellung', 'Position', 'Animation', 'Frequenzbereich'],
      extras: type.usesImage ? [{ group: firstGroup, element: this.imagePicker(layer) }] : [],
    });
    this.editor.append(head, params);
  }

  private imagePicker(layer: LayerConfig): HTMLElement {
    const current = this.app.assets.imageNames.get(layer.id);
    const status = h('span', { class: 'file-status' }, current || 'Kein Bild gewählt');
    const choose = button(
      [icon('image'), current ? 'Anderes Bild…' : 'Bild wählen…'],
      async () => {
        const [file] = await pickFiles(IMAGE_ACCEPT);
        if (!file) return;
        try {
          const bitmap = await decodeImage(file);
          this.app.assets.images.set(layer.id, bitmap);
          this.app.assets.imageNames.set(layer.id, file.name);
          this.renderEditor();
        } catch (error) {
          this.app.toaster.error(messageOf(error, 'Das Bild konnte nicht geladen werden.'));
        }
      },
      { class: 'btn' },
    );
    return h(
      'div',
      { class: 'param file-param' },
      h('div', { class: 'file-row' }, choose, status),
      h('p', { class: 'hint' }, 'Bilder bleiben nur bis zum Neuladen der Seite und werden nicht in Presets gespeichert.'),
    );
  }
}
