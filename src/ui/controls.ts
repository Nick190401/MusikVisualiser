import {
  isHexColor,
  sanitizeValue,
  snapNumber,
  type NumberParam,
  type ParamDef,
  type ParamPrimitive,
  type ParamSchema,
  type SelectParam,
} from '../params/schema';
import type { Palette } from './catalog';
import { button, h, iconButton, uid } from './dom';

export interface ExtraRow {
  readonly group: string;
  readonly element: HTMLElement;
  readonly showIf?: ParamDef['showIf'];
  /** Shown in the essentials view as well. */
  readonly essential?: boolean;
  /** Key of the control to place this row above; appended to the group when not shown. */
  readonly before?: string;
}

export interface ParamEditorOptions {
  /** Called after `values[key]` was updated in place. */
  readonly onChange: (key: string, value: ParamPrimitive) => void;
  readonly collapsed?: readonly string[];
  readonly only?: readonly string[];
  readonly extras?: readonly ExtraRow[];
  /** Only show parameters marked as essential. */
  readonly essentialsOnly?: boolean;
}

interface Control {
  readonly row: HTMLElement;
  set(value: ParamPrimitive): void;
}

/**
 * Builds labelled native controls for a schema and edits `values` in place. Controls are
 * never rebuilt while being used; callers re-render only on structural changes.
 */
export function renderParams(
  schema: ParamSchema,
  values: Record<string, ParamPrimitive>,
  options: ParamEditorOptions,
): HTMLElement {
  const root = h('div', { class: 'params' });
  const groups = new Map<string, HTMLElement>();
  const rows = new Map<string, HTMLElement>();
  const conditional: { row: HTMLElement; showIf: NonNullable<ParamDef['showIf']> }[] = [];

  const groupBody = (name: string) => {
    let body = groups.get(name);
    if (!body) {
      body = h('div', { class: 'group-body' });
      root.append(
        h('details', { class: 'group', open: !options.collapsed?.includes(name) }, h('summary', {}, name), body),
      );
      groups.set(name, body);
    }
    return body;
  };

  const refresh = () => {
    for (const { row, showIf } of conditional) row.hidden = !showIf.values.includes(values[showIf.key] as ParamPrimitive);
    for (const body of groups.values()) {
      const details = body.parentElement as HTMLElement;
      details.hidden = [...body.children].every((child) => (child as HTMLElement).hidden);
    }
  };

  const commit = (key: string, value: ParamPrimitive) => {
    if (values[key] === value) return;
    values[key] = value;
    refresh();
    options.onChange(key, value);
  };

  for (const key of Object.keys(schema)) {
    if (options.only && !options.only.includes(key)) continue;
    const def = schema[key] as ParamDef;
    if (options.essentialsOnly && !def.essential) continue;
    const control = createControl(key, def, values[key] as ParamPrimitive, (value) => commit(key, value));
    if (def.showIf) conditional.push({ row: control.row, showIf: def.showIf });
    groupBody(def.group).append(control.row);
    rows.set(key, control.row);
  }
  for (const extra of options.extras ?? []) {
    if (options.essentialsOnly && !extra.essential) continue;
    if (extra.showIf) conditional.push({ row: extra.element, showIf: extra.showIf });
    const anchor = extra.before === undefined ? undefined : rows.get(extra.before);
    if (anchor?.parentElement === groupBody(extra.group)) anchor.before(extra.element);
    else groupBody(extra.group).append(extra.element);
  }
  refresh();
  return root;
}

/**
 * Rebuilds a settings view in place without losing the user's position: open groups,
 * scroll offsets and the focused button (matched by its accessible name) are kept.
 */
export function rerender(container: HTMLElement, render: () => void): void {
  const groupName = (details: Element) => details.querySelector('summary')?.textContent ?? '';
  const open = new Map<string, boolean>();
  for (const details of container.querySelectorAll<HTMLDetailsElement>('details.group')) open.set(groupName(details), details.open);
  const scrolled: [HTMLElement, number][] = [];
  for (let el = container.parentElement; el; el = el.parentElement) if (el.scrollTop > 0) scrolled.push([el, el.scrollTop]);
  const active = document.activeElement;
  const focused = active instanceof HTMLButtonElement && container.contains(active) ? buttonName(active) : null;
  render();
  for (const details of container.querySelectorAll<HTMLDetailsElement>('details.group')) {
    const wasOpen = open.get(groupName(details));
    if (wasOpen !== undefined) details.open = wasOpen;
  }
  for (const [el, top] of scrolled) el.scrollTop = top;
  if (focused) {
    [...container.querySelectorAll('button')].find((button) => buttonName(button) === focused)?.focus({ preventScroll: true });
  }
}

