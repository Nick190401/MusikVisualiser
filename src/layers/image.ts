import { defineSchema } from '../params/schema';
import { commonSchema } from './common';
import { defineLayer } from './types';

const schema = defineSchema({
  size: {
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
    kind: 'select',
    label: 'Form',
    group: 'Bild',
    options: [
      { value: 'circle', label: 'Kreis' },
      { value: 'rounded', label: 'Abgerundet' },
      { value: 'original', label: 'Original' },
    ],
    default: 'circle',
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
  border: { kind: 'number', label: 'Rahmen', group: 'Bild', min: 0, max: 30, step: 0.5, default: 0 },
  borderColor: { kind: 'color', label: 'Rahmenfarbe', group: 'Bild', default: '#ffffff' },
  glow: { kind: 'number', label: 'Schein', group: 'Bild', min: 0, max: 80, step: 1, default: 0 },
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
