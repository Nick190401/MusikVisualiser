import {
  sanitizeValue,
  snapNumber,
  type NumberParam,
  type ParamDef,
  type ParamPrimitive,
  type ParamSchema,
} from '../params/schema';
import { h, uid } from './dom';

export interface ExtraRow {
  readonly group: string;
  readonly element: HTMLElement;
  readonly showIf?: ParamDef['showIf'];
}

export interface ParamEditorOptions {
  /** Called after `values[key]` was updated in place. */
  readonly onChange: (key: string, value: ParamPrimitive) => void;
  readonly collapsed?: readonly string[];
  readonly only?: readonly string[];
  readonly extras?: readonly ExtraRow[];
}

function decimals(step: number): number {
  const text = String(step);
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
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
    const row = control(key, def, values[key] as ParamPrimitive, (value) => commit(key, value));
    if (def.showIf) conditional.push({ row, showIf: def.showIf });
    groupBody(def.group).append(row);
  }
  for (const extra of options.extras ?? []) {
    if (extra.showIf) conditional.push({ row: extra.element, showIf: extra.showIf });
    groupBody(extra.group).append(extra.element);
  }
  refresh();
  return root;
}

function hintFor(def: ParamDef): { hint: HTMLElement | null; describedBy: string | undefined } {
  if (!def.hint) return { hint: null, describedBy: undefined };
  const id = uid('hint');
  return { hint: h('p', { class: 'hint', id }, def.hint), describedBy: id };
}

function control(key: string, def: ParamDef, value: ParamPrimitive, commit: (v: ParamPrimitive) => void): HTMLElement {
  const id = uid(`p-${key}`);
  const { hint, describedBy } = hintFor(def);
  const label = h('label', { for: id }, def.label);

  switch (def.kind) {
    case 'number':
      return numberControl(id, def, value as number, commit, label, hint, describedBy);
    case 'boolean': {
      const input = h('input', { type: 'checkbox', id, checked: value === true, 'aria-describedby': describedBy });
      input.addEventListener('change', () => commit(input.checked));
      return h('div', { class: 'param param-toggle' }, input, label, hint);
    }
    case 'select': {
      const select = h('select', { id, 'aria-describedby': describedBy });
      for (const option of def.options) {
        select.append(h('option', { value: option.value, selected: option.value === value }, option.label));
      }
      select.addEventListener('change', () => commit(select.value));
      return h('div', { class: 'param' }, label, select, hint);
    }
    case 'color': {
      const input = h('input', { type: 'color', id, value: String(value), 'aria-describedby': describedBy });
      const hex = h('output', { for: id, class: 'hex' }, String(value));
      input.addEventListener('input', () => {
        const next = sanitizeValue(def, input.value);
        hex.textContent = String(next);
        commit(next);
      });
      return h('div', { class: 'param param-color' }, label, h('div', { class: 'color-field' }, input, hex), hint);
    }
    case 'text': {
      const input = h('input', {
        type: 'text',
        id,
        value: String(value),
        maxlength: def.maxLength,
        spellcheck: 'false',
        autocomplete: 'off',
        'aria-describedby': describedBy,
      });
      input.addEventListener('input', () => commit(sanitizeValue(def, input.value)));
      return h('div', { class: 'param' }, label, input, hint);
    }
  }
}

function numberControl(
  id: string,
  def: NumberParam,
  value: number,
  commit: (v: number) => void,
  label: HTMLElement,
  hint: HTMLElement | null,
  describedBy: string | undefined,
): HTMLElement {
  const log = def.scale === 'log' && def.min > 0;
  const toSlider = (v: number) => (log ? Math.round((1000 * Math.log(v / def.min)) / Math.log(def.max / def.min)) : v);
  const fromSlider = (s: number) => (log ? def.min * (def.max / def.min) ** (s / 1000) : s);
  const places = decimals(def.step);
  const format = (v: number) => v.toFixed(places);

  if (def.unit) label.append(h('span', { class: 'unit' }, ` (${def.unit})`));
  const range = h('input', {
    type: 'range',
    id,
    min: log ? 0 : def.min,
    max: log ? 1000 : def.max,
    step: log ? 1 : def.step,
    value: toSlider(value),
    'aria-describedby': describedBy,
    'aria-valuetext': `${format(value)}${def.unit ? ` ${def.unit}` : ''}`,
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
  const apply = (next: number) => {
    current = next;
    range.setAttribute('aria-valuetext', `${format(next)}${def.unit ? ` ${def.unit}` : ''}`);
    commit(next);
  };
  range.addEventListener('input', () => {
    const next = snapNumber(def, fromSlider(Number(range.value)));
    number.value = format(next);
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
    apply(next);
  });
  return h('div', { class: 'param param-number' }, label, h('div', { class: 'number-field' }, range, number), hint);
}
