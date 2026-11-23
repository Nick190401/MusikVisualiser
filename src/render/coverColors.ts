import { hslToRgb, rgbToHsl, toHex } from '../params/color';

/** Colours taken from a cover, ready to use in visuals. */
export interface CoverColors {
  /** The cover's most striking colour, made vivid. */
  readonly primary: string;
  /** A contrasting second colour (or a neighbour of the first when the cover has only one). */
  readonly secondary: string;
  /** A deep tone of the cover for backgrounds. */
  readonly dark: string;
  /** A pale tone of the cover for highlights. */
  readonly light: string;
}

export const NEUTRAL_COLORS: CoverColors = { primary: '#e5e5e5', secondary: '#a3a3a3', dark: '#0a0a0a', light: '#fafafa' };

const BUCKETS = 18;
const SAMPLE_SIDE = 48;

interface Bucket {
  weight: number;
  r: number;
  g: number;
  b: number;
}

const hex = (h: number, s: number, l: number) => toHex(hslToRgb(h, s, l));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const hueDistance = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};

/** Average of `pixels` (indices into data) by lightness rank, from `from` to `to` (0..1). */
function toneAverage(data: ArrayLike<number>, order: number[], from: number, to: number): [number, number, number] {
  const start = Math.floor(order.length * from);
  const end = Math.max(start + 1, Math.floor(order.length * to));
  let r = 0;
  let g = 0;
  let b = 0;
  for (let k = start; k < end; k++) {
    const i = order[k];
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  const n = end - start;
  return rgbToHsl({ r: r / n, g: g / n, b: b / n });
}

/**
 * Picks a palette from RGBA pixels: hues are pooled by how saturated and mid-light they
 * are, so a small vivid detail can win over a large dull area.
 */
export function paletteFromPixels(data: ArrayLike<number>): CoverColors {
  const buckets: Bucket[] = Array.from({ length: BUCKETS }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  const visible: number[] = [];
  const lightness: number[] = [];
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const [h, s, l] = rgbToHsl({ r: data[i], g: data[i + 1], b: data[i + 2] });
    visible.push(i);
    lightness[i] = l;
    if (s < 0.2 || l < 0.12 || l > 0.9) continue;
    const weight = s * (1 - Math.abs(l - 0.5));
    const bucket = buckets[Math.floor(h / (360 / BUCKETS)) % BUCKETS];
    bucket.weight += weight;
    bucket.r += data[i] * weight;
    bucket.g += data[i + 1] * weight;
    bucket.b += data[i + 2] * weight;
  }
  if (visible.length === 0) return NEUTRAL_COLORS;

  const order = visible.sort((a, b) => lightness[a] - lightness[b]);
  const [dh, ds] = toneAverage(data, order, 0, 0.25);
  const [lh, ls] = toneAverage(data, order, 0.8, 1);

  const ranked = buckets
    .map((bucket) => ({ ...bucket, hsl: rgbToHsl({ r: bucket.r / bucket.weight, g: bucket.g / bucket.weight, b: bucket.b / bucket.weight }) }))
    .filter((bucket) => bucket.weight > 0)
    .sort((a, b) => b.weight - a.weight);
  const total = buckets.reduce((sum, bucket) => sum + bucket.weight, 0);
  // Covers with hardly any colour stay neutral instead of getting an invented hue.
  if (ranked.length === 0 || total < visible.length * 0.02) {
    return { ...NEUTRAL_COLORS, dark: hex(dh, Math.min(ds, 0.3), 0.06), light: hex(lh, Math.min(ls, 0.2), 0.92) };
  }

  const [ph, psat] = ranked[0].hsl;
  const second = ranked.find((bucket) => hueDistance(bucket.hsl[0], ph) >= 50 && bucket.weight >= ranked[0].weight * 0.12);
  const [sh, ssat] = second ? second.hsl : [(ph + 40) % 360, psat];
  return {
    primary: hex(ph, clamp(psat, 0.6, 0.95), 0.6),
    secondary: hex(sh, clamp(ssat, 0.5, 0.9), second ? 0.62 : 0.72),
    dark: hex(dh, clamp(ds, 0.15, 0.6), 0.07),
    light: hex(lh, clamp(ls, 0.1, 0.5), 0.9),
  };
}

/** Samples a downscaled copy of `image`, so any cover size costs the same. */
export function coverColors(image: ImageBitmap): CoverColors {
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_SIDE;
  canvas.height = SAMPLE_SIDE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return NEUTRAL_COLORS;
  ctx.drawImage(image, 0, 0, SAMPLE_SIDE, SAMPLE_SIDE);
  return paletteFromPixels(ctx.getImageData(0, 0, SAMPLE_SIDE, SAMPLE_SIDE).data);
}