function buttonName(button: HTMLButtonElement): string {
  return `${button.className}|${button.getAttribute('aria-label') ?? button.textContent?.trim() ?? ''}`;
}

/** A labelled row of one-click colour pairs. */
export function paletteRow(palettes: readonly Palette[], pick: (palette: Palette) => void): HTMLElement {
  const row = h('div', { class: 'palette-row', role: 'group', 'aria-label': 'Farbpaletten' });
  for (const palette of palettes) {
    const [first, second] = [h('span'), h('span')];
    first.style.backgroundColor = palette.colors[0];
    second.style.backgroundColor = palette.colors[1];
    row.append(
      button([first, second], () => pick(palette), {
        class: 'palette-chip',
        title: palette.name,
        'aria-label': `Palette ${palette.name} übernehmen`,
      }),
    );
  }
  return h('div', { class: 'param' }, h('div', { class: 'param-head' }, h('span', { class: 'param-label' }, 'Schnellauswahl')), row);
}

function decimals(step: number): number {
  const text = String(step);
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

/** Short option lists read faster as a row of buttons than as a dropdown. */
export function isSegmented(def: SelectParam): boolean {
  const total = def.options.reduce((sum, o) => sum + o.label.length, 0);
  return def.options.length >= 2 && def.options.length <= 4 && total <= 30 && def.options.every((o) => o.label.length <= 12);
}

function createControl(key: string, def: ParamDef, value: ParamPrimitive, commit: (v: ParamPrimitive) => void): Control {
  const id = uid(`p-${key}`);
  const hintId = def.hint ? uid('hint') : undefined;
  const hint = def.hint ? h('p', { class: 'hint', id: hintId }, def.hint) : null;
  let current = value;
  let set: (v: ParamPrimitive) => void = () => undefined;
  const reset = iconButton('reset', `${def.label} zurücksetzen`, () => {
    set(def.default);
    commit(def.default);
  }, { class: 'icon-btn reset-btn', hidden: value === def.default });
  const changed = (v: ParamPrimitive) => {
    current = v;
    reset.hidden = v === def.default;
  };
  const apply = (v: ParamPrimitive) => {
    changed(v);
    commit(v);
  };

  switch (def.kind) {
    case 'number': {
      const control = numberControl(id, def, value as number, apply, hintId);
      set = (v) => {
        control.set(v as number);
        changed(v);
      };
      const label = h('label', { for: id }, def.label, def.unit ? h('span', { class: 'unit' }, ` (${def.unit})`) : null);
      return { row: h('div', { class: 'param param-number' }, h('div', { class: 'param-head' }, label, reset, control.number), control.range, hint), set: (v) => set(v) };
    }
    case 'boolean': {
      const input = h('input', { type: 'checkbox', role: 'switch', class: 'switch', id, checked: value === true, 'aria-describedby': hintId });
      input.addEventListener('change', () => apply(input.checked));
      set = (v) => {
        input.checked = v === true;
        changed(v);
      };
      return {
        row: h('div', { class: 'param param-switch' }, h('div', { class: 'param-head' }, h('label', { for: id }, def.label), reset, input), hint),
        set: (v) => set(v),
      };
    }
    case 'select': {
      if (isSegmented(def)) {
        const labelId = uid('label');
        const name = uid('segments');
        const group = h('div', { class: 'segments', role: 'radiogroup', 'aria-labelledby': labelId, 'aria-describedby': hintId });
        const radios = def.options.map((option) => {
          const radio = h('input', { type: 'radio', class: 'segment-input', name, value: option.value, checked: option.value === value });
          radio.addEventListener('change', () => {
            if (radio.checked) apply(option.value);
          });
          group.append(h('label', { class: 'segment' }, radio, h('span', {}, option.label)));
          return radio;
        });
        set = (v) => {
          for (const radio of radios) radio.checked = radio.value === v;
          changed(v);
        };
        return {
          row: h(
            'div',
            { class: 'param param-segmented' },
            h('div', { class: 'param-head' }, h('span', { class: 'param-label', id: labelId }, def.label), reset),
            group,
            hint,
          ),
          set: (v) => set(v),
        };
      }
      const select = h('select', { id, 'aria-describedby': hintId });
      for (const option of def.options) {
        select.append(h('option', { value: option.value, selected: option.value === value }, option.label));
      }
      select.addEventListener('change', () => apply(select.value));
      set = (v) => {
        select.value = String(v);
        changed(v);
      };
      return {
        row: h(
          'div',
          { class: 'param' },
          h('div', { class: 'param-head' }, h('label', { for: id }, def.label), reset),
          h('div', { class: 'select-wrap' }, select),
          hint,
        ),
        set: (v) => set(v),
      };
    }
    case 'color': {
      const swatch = h('input', { type: 'color', class: 'swatch', id, value: String(value), 'aria-describedby': hintId });
      const hex = h('input', {
        type: 'text',
        class: 'hex',
        value: String(value),
        maxlength: 7,
        spellcheck: 'false',
        autocomplete: 'off',
        'aria-label': `${def.label}, Farbwert als Hex`,
      });
      swatch.addEventListener('input', () => {
        const next = sanitizeValue(def, swatch.value);
        hex.value = String(next);
        apply(next);
      });
      hex.addEventListener('change', () => {
        const typed = hex.value.trim().startsWith('#') ? hex.value.trim() : `#${hex.value.trim()}`;
        if (!isHexColor(typed)) {
          hex.value = String(current);
          return;
        }
        const next = typed.toLowerCase();
        hex.value = next;
        swatch.value = next;
        apply(next);
      });
      set = (v) => {
        swatch.value = String(v);
        hex.value = String(v);
        changed(v);
      };
      return {
        row: h(
          'div',
          { class: 'param param-color' },
          h('div', { class: 'param-head' }, h('label', { for: id }, def.label), reset, h('div', { class: 'color-field' }, swatch, hex)),
          hint,
        ),
        set: (v) => set(v),
      };
    }
    case 'text': {
      const input = h('input', {
        type: 'text',
        id,
        value: String(value),
        maxlength: def.maxLength,
        spellcheck: 'false',
        autocomplete: 'off',
        'aria-describedby': hintId,
      });
      input.addEventListener('input', () => apply(sanitizeValue(def, input.value)));
      set = (v) => {
        input.value = String(v);
        changed(v);
      };
      return {
        row: h('div', { class: 'param' }, h('div', { class: 'param-head' }, h('label', { for: id }, def.label), reset), input, hint),
        set: (v) => set(v),
      };
    }
  }
}

function numberControl(
  id: string,
  def: NumberParam,
  value: number,
  apply: (v: number) => void,
  describedBy: string | undefined,
): { range: HTMLInputElement; number: HTMLInputElement; set(v: number): void } {
  const log = def.scale === 'log' && def.min > 0;
  const toSlider = (v: number) => (log ? Math.round((1000 * Math.log(v / def.min)) / Math.log(def.max / def.min)) : v);
  const fromSlider = (s: number) => (log ? def.min * (def.max / def.min) ** (s / 1000) : s);
  const percent = (v: number) => (log ? toSlider(v) / 10 : ((v - def.min) / (def.max - def.min)) * 100);
  const places = decimals(def.step);
  const format = (v: number) => v.toFixed(places);
  const text = (v: number) => `${format(v)}${def.unit ? ` ${def.unit}` : ''}`;

  const range = h('input', {
    type: 'range',
    class: 'slider',
    id,
    min: log ? 0 : def.min,
    max: log ? 1000 : def.max,
    step: log ? 1 : def.step,
    value: toSlider(value),
    'aria-describedby': describedBy,
    'aria-valuetext': text(value),
  });
  const number = h('input', {
    type: 'number',
    class: 'num',
    min: def.min,
    max: def.max,
    step: def.step,
    value: format(value),
    'aria-label': `${def.label}, genauer Wert`,
  });

  let current = value;
  // The filled part of the track is drawn from a CSS custom property (CSSOM, CSP-safe).
  const show = (v: number) => {
    current = v;
    range.style.setProperty('--fill', `${Math.min(100, Math.max(0, percent(v))).toFixed(2)}%`);
    range.setAttribute('aria-valuetext', text(v));
  };
  show(value);

  range.addEventListener('input', () => {
    const next = snapNumber(def, fromSlider(Number(range.value)));
    number.value = format(next);
    show(next);
    apply(next);
  });
  number.addEventListener('change', () => {
    const raw = Number(number.value);
    if (number.value.trim() === '' || !Number.isFinite(raw)) {
      number.value = format(current);
      return;
    }
    const next = snapNumber(def, raw);
    number.value = format(next);
    range.value = String(toSlider(next));
    show(next);
    apply(next);
  });
  return {
    range,
    number,
    set(v: number) {
      range.value = String(toSlider(v));
      number.value = format(v);
      show(v);
    },
  };
}
