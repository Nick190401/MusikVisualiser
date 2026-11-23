import { defineSchema } from '../params/schema';
import { commonSchema } from './common';
import { defineLayer } from './types';

const schema = defineSchema({
  size: {
    essential: true,
    kind: 'number',
    label: 'Größe',
    group: 'Bild',
    min: 2,
    max: 95,
    step: 0.5,
    default: 30,
    unit: '%',
    fixed: true,
  },
  shape: {
    essential: true,
    kind: 'select',
    label: 'Form',
    group: 'Bild',
    options: [
      { value: 'circle', label: 'Kreis' },
      { value: 'rounded', label: 'Abgerundet' },
      { value: 'original', label: 'Original' },
      { value: 'vinyl', label: 'Schallplatte' },
    ],
    default: 'circle',
    hint: 'Schallplatte zeigt das Bild als Etikett einer Platte; mit „Rotation“ dreht sie sich.',
  },
  corner: {
    kind: 'number',
    label: 'Eckenradius',
    group: 'Bild',
    min: 0,
    max: 50,
    step: 1,
    default: 12,
    unit: '%',
    showIf: { key: 'shape', values: ['rounded'] },
  },
  border: { kind: 'number', label: 'Rahmen', group: 'Bild', min: 0, max: 30, step: 0.5, default: 0, essential: true },
  borderColor: { kind: 'color', label: 'Rahmenfarbe', group: 'Bild', default: '#ffffff' },
  glow: { kind: 'number', label: 'Schein', group: 'Bild', min: 0, max: 80, step: 1, default: 0 },
  shadow: {
    kind: 'number',
    label: 'Schatten',
    group: 'Bild',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0,
    hint: 'Weicher Schatten darunter, hebt das Bild vom Hintergrund ab.',
  },
  bassPulse: {
    kind: 'number',
    label: 'Bass-Puls',
    group: 'Bewegung',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0.1,
  },
  spin: {
    kind: 'number',
    label: 'Rotation',
    group: 'Bewegung',
    min: -180,
    max: 180,
    step: 1,
    default: 0,
    unit: '°/s',
  },
  ...commonSchema,
});

/** A soft drop shadow that always falls downwards, whatever the rotation. */
function castShadow(ctx: CanvasRenderingContext2D, path: Path2D, unit: number, strength: number): void {
  const drop = 14 * unit * strength;
  ctx.save();
  ctx.shadowColor = `rgb(0 0 0 / ${(0.65 * strength).toFixed(3)})`;
  ctx.shadowBlur = 48 * unit * strength;
  // Shadow offsets ignore the transform, so they are given in screen space.
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = drop;
  ctx.fillStyle = '#000000';
  ctx.fill(path);
  ctx.restore();
}

/**
 * A spinning record with the image as its label. Grooves and the label turn with `angle`;
 * the sheen stays put like a reflection of a fixed light.
 */
function drawRecord(
  ctx: CanvasRenderingContext2D,
  view: { cx: number; cy: number; unit: number },
  image: ImageBitmap,
  box: number,
  angle: number,
  shadow: number,
  border: number,
  borderColor: string,
): void {
  const radius = box / 2;
  const disc = new Path2D();
  disc.arc(0, 0, radius, 0, 2 * Math.PI);
  ctx.save();
  ctx.translate(view.cx, view.cy);
  if (shadow > 0) castShadow(ctx, disc, view.unit, shadow);
  ctx.fillStyle = '#0c0c0e';
  ctx.fill(disc);

  ctx.rotate(angle);
  ctx.lineWidth = Math.max(0.5, radius * 0.004);
  for (let r = radius * 0.4; r < radius * 0.97; r += radius * 0.018) {
    ctx.strokeStyle = `rgb(255 255 255 / ${(0.03 + 0.03 * Math.sin(r * 0.9)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 2 * Math.PI);
    ctx.stroke();
  }
  const label = radius * 0.36;
  const side = Math.min(image.width, image.height);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, label, 0, 2 * Math.PI);
  ctx.clip();
  ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, -label, -label, 2 * label, 2 * label);
  ctx.restore();
  ctx.rotate(-angle);

  const sheen = ctx.createConicGradient(-Math.PI / 4, 0, 0);
  for (const offset of [0, 0.5]) {
    sheen.addColorStop(offset, 'rgb(255 255 255 / 0)');
    sheen.addColorStop(offset + 0.06, 'rgb(255 255 255 / 0.13)');
    sheen.addColorStop(offset + 0.14, 'rgb(255 255 255 / 0)');
  }
  sheen.addColorStop(1, 'rgb(255 255 255 / 0)');
  ctx.fillStyle = sheen;
  ctx.fill(disc);

  ctx.fillStyle = '#050505';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.5, radius * 0.022), 0, 2 * Math.PI);
  ctx.fill();
  if (border > 0) {
    ctx.lineWidth = border * view.unit;
    ctx.strokeStyle = borderColor;
    ctx.stroke(disc);
  }
  ctx.restore();
}

export const imageLayer = defineLayer({
  type: 'image',
  label: 'Bild / Logo',
  schema,
  usesImage: true,
  create() {
    let angle = 0;
    return {
      draw({ ctx, frame, view, dt, image }, p) {
        angle = (angle + ((p.spin * Math.PI) / 180) * dt) % (2 * Math.PI);
        if (!image) return;
        const min = Math.min(view.width, view.height);
        const box = (p.size / 100) * min * (1 + p.bassPulse * frame.bass * 0.5);
        if (p.shape === 'vinyl') {
          drawRecord(ctx, view, image, box, angle, p.shadow, p.border, p.borderColor);
          return;
        }
        const iw = image.width;
        const ih = image.height;
        // Circles crop the image to a square; other shapes keep its aspect ratio.
        let w = box;
        let h = box;
        let sx = 0;
        let sy = 0;
        let sw = iw;
        let sh = ih;
        if (p.shape === 'circle') {
          const side = Math.min(iw, ih);
          sx = (iw - side) / 2;
          sy = (ih - side) / 2;
          sw = side;
          sh = side;
        } else if (iw > ih) h = (box * ih) / iw;
        else w = (box * iw) / ih;

        const path = new Path2D();
        if (p.shape === 'circle') path.arc(0, 0, box / 2, 0, 2 * Math.PI);
        else if (p.shape === 'rounded') path.roundRect(-w / 2, -h / 2, w, h, (Math.min(w, h) * p.corner) / 100);
        else path.rect(-w / 2, -h / 2, w, h);

        ctx.save();
        ctx.translate(view.cx, view.cy);
        if (angle !== 0) ctx.rotate(angle);
        if (p.shadow > 0) castShadow(ctx, path, view.unit, p.shadow);
        if (p.glow > 0) {
          ctx.shadowBlur = p.glow * view.unit;
          ctx.shadowColor = p.borderColor;
          ctx.fillStyle = p.borderColor;
          ctx.fill(path);
          ctx.shadowBlur = 0;
        }
        ctx.save();
        ctx.clip(path);
        ctx.drawImage(image, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
        ctx.restore();
        if (p.border > 0) {
          ctx.lineWidth = p.border * view.unit;
          ctx.strokeStyle = p.borderColor;
          ctx.stroke(path);
        }
        ctx.restore();
      },
    };
  },
});
