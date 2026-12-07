import { splitWords, sungWords, type TimedLine } from '../lyrics/text';
import { defineSchema } from '../params/schema';
import { commonSchema } from './common';
import { FONTS, FONT_OPTIONS } from './text';
import { defineLayer } from './types';

const FADE = 0.25;
// After a line is sung it stays this long before fading, unless the next one comes first.
const HOLD = 2;

const schema = defineSchema({
  style: {
    essential: true,
    kind: 'select',
    label: 'Darstellung',
    group: 'Songtext',
    options: [
      { value: 'karaoke', label: 'Karaoke' },
      { value: 'pair', label: 'Zwei Zeilen' },
      { value: 'scroll', label: 'Rollen' },
    ],
    default: 'pair',
    hint: 'Karaoke zeigt die aktuelle Zeile, Zwei Zeilen auch die nächste, Rollen mehrere Zeilen.',
  },
  font: { essential: true, kind: 'select', label: 'Schrift', group: 'Songtext', options: FONT_OPTIONS, default: 'sans' },
  weight: {
    kind: 'select',
    label: 'Stärke',
    group: 'Songtext',
    options: [
      { value: '400', label: 'Normal' },
      { value: '600', label: 'Halbfett' },
      { value: '800', label: 'Fett' },
    ],
    default: '800',
  },
  size: { essential: true, kind: 'number', label: 'Schriftgröße', group: 'Songtext', min: 1, max: 15, step: 0.1, default: 4.5, unit: '%', fixed: true },
  width: { kind: 'number', label: 'Zeilenbreite', group: 'Songtext', min: 30, max: 100, step: 1, default: 86, unit: '%', fixed: true },
  uppercase: { kind: 'boolean', label: 'Großbuchstaben', group: 'Songtext', default: false },
  fill: {
    essential: true,
    kind: 'boolean',
    label: 'Mitlaufende Füllung',
    group: 'Songtext',
    default: true,
    hint: 'Färbt die Zeile so ein, wie sie gesungen wird.',
  },
  lead: {
    kind: 'number',
    label: 'Vorlauf',
    group: 'Songtext',
    min: 0,
    max: 1.5,
    step: 0.05,
    default: 0.2,
    unit: 's',
    hint: 'Zeigt jede Zeile etwas früher, damit man mitlesen kann.',
  },
  color1: { kind: 'color', label: 'Gesungen', group: 'Farbe', default: '#ffffff', essential: true },
  color2: { kind: 'color', label: 'Noch nicht gesungen', group: 'Farbe', default: '#9ca3af', essential: true },
  dim: { kind: 'number', label: 'Andere Zeilen', group: 'Farbe', min: 0, max: 1, step: 0.05, default: 0.45 },
  glow: { kind: 'number', label: 'Leuchten', group: 'Farbe', min: 0, max: 60, step: 1, default: 12 },
  outline: { kind: 'number', label: 'Kontur', group: 'Farbe', min: 0, max: 12, step: 0.5, default: 0 },
  outlineColor: { kind: 'color', label: 'Konturfarbe', group: 'Farbe', default: '#000000' },
  ...commonSchema,
  y: { ...commonSchema.y, default: -30 },
  overlay: { ...commonSchema.overlay, default: true },
});

interface Style {
  readonly ctx: CanvasRenderingContext2D;
  /** CSS font with a {px} placeholder for the size. */
  readonly font: string;
  readonly px: number;
  readonly maxWidth: number;
  /** Outline width in pixels; 0 = none (a canvas ignores a line width of 0). */
  readonly outline: number;
  /** Glow radius in pixels around sung text only; unsung text stays crisp. */
  readonly glow: number;
}

