import { css, hslToRgb, mix, parseHex, rgbToHsl, rotateHue, type Rgb } from '../params/color';
import type { ColorValues } from '../layers/common';

const SIZE = 64;
const GRADIENT_STOPS = 9;

/** Per-layer color lookup table, rebuilt only when the colors or the hue rotation change. */
export class Palette {
  private readonly lut: string[] = new Array<string>(SIZE).fill('#ffffff');
  private key = '';
  private solid = false;

  update(p: ColorValues, time: number): void {
    const shift = p.hueSpeed === 0 ? 0 : (time * p.hueSpeed) % 360;
    const key = `${p.colorMode}|${p.color1}|${p.color2}|${shift.toFixed(1)}`;
    if (key === this.key) return;
    this.key = key;
    this.solid = p.colorMode === 'solid';

    const a = parseHex(p.color1);
    const b = parseHex(p.color2);
    const [h, s, l] = rgbToHsl(a);
    for (let i = 0; i < SIZE; i++) {
      const t = i / (SIZE - 1);
      let c: Rgb;
      if (p.colorMode === 'rainbow') {
        // Starts at color 1 and keeps its character, but never so dull the hues vanish.
        c = hslToRgb(h + shift + t * 360, Math.max(s, 0.55), Math.min(Math.max(l, 0.35), 0.75));
      } else {
        c = this.solid ? a : mix(a, b, t);
        if (shift !== 0) c = rotateHue(c, shift);
      }
      this.lut[i] = css(c);
    }
  }

  at(t: number): string {
    const i = Math.round((t <= 0 ? 0 : t >= 1 ? 1 : t) * (SIZE - 1));
    return this.lut[i];
  }

  /** Gradient along a line; `mirrored` runs 0→1 from the middle outwards. */
  linear(
    ctx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    mirrored = false,
  ): string | CanvasGradient {
    if (this.solid) return this.lut[0];
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i < GRADIENT_STOPS; i++) {
      const t = i / (GRADIENT_STOPS - 1);
      if (mirrored) {
        gradient.addColorStop(0.5 + t / 2, this.at(t));
        gradient.addColorStop(0.5 - t / 2, this.at(t));
      } else {
        gradient.addColorStop(t, this.at(t));
      }
    }
    return gradient;
  }

  /**
   * Gradient around a center; `mirrored` runs 0→1→0 so both halves match. Falls back to
   * the first color where conic gradients are missing.
   */
  conic(
    ctx: CanvasRenderingContext2D,
    startAngle: number,
    cx: number,
    cy: number,
    mirrored = false,
  ): string | CanvasGradient {
    if (this.solid || typeof ctx.createConicGradient !== 'function') return this.lut[0];
    const gradient = ctx.createConicGradient(startAngle, cx, cy);
    for (let i = 0; i < GRADIENT_STOPS; i++) {
      const t = i / (GRADIENT_STOPS - 1);
      if (mirrored) {
        gradient.addColorStop(t / 2, this.at(t));
        gradient.addColorStop(1 - t / 2, this.at(t));
      } else {
        gradient.addColorStop(t, this.at(t));
      }
    }
    return gradient;
  }
}
