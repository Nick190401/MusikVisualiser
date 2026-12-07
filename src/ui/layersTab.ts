import { messageOf } from '../errors';
import { layerTypes } from '../layers/registry';
import { defaultParams, isHexColor, randomizeParams } from '../params/schema';
import { MAX_LAYERS, createLayer, type LayerConfig } from '../scene/scene';
import { AddLayerDialog } from './addLayerDialog';
import { LAYER_CATALOG, PALETTES } from './catalog';
import { IMAGE_ACCEPT, decodeImage, type AppContext } from './context';
import { paletteRow, renderParams, rerender, type ExtraRow } from './controls';
import { button, h, icon, iconButton, pickFiles } from './dom';

export class LayersTab {
  readonly element: HTMLElement;
  private readonly list = h('ul', { class: 'layer-list', 'aria-label': 'Ebenen, vorderste zuerst' });
  private readonly editor = h('div', { class: 'layer-editor' });
  private readonly addButton: HTMLButtonElement;
  private readonly limitNote = h('p', { class: 'hint', hidden: true }, `Höchstens ${MAX_LAYERS} Ebenen möglich.`);
  private readonly picker = new AddLayerDialog();

  constructor(private readonly app: AppContext) {
    this.addButton = button([icon('plus'), 'Ebene hinzufügen'], () => this.picker.open((type) => this.add(type)), {
      class: 'btn btn-add',
    });
    this.element = h('div', { class: 'tab-content' }, this.addButton, this.limitNote, this.list, this.editor);
    app.store.addEventListener('change', (event) => {
      const kind = (event as CustomEvent).detail;
      if (kind === 'structure' || kind === 'view') this.render();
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
    this.limitNote.hidden = !full;
    this.list.replaceChildren();
    if (this.layers.length === 0) {
      this.list.append(h('li', { class: 'empty' }, 'Noch keine Ebene. Füge oben die erste hinzu.'));
      return;
    }
    for (let index = this.layers.length - 1; index >= 0; index--) {
      this.list.append(this.row(this.layers[index], index));
    }
  }

  private row(layer: LayerConfig, index: number): HTMLElement {
    const name = this.name(layer);
    const selected = layer.id === this.app.store.selectedId;
    const entry = LAYER_CATALOG[layer.type];
    const select = button(
      name,
      () => {
        this.app.store.selectedId = layer.id;
        this.render({ id: layer.id, action: 'select' });
      },
      { class: 'layer-name', 'aria-current': selected ? 'true' : undefined, 'data-action': 'select' },
    );
    const eye = iconButton(
      layer.enabled ? 'eye' : 'hide',
      `${name} sichtbar`,
      () => {
        layer.enabled = !layer.enabled;
        this.app.store.changed('params');
        this.render({ id: layer.id, action: 'toggle' });
      },
      { class: 'icon-btn eye-btn', 'aria-pressed': String(layer.enabled), 'data-action': 'toggle' },
    );
    const swatch = h('span', { class: 'layer-swatch', 'aria-hidden': 'true' });
    const color = layer.params.color1;
    if (isHexColor(color)) swatch.style.backgroundColor = color;
    else swatch.hidden = true;
    const last = this.layers.length - 1;
    return h(
      'li',
      { class: `layer-row${selected ? ' selected' : ''}${layer.enabled ? '' : ' muted'}`, 'data-id': layer.id },
      h('span', { class: 'layer-icon', 'aria-hidden': 'true' }, icon(entry?.icon ?? 'layers')),
      select,
      swatch,
      h(
        'span',
        { class: 'row-actions' },
        iconButton('up', `${name} nach vorne`, () => this.move(index, index + 1), { disabled: index === last, 'data-action': 'up' }),
        iconButton('down', `${name} nach hinten`, () => this.move(index, index - 1), { disabled: index === 0, 'data-action': 'down' }),
        iconButton('copy', `${name} duplizieren`, () => this.duplicate(index), {
          disabled: this.layers.length >= MAX_LAYERS,
          'data-action': 'copy',
        }),
        iconButton('trash', `${name} löschen`, () => this.remove(index), { 'data-action': 'remove' }),
      ),
      eye,
    );
  }

  private add(type: string): void {
    if (this.layers.length >= MAX_LAYERS) return;
    const layer = createLayer(type);
    if (!layer) return;
    this.layers.push(layer);
    this.app.store.selectedId = layer.id;
    this.app.store.changed('structure');
    this.list.querySelector<HTMLElement>(`[data-id="${layer.id}"] .layer-name`)?.focus();
    // A lyrics layer needs lyrics: ask for them right away if the track has none yet.
    if (type === 'lyrics' && !this.app.assets.lyrics) this.app.openLyrics();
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
    this.app.toaster.show(`„${layerTypes.get(layer.type)?.label ?? layer.type}“ gelöscht.`, {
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

  private renderEditor(): void {
    this.editor.replaceChildren();
    const layer = this.app.store.selected;
    const type = layer ? layerTypes.get(layer.type) : undefined;
    if (!layer || !type) return;
    const essentialsOnly = this.app.settings.detail === 'basic';

    const replaceParams = (next: LayerConfig['params'], message: string) => {
      const previous = layer.params;
      layer.params = next;
      this.app.store.changed('params');
      rerender(this.editor, () => this.renderEditor());
      this.app.toaster.show(message, {
        action: {
          label: 'Rückgängig',
          run: () => {
            layer.params = previous;
            this.app.store.changed('params');
            rerender(this.editor, () => this.renderEditor());
          },
        },
      });
    };

    const entry = LAYER_CATALOG[layer.type];
    const head = h(
      'div',
      { class: 'editor-head' },
      h('span', { class: 'editor-icon', 'aria-hidden': 'true' }, icon(entry?.icon ?? 'layers')),
      h('div', { class: 'editor-heading' }, h('h2', { class: 'editor-title' }, this.name(layer)), entry ? h('p', {}, entry.description) : null),
      h(
        'div',
        { class: 'editor-actions' },
        button([icon('shuffle'), h('span', { class: 'btn-label' }, 'Zufällig')], () => replaceParams(randomizeParams(type.schema, layer.params), 'Zufällige Werte gesetzt.'), {
          class: 'btn btn-small',
          title: 'Würfelt Form, Farben und Bewegung neu; Position und Größe bleiben.',
        }),
        button([icon('reset'), h('span', { class: 'btn-label' }, 'Standard')], () => replaceParams(defaultParams(type.schema), 'Ebene zurückgesetzt.'), {
          class: 'btn btn-small',
          title: 'Alle Werte dieser Ebene auf Standard',
        }),
      ),
    );

    const extras: ExtraRow[] = [];
    const firstGroup = Object.values(type.schema)[0]?.group ?? '';
    if (type.usesImage) extras.push({ group: firstGroup, element: this.imagePicker(layer), essential: true });
    if (layer.type === 'lyrics') extras.push({ group: firstGroup, element: this.lyricsStatus(), essential: true, before: 'style' });
    if ('color1' in type.schema && 'color2' in type.schema) {
      const palettes = paletteRow(PALETTES, (palette) =>
        replaceParams({ ...layer.params, color1: palette.colors[0], color2: palette.colors[1] }, `Palette „${palette.name}“ übernommen.`),
      );
      extras.push({ group: 'Farbe', element: palettes, essential: true });
    }
    const params = renderParams(type.schema, layer.params, {
      onChange: () => this.app.store.changed('params'),
      collapsed: ['Darstellung', 'Position', 'Animation', 'Frequenzbereich'],
      extras,
      essentialsOnly,
    });
    this.editor.append(head, params);
    if (essentialsOnly) {
      this.editor.append(
        button('Alle Optionen dieser Ebene anzeigen', () => {
          this.app.settings.detail = 'all';
          this.app.settingsChanged();
          this.app.store.changed('view');
        }, { class: 'link-btn' }),
      );
    }
  }

  private lyricsStatus(): HTMLElement {
    const lines = this.app.assets.lyrics;
    const timed = lines?.filter((line) => line.start !== null).length ?? 0;
    const status = !this.app.engine.currentFile
      ? 'Öffne den Song, dann kannst du seinen Text einfügen.'
      : !lines || lines.length === 0
        ? 'Für diesen Song gibt es noch keinen Text.'
        : `${lines.length} Zeilen, ${timed === lines.length ? 'alle mit Zeiten' : `${timed} mit Zeiten`}.`;
    return h(
      'div',
      { class: 'param file-param' },
      h('div', { class: 'file-row' }, button([icon('lyrics'), 'Songtext bearbeiten…'], () => this.app.openLyrics(), { class: 'btn' })),
      h('p', { class: 'hint' }, status),
    );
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