/** Splits words into rows no wider than `maxWidth`. */
function wrap(ctx: CanvasRenderingContext2D, words: readonly string[], maxWidth: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  for (const word of words) {
    if (row.length > 0 && ctx.measureText([...row, word].join(' ')).width > maxWidth) {
      rows.push(row);
      row = [word];
    } else {
      row.push(word);
    }
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

/**
 * Draws one lyric line, wrapped to rows, centred on `y` (or starting at `y` with `fromTop`).
 * `progress` counts the sung words (2.5 = two and a half): that part is drawn in `sung`, cut
 * at the exact spot in the word, and the rest in `unsung`; null draws all of it in `unsung`.
 * Returns the block height.
 */
function drawLine(
  style: Style,
  text: string,
  y: number,
  scale: number,
  progress: number | null,
  sung: string,
  unsung: string,
  fromTop = false,
): number {
  const { ctx } = style;
  const px = style.px * scale;
  ctx.font = style.font.replace('{px}', px.toFixed(1));
  const rows = wrap(ctx, splitWords(text), style.maxWidth);
  const leading = px * 1.25;
  const height = rows.length * leading;
  const top = fromTop ? y : y - height / 2;
  let before = 0;
  rows.forEach((words, index) => {
    const row = words.join(' ');
    const rowY = top + leading * (index + 0.5);
    const width = ctx.measureText(row).width;
    if (style.outline > 0) ctx.strokeText(row, 0, rowY);
    const done = progress === null ? 0 : Math.min(words.length, Math.max(0, progress - before));
    before += words.length;
    if (progress !== null && done >= words.length) {
      ctx.shadowBlur = style.glow;
      ctx.fillStyle = sung;
      ctx.fillText(row, 0, rowY);
      return;
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = unsung;
    ctx.fillText(row, 0, rowY);
    if (done > 0) {
      const whole = Math.floor(done);
      const lit = ctx.measureText(words.slice(0, whole).join(' ') + (whole > 0 ? ' ' : '')).width + (done - whole) * ctx.measureText(words[whole]).width;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-width / 2, rowY - leading, lit, leading * 2);
      ctx.clip();
      ctx.shadowBlur = style.glow;
      ctx.fillStyle = sung;
      ctx.fillText(row, 0, rowY);
      ctx.restore();
    }
  });
  return height;
}

/** Index of the line being sung at `t` (shown `lead` seconds early), or -1 before the first. */
export function currentLine(lines: readonly TimedLine[], t: number, lead: number): number {
  let found = -1;
  for (let i = 0; i < lines.length; i++) {
    const start = lines[i].start;
    if (start !== null && start - lead <= t) found = i;
  }
  return found;
}

/** Visibility of line `i` at `t`: fades in at its (early) start and out after it is sung. */
function visibility(lines: readonly TimedLine[], i: number, t: number, lead: number): number {
  const start = (lines[i].start as number) - lead;
  const next = lines[i + 1]?.start ?? null;
  const sung = lines[i].end ?? start + 3;
  const until = Math.min(next !== null ? next - lead : Number.POSITIVE_INFINITY, sung + HOLD);
  const fadeIn = Math.min(1, (t - start) / FADE);
  const fadeOut = Math.min(1, (until - t) / FADE);
  return Math.max(0, Math.min(fadeIn, fadeOut));
}

export const lyricsLayer = defineLayer({
  type: 'lyrics',
  label: 'Songtext',
  schema,
  create() {
    return {
      // Stateless on purpose: everything follows from the track position, so seeking, the
      // export warm-up and the loop replay all show the right line.
      draw({ ctx, view, trackTime, lyrics, alpha }, p) {
        if (!lyrics || lyrics.length === 0 || trackTime === null) return;
        const t = trackTime;
        const index = currentLine(lyrics, t, p.lead);
        const min = Math.min(view.width, view.height);
        const style: Style = {
          ctx,
          font: `${p.weight} {px}px ${FONTS[p.font]}`,
          px: (p.size / 100) * min,
          maxWidth: (view.width * p.width) / 100,
          outline: p.outline * view.unit,
          glow: p.glow * view.unit,
        };
        const text = (i: number) => (p.uppercase ? lyrics[i].text.toLocaleUpperCase('de-DE') : lyrics[i].text);

        ctx.save();
        ctx.translate(view.cx, view.cy);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        if (style.outline > 0) ctx.lineWidth = style.outline;
        ctx.strokeStyle = p.outlineColor;
        ctx.shadowColor = p.color1;
        const sungOf = (i: number) => (p.fill ? sungWords(lyrics[i], t, lyrics[i + 1]?.start ?? null) : Number.POSITIVE_INFINITY);

        if (p.style === 'scroll') {
          // The block glides up as the next line starts.
          const gap = style.px * 2.1;
          const focus = Math.max(0, index);
          const nextStart = lyrics[focus + 1]?.start ?? null;
          const glide = nextStart === null ? 0 : Math.min(1, Math.max(0, (t - (nextStart - p.lead - 0.3)) / 0.3));
          for (let i = focus - 1; i <= focus + 3; i++) {
            if (i < 0 || i >= lyrics.length || lyrics[i].start === null) continue;
            const offset = (i - focus - glide) * gap;
            const active = i === index;
            ctx.globalAlpha = alpha * (active ? 1 : p.dim) * Math.max(0, 1 - Math.abs(offset) / (gap * 3.2));
            drawLine(style, text(i), offset, active ? 1 : 0.8, active ? sungOf(i) : i < index ? Number.POSITIVE_INFINITY : null, p.color1, p.color2);
          }
        } else if (index >= 0) {
          const shown = visibility(lyrics, index, t, p.lead);
          if (shown > 0) {
            ctx.globalAlpha = alpha * shown;
            const height = drawLine(style, text(index), 0, 1, sungOf(index), p.color1, p.color2);
            const next = index + 1;
            if (p.style === 'pair' && next < lyrics.length && lyrics[next].start !== null) {
              ctx.globalAlpha = alpha * shown * p.dim;
              drawLine(style, text(next), height / 2 + style.px * 0.35, 0.75, null, p.color1, p.color2, true);
            }
          }
        } else if (p.style === 'pair' && lyrics[0].start !== null && (lyrics[0].start as number) - t < 3) {
          // Before the first line: announce it.
          ctx.globalAlpha = alpha * p.dim * Math.min(1, (3 - ((lyrics[0].start as number) - t)) / FADE);
          drawLine(style, text(0), 0, 0.75, null, p.color1, p.color2);
        }
        ctx.restore();
      },
    };
  },
});
