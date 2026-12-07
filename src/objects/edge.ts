import type { Box, PictureObject } from './detect';

// Outline sprites are built at this multiple of the detection size (at most this large), which
// keeps the line smooth in a 4K export while the one-time work stays small.
const EDGE_SCALE = 2;
const MAX_SIDE = 1280;
// Neighbouring masks rarely touch: a few pixels (of the detection size) stay unassigned between them.
const MASK_GAP = 10;

/** A white outline along an object's edge and its soft glow, both covering the object's `glowBox`. */
export interface Outline {
  readonly line: HTMLCanvasElement;
  readonly glow: HTMLCanvasElement;
}

const outlines = new WeakMap<PictureObject, { width: number; outline: Outline }>();

// Eight directions, for growing a neighbour's shape a little before cutting it out of a line.
const AROUND: readonly [number, number][] = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);

/**
 * Offsets on rings out to `radius`, neighbours at most a pixel apart, so that copies of a
 * shape shifted along them grow or shrink it by `radius` without gaps.
 */
export function ringOffsets(radius: number): [number, number][] {
  const offsets: [number, number][] = [];
  for (let r = radius; r >= 0.5; r /= 2) {
    const steps = Math.max(8, Math.ceil(2 * Math.PI * r));
    for (let i = 0; i < steps; i++) {
      const angle = (2 * Math.PI * i) / steps;
      offsets.push([r * Math.cos(angle), r * Math.sin(angle)]);
    }
  }
  return offsets;
}

/** Where `inner` lies inside `outer`, both as fractions of the picture, in pixels of a `w`×`h` canvas over `outer`. */
export function placeWithin(inner: Box, outer: Box, w: number, h: number): { x: number; y: number; w: number; h: number } {
  return {
    x: ((inner.x - outer.x) / outer.w) * w,
    y: ((inner.y - outer.y) / outer.h) * h,
    w: (inner.w / outer.w) * w,
    h: (inner.h / outer.h) * h,
  };
}

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = Math.max(1, Math.round(width));
  element.height = Math.max(1, Math.round(height));
  const ctx = element.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  return [element, ctx];
}

/**
 * The objects whose outline wins where they border `objects[index]` (largest first, as found):
 * things win over areas, otherwise the smaller one. So two neighbours never draw two lines side
 * by side, and an area draws none around the things in it.
 */
export function outranking<T extends { readonly thing: boolean }>(objects: readonly T[], index: number): T[] {
  const own = objects[index];
  return objects.filter((other, i) => i !== index && (other.thing !== own.thing ? other.thing : i > index));
}

/**
 * The outline of an object for a line width in pixels of the detection size, built on first
 * use and kept until the width changes. The line straddles the edge: the shape grown by half
 * the width minus the shape shrunk by half of it. Where the object runs out of the picture
 * there is no line, only where it ends inside, and where it borders one of the `winners` (see
 * `outranking()`; always the same ones for an object) the line is theirs.
 */
export function objectOutline(object: PictureObject, width: number, winners: readonly PictureObject[] = []): Outline {
  const cached = outlines.get(object);
  if (cached?.width === width) return cached.outline;
  const { matte, box, glowBox } = object;
  const fullW = (matte.width * glowBox.w) / box.w;
  const fullH = (matte.height * glowBox.h) / box.h;
  const scale = Math.min(EDGE_SCALE, MAX_SIDE / Math.max(fullW, fullH));
  const [line, lineCtx] = canvas(fullW * scale, fullH * scale);
  const shape = placeWithin(box, glowBox, line.width, line.height);
  const half = Math.max(0.5, (width * scale) / 2);
  const offsets = ringOffsets(half);
  const draw = (target: CanvasRenderingContext2D, dx = 0, dy = 0) => target.drawImage(matte, shape.x + dx, shape.y + dy, shape.w, shape.h);

  // Grown: the shape stamped along the rings.
  draw(lineCtx);
  for (const [dx, dy] of offsets) draw(lineCtx, dx, dy);
  // Shrunk: what all shifted copies have in common.
  const [inner, innerCtx] = canvas(line.width, line.height);
  draw(innerCtx);
  innerCtx.globalCompositeOperation = 'destination-in';
  for (const [dx, dy] of offsets) draw(innerCtx, dx, dy);
  lineCtx.globalCompositeOperation = 'destination-out';
  lineCtx.drawImage(inner, 0, 0);
  const reach = half + MASK_GAP * scale;
  for (const other of winners) {
    const at = placeWithin(other.box, glowBox, line.width, line.height);
    if (at.x > line.width + reach || at.y > line.height + reach || at.x + at.w < -reach || at.y + at.h < -reach) continue;
    lineCtx.drawImage(other.matte, at.x, at.y, at.w, at.h);
    for (const distance of [reach / 2, reach]) {
      for (const [dx, dy] of AROUND) lineCtx.drawImage(other.matte, at.x + dx * distance, at.y + dy * distance, at.w, at.h);
    }
  }

  // No line along the picture's border, where the object only leaves the frame.
  const picture = placeWithin({ x: 0, y: 0, w: 1, h: 1 }, glowBox, line.width, line.height);
  const band = 2 * half;
  lineCtx.globalCompositeOperation = 'source-over';
  lineCtx.clearRect(0, 0, line.width, picture.y + band);
  lineCtx.clearRect(0, picture.y + picture.h - band, line.width, line.height);
  lineCtx.clearRect(0, 0, picture.x + band, line.height);
  lineCtx.clearRect(picture.x + picture.w - band, 0, line.width, line.height);

  // The glow: the line shrunk a lot and blown up again, which blurs it in any browser.
  const shrink = Math.max(4, 3 * half);
  const [tiny, tinyCtx] = canvas(line.width / shrink, line.height / shrink);
  tinyCtx.drawImage(line, 0, 0, tiny.width, tiny.height);
  const [glow, glowCtx] = canvas(line.width / 2, line.height / 2);
  glowCtx.imageSmoothingQuality = 'high';
  glowCtx.drawImage(tiny, 0, 0, glow.width, glow.height);

  const outline = { line, glow };
  outlines.set(object, { width, outline });
  return outline;
}
