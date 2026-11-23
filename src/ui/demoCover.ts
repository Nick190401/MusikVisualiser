const SIDE = 480;

let demo: Promise<ImageBitmap> | null = null;

/**
 * Generated stand-in artwork for the template previews before a cover is chosen. It is
 * only ever drawn into thumbnails, never into the preview or an export.
 */
export function demoCover(): Promise<ImageBitmap> {
  demo ??= draw();
  return demo;
}

function draw(): Promise<ImageBitmap> {
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Canvas 2D is not available'));
  const sky = ctx.createLinearGradient(0, 0, 0, SIDE);
  sky.addColorStop(0, '#1b0b3a');
  sky.addColorStop(0.55, '#6d1b7b');
  sky.addColorStop(1, '#f0545c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, SIDE, SIDE);

  // A striped sun over a dark horizon.
  const cx = SIDE / 2;
  const cy = SIDE * 0.56;
  const r = SIDE * 0.27;
  const sun = ctx.createLinearGradient(0, cy - r, 0, cy + r);
  sun.addColorStop(0, '#ffd36e');
  sun.addColorStop(1, '#ff4f8b');
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 2 * Math.PI);
  ctx.clip();
  ctx.fillStyle = sun;
  ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  ctx.fillStyle = '#6d1b7b';
  for (let i = 0; i < 6; i++) {
    const y = cy + r * 0.1 + i * r * 0.16;
    ctx.fillRect(cx - r, y, 2 * r, r * 0.03 + i * r * 0.012);
  }
  ctx.restore();
  ctx.fillStyle = '#12061f';
  ctx.fillRect(0, SIDE * 0.78, SIDE, SIDE * 0.22);
  ctx.strokeStyle = 'rgb(255 120 200 / 0.55)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 6; i++) {
    const y = SIDE * 0.78 + (i * i * SIDE * 0.22) / 36;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(SIDE, y);
    ctx.stroke();
  }
  return createImageBitmap(canvas);
}
