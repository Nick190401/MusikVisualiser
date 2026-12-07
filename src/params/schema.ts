// Parameter schemas describe every customizable value once. The settings UI, presets,
// randomizing and the sanitizer for untrusted JSON (imports, localStorage) all derive
// from them, so a value can never reach the renderer without passing its definition.

interface ParamBase {
  readonly label: string;
  readonly group: string;
  readonly hint?: string;
  /** Kept out of "randomize": random values here break the layout instead of varying the look. */
  readonly fixed?: boolean;
  /** Part of the short "essentials" view; everything else appears under "Alle". */
  readonly essential?: boolean;
  /** Only shown while another value of the same schema is one of `values` (and `and` holds). */
  readonly showIf?: ShowIf;
}

export interface ShowIf {
  readonly key: string;
  readonly values: readonly ParamPrimitive[];
  readonly and?: ShowIf;
}

/** Whether a control with this condition is shown for `values`. */
export function shown(condition: ShowIf | undefined, values: Readonly<Record<string, unknown>>): boolean {
  for (let c = condition; c; c = c.and) if (!c.values.includes(values[c.key] as ParamPrimitive)) return false;
  return true;
}

export interface NumberParam extends ParamBase {
  readonly kind: 'number';
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly default: number;
  readonly unit?: string;
  readonly scale?: 'log';
}

export interface ColorParam extends ParamBase {
  readonly kind: 'color';
  readonly default: string;
}

export interface BooleanParam extends ParamBase {
  readonly kind: 'boolean';
  readonly default: boolean;
}

export interface TextParam extends ParamBase {
  readonly kind: 'text';
  readonly default: string;
  readonly maxLength: number;
}

export interface SelectOption<V extends string = string> {
  readonly value: V;
  readonly label: string;
}

export interface SelectParam<V extends string = string> extends ParamBase {
  readonly kind: 'select';
  readonly options: readonly SelectOption<V>[];
  readonly default: V;
}

export type ParamDef = NumberParam | ColorParam | BooleanParam | SelectParam | TextParam;
export type ParamSchema = Readonly<Record<string, ParamDef>>;
export type ParamPrimitive = number | string | boolean;

export type ParamValue<D> = D extends NumberParam
  ? number
  : D extends ColorParam | TextParam
    ? string
    : D extends BooleanParam
      ? boolean
      : D extends SelectParam<infer V>
        ? V
        : never;

export type ParamValues<S extends ParamSchema> = { -readonly [K in keyof S]: ParamValue<S[K]> };

export function defineSchema<const S extends ParamSchema>(schema: S): S {
  return schema;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stepDecimals(step: number): number {
  const text = String(step);
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

export function snapNumber(def: NumberParam, value: number): number {
  const clamped = Math.min(def.max, Math.max(def.min, value));
  const snapped = def.min + Math.round((clamped - def.min) / def.step) * def.step;
  return Math.min(def.max, Number(snapped.toFixed(stepDecimals(def.step))));
}

export function sanitizeValue(def: ParamDef, raw: unknown): ParamPrimitive {
  switch (def.kind) {
    case 'number':
      return typeof raw === 'number' && Number.isFinite(raw) ? snapNumber(def, raw) : def.default;
    case 'color':
      return isHexColor(raw) ? raw.toLowerCase() : def.default;
    case 'boolean':
      return typeof raw === 'boolean' ? raw : def.default;
    case 'select':
      return typeof raw === 'string' && def.options.some((o) => o.value === raw) ? raw : def.default;
    case 'text':
      // Rendered with fillText only, never as HTML; control characters are dropped.
      return typeof raw === 'string' ? raw.replace(CONTROL_CHARS, '').slice(0, def.maxLength) : def.default;
  }
}

/**
 * Builds a fresh object containing exactly the schema's keys. Input keys are never
 * iterated or copied, so unknown or prototype-related keys cannot pass through.
 */
export function sanitizeParams<S extends ParamSchema>(schema: S, raw: unknown): ParamValues<S> {
  const source = isPlainObject(raw) ? raw : {};
  const out: Record<string, ParamPrimitive> = {};
  for (const key of Object.keys(schema)) {
    const def = schema[key] as ParamDef;
    out[key] = sanitizeValue(def, Object.hasOwn(source, key) ? source[key] : undefined);
  }
  return out as ParamValues<S>;
}

export function defaultParams<S extends ParamSchema>(schema: S): ParamValues<S> {
  return sanitizeParams(schema, undefined);
}

function randomHexColor(random: () => number): string {
  // Vivid colors: random hue, high saturation, mid lightness.
  const h = random() * 360;
  const s = 0.65 + random() * 0.35;
  const l = 0.45 + random() * 0.2;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) =>
    Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

export function randomValue(def: ParamDef, random: () => number = Math.random): ParamPrimitive {
  switch (def.kind) {
    case 'number': {
      const r = random();
      const value =
        def.scale === 'log' && def.min > 0
          ? def.min * (def.max / def.min) ** r
          : def.min + (def.max - def.min) * r;
      return snapNumber(def, value);
    }
    case 'color':
      return randomHexColor(random);
    case 'boolean':
      return random() < 0.5;
    case 'select':
      return def.options[Math.floor(random() * def.options.length)]?.value ?? def.default;
    case 'text':
      return def.default;
  }
}

/** Randomizes the non-fixed values of `current`, keeping fixed ones (layout) untouched. */
export function randomizeParams<S extends ParamSchema>(
  schema: S,
  current: ParamValues<S>,
  random: () => number = Math.random,
): ParamValues<S> {
  const out: Record<string, ParamPrimitive> = { ...current };
  for (const key of Object.keys(schema)) {
    const def = schema[key] as ParamDef;
    if (!def.fixed) out[key] = randomValue(def, random);
  }
  return out as ParamValues<S>;
}
