import type { AudioFrame } from '../audio/analysis';
import type { CommonValues } from '../layers/common';
import { layerTypes } from '../layers/registry';
import type { LayerParams, LayerRenderer, Viewport } from '../layers/types';
import type { LayerConfig, Scene } from '../scene/scene';
import type { BackgroundSettings, EffectsSettings } from './schemas';

const BLOOM_SCALE = 0.25;
// WCAG 2.3.1: no more than three flashes in any one-second period.
const FLASH_MIN_INTERVAL = 0.35;
const MAX_FLASH_ALPHA = 0.45;
const SHAKE_DISTANCE = 18;

/** Runtime assets shared by the preview and export renderers; never part of presets. */
export interface RenderAssets {
  /** Images of image layers, by layer id. */
  readonly images: ReadonlyMap<string, ImageBitmap>;
  background: ImageBitmap | null;
  /** Title of the current track for text placeholders. */
  title: string;
}

interface Surface {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
}

function createSurface(canvas = document.createElement('canvas'), highPrecision = false): Surface {
  // Trails fade by repeated multiplication; with 8-bit channels faint values round back up
  // and leave ghosts, so the layer buffers use half floats where the browser offers them.
  const settings = highPrecision ? ({ colorType: 'float16' } as CanvasRenderingContext2DSettings) : undefined;
  const ctx = canvas.getContext('2d', settings);
  if (!ctx) throw new Error('Canvas 2D is not available');
  return { canvas, ctx };
}

function supportsCanvasFilter(): boolean {
  const { ctx } = createSurface();
  if (typeof ctx.filter !== 'string') return false;
  ctx.filter = 'blur(2px)';
  return ctx.filter === 'blur(2px)';
}

/**
 * Frame pipeline: background on the visible canvas, layers on a transparent buffer (which
 * keeps trails and glow off the background), then glow, beat effects and vignette.
 */
export class Renderer {
  /** Disables shake and flash, which are decorative and can be hard to watch. */
  reducedMotion = false;

  private readonly main: Surface;
  private layers: Surface;
  private spare: Surface;
  private readonly bloom: Surface;
  private readonly filterSupported = supportsCanvasFilter();
  private readonly instances = new Map<string, { type: string; renderer: LayerRenderer<LayerParams> }>();
  private view: Viewport = { width: 1, height: 1, cx: 0.5, cy: 0.5, unit: 0.001 };
  private blurred: { source: ImageBitmap; blur: number; canvas: HTMLCanvasElement } | null = null;
  private vignette: { key: string; gradient: CanvasGradient } | null = null;
  private flashAlpha = 0;
  private lastFlash = Number.NEGATIVE_INFINITY;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly assets: RenderAssets,
  ) {
    this.main = createSurface(canvas);
    this.layers = createSurface(undefined, true);
    this.spare = createSurface(undefined, true);
    this.bloom = createSurface();
  }

  get canvas(): HTMLCanvasElement {
    return this.main.canvas;
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (this.main.canvas.width === w && this.main.canvas.height === h) return;
    for (const surface of [this.main, this.layers, this.spare]) {
      surface.canvas.width = w;
      surface.canvas.height = h;
    }
    this.bloom.canvas.width = Math.max(1, Math.round(w * BLOOM_SCALE));
    this.bloom.canvas.height = Math.max(1, Math.round(h * BLOOM_SCALE));
    this.view = { width: w, height: h, cx: w / 2, cy: h / 2, unit: Math.min(w, h) / 1000 };
    this.vignette = null;
  }

  /** Drops trail history, e.g. when a different scene is loaded. */
  clearTrails(): void {
    for (const { canvas, ctx } of [this.layers, this.spare]) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  render(scene: Scene, frame: AudioFrame, time: number, dt: number): void {
    const { ctx } = this.main;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.drawBackground(scene.background, frame);
    this.prepareLayerBuffer(scene.effects, dt);
    this.drawLayers(scene, frame, time, dt);
    this.applySymmetry(scene.effects, time);
    this.composite(scene.effects, frame);
    // Overlay layers skip trails, symmetry and glow, so titles and logos stay readable.
    for (const layer of scene.layers) {
      if (layer.enabled && (layer.params as unknown as CommonValues).overlay) this.drawLayer(ctx, layer, frame, time, dt);
    }
    this.drawFlash(scene.effects, frame, time, dt);
    this.drawVignette(scene.effects.vignette);
  }

  private drawBackground(bg: BackgroundSettings, frame: AudioFrame): void {
    const { ctx } = this.main;
    const { width: w, height: h } = this.view;
    if (bg.mode === 'image' && this.assets.background) {
      this.drawImageBackground(bg, frame);
    } else if (bg.mode === 'linear') {
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, bg.color1);
      gradient.addColorStop(1, bg.color2);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    } else if (bg.mode === 'radial') {
      const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
      gradient.addColorStop(0, bg.color1);
      gradient.addColorStop(1, bg.color2);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = bg.color1;
      ctx.fillRect(0, 0, w, h);
    }
    if (bg.pulse > 0 && frame.bass > 0) {
      ctx.globalAlpha = Math.min(1, bg.pulse * frame.bass * frame.bass);
      ctx.fillStyle = bg.pulseColor;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  private drawImageBackground(bg: BackgroundSettings, frame: AudioFrame): void {
    const { ctx } = this.main;
    const { width: w, height: h } = this.view;
    const image = this.blurredImage(this.assets.background as ImageBitmap, bg.imageBlur);
    const fit = bg.imageFit === 'contain' ? Math.min(w / image.width, h / image.height) : Math.max(w / image.width, h / image.height);
    const scale = fit * (1 + bg.imageZoom * frame.beatPulse);
    const dw = image.width * scale;
    const dh = image.height * scale;
    ctx.fillStyle = bg.color1;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
    if (bg.imageDim > 0) {
      ctx.globalAlpha = bg.imageDim;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  private blurredImage(source: ImageBitmap, blur: number): ImageBitmap | HTMLCanvasElement {
    if (blur <= 0 || !this.filterSupported) return source;
    if (this.blurred?.source === source && this.blurred.blur === blur) return this.blurred.canvas;
    const { canvas, ctx } = createSurface();
    canvas.width = source.width;
    canvas.height = source.height;
    const radius = (blur * Math.max(source.width, source.height)) / 1000;
    ctx.filter = `blur(${radius.toFixed(1)}px)`;
    // Overscan so the blur does not pull transparent edges into the picture.
    const m = radius * 2;
    ctx.drawImage(source, -m, -m, source.width + 2 * m, source.height + 2 * m);
    this.blurred = { source, blur, canvas };
    return canvas;
  }

  private prepareLayerBuffer(fx: EffectsSettings, dt: number): void {
    const { width, height, cx, cy } = this.view;
    if (fx.trails <= 0) {
      this.layers.ctx.clearRect(0, 0, width, height);
      return;
    }
    // Feedback: last frame's layers, faded (and optionally zoomed/rotated), become the
    // starting point of this frame. Exponents keep the look independent of frame rate.
    const target = this.spare.ctx;
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.clearRect(0, 0, width, height);
    target.globalAlpha = fx.trails ** (dt * 60);
    if (fx.zoom !== 0 || fx.spin !== 0) {
      const zoom = (1 + fx.zoom * 0.025) ** (dt * 60);
      target.translate(cx, cy);
      target.rotate(((fx.spin * Math.PI) / 180) * dt);
      target.scale(zoom, zoom);
      target.translate(-cx, -cy);
    }
    target.drawImage(this.layers.canvas, 0, 0);
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.globalAlpha = 1;
    [this.layers, this.spare] = [this.spare, this.layers];
  }

  private drawLayers(scene: Scene, frame: AudioFrame, time: number, dt: number): void {
    const present = new Set<string>();
    for (const layer of scene.layers) {
      present.add(layer.id);
      if (layer.enabled && !(layer.params as unknown as CommonValues).overlay) {
        this.drawLayer(this.layers.ctx, layer, frame, time, dt);
      }
    }
    for (const id of this.instances.keys()) if (!present.has(id)) this.instances.delete(id);
  }

  /** Draws one layer with its opacity, blend mode, placement and motion. */
  private drawLayer(ctx: CanvasRenderingContext2D, layer: LayerConfig, frame: AudioFrame, time: number, dt: number): void {
    const definition = layerTypes.get(layer.type);
    if (!definition) return;
    let instance = this.instances.get(layer.id);
    if (!instance || instance.type !== layer.type) {
      instance = { type: layer.type, renderer: definition.create() };
      this.instances.set(layer.id, instance);
    }
    // Every layer schema includes commonSchema, so these values are always present.
    const p = layer.params as unknown as CommonValues;
    if (p.opacity <= 0) return;
    const view = this.view;
    const min = Math.min(view.width, view.height);
    let x = view.cx + (p.x / 100) * view.width;
    let y = view.cy - (p.y / 100) * view.height;
    if (p.motionOrbit > 0) {
      const a = ((p.motionOrbitSpeed * Math.PI) / 180) * time;
      x += Math.cos(a) * (p.motionOrbit / 100) * min;
      y += Math.sin(a) * (p.motionOrbit / 100) * min;
    }
    if (p.motionSway > 0) {
      // Incommensurate sines: smooth drift that never visibly repeats.
      const s = time * p.motionSwaySpeed * 2;
      const amount = (p.motionSway / 100) * min;
      x += ((Math.sin(s + 0.3) + 0.6 * Math.sin(s * 2.31 + 1.7) + 0.3 * Math.sin(s * 4.13 + 4.2)) / 1.9) * amount;
      y += ((Math.sin(s * 1.17 + 2.1) + 0.6 * Math.sin(s * 2.07 + 0.4) + 0.3 * Math.sin(s * 3.71 + 5.3)) / 1.9) * amount;
    }
    const rotation = (p.rotation + ((p.motionSpin * time) % 360)) * (Math.PI / 180);
    const scale = p.scale * (1 + p.beatScale * frame.beatPulse) * (1 + p.bassScale * frame.bass);
    ctx.save();
    try {
      ctx.globalAlpha = p.opacity;
      ctx.globalCompositeOperation = p.blend;
      ctx.translate(x, y);
      if (rotation !== 0) ctx.rotate(rotation);
      if (scale !== 1) ctx.scale(scale, scale);
      ctx.translate(-view.cx, -view.cy);
      instance.renderer.draw(
        {
          ctx,
          frame,
          view,
          time,
          dt,
          alpha: p.opacity,
          image: this.assets.images.get(layer.id) ?? null,
          title: this.assets.title,
        },
        layer.params,
      );
    } finally {
      ctx.restore();
    }
  }

  /**
   * Kaleidoscope: one wedge of the layer buffer is repeated around the center, every other
   * copy mirrored. Wedges overlap slightly so anti-aliased clip edges leave no seams.
   */
  private applySymmetry(fx: EffectsSettings, time: number): void {
    const segments = Math.round(fx.segments);
    if (segments < 2) return;
    const { width, height, cx, cy } = this.view;
    const target = this.spare.ctx;
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.globalAlpha = 1;
    target.globalCompositeOperation = 'source-over';
    target.clearRect(0, 0, width, height);
    const wedge = (2 * Math.PI) / segments;
    const overlap = Math.min(0.02, wedge * 0.05);
    const radius = Math.hypot(width, height);
    const base = (fx.symmetryAngle * Math.PI) / 180;
    const sampling = (((fx.symmetrySpin * time) % 360) * Math.PI) / 180;
    for (let i = 0; i < segments; i++) {
      target.save();
      target.translate(cx, cy);
      target.rotate(base);
      if (fx.symmetryMirror && i % 2 === 1) {
        target.rotate((i + 1) * wedge);
        target.scale(1, -1);
      } else {
        target.rotate(i * wedge);
      }
      target.beginPath();
      target.moveTo(0, 0);
      target.arc(0, 0, radius, -overlap, wedge + overlap);
      target.closePath();
      target.clip();
      target.rotate(sampling);
      target.drawImage(this.layers.canvas, -cx, -cy);
      target.restore();
    }
    [this.layers, this.spare] = [this.spare, this.layers];
  }

  private composite(fx: EffectsSettings, frame: AudioFrame): void {
    const { ctx } = this.main;
    const { width: w, height: h, unit } = this.view;
    let dx = 0;
    let dy = 0;
    if (fx.shake > 0 && !this.reducedMotion && frame.beatPulse > 0.02) {
      const distance = fx.shake * frame.beatPulse * SHAKE_DISTANCE * unit;
      dx = (Math.random() * 2 - 1) * distance;
      dy = (Math.random() * 2 - 1) * distance;
    }
    ctx.drawImage(this.layers.canvas, dx, dy);

    if (fx.bloom > 0) {
      const bloom = this.bloom;
      bloom.ctx.clearRect(0, 0, bloom.canvas.width, bloom.canvas.height);
      if (this.filterSupported) {
        bloom.ctx.filter = `blur(${(fx.bloomRadius * unit * BLOOM_SCALE).toFixed(2)}px)`;
      }
      // Downscaling alone already softens; the filter adds real blur where supported.
      bloom.ctx.drawImage(this.layers.canvas, 0, 0, bloom.canvas.width, bloom.canvas.height);
      if (this.filterSupported) bloom.ctx.filter = 'none';
      ctx.globalCompositeOperation = 'lighter';
      for (let strength = fx.bloom; strength > 0; strength -= 1) {
        ctx.globalAlpha = Math.min(1, strength);
        ctx.drawImage(bloom.canvas, dx, dy, w, h);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  private drawFlash(fx: EffectsSettings, frame: AudioFrame, time: number, dt: number): void {
    const { ctx } = this.main;
    const { width: w, height: h } = this.view;
    this.flashAlpha *= Math.exp(-dt / 0.09);
    if (
      fx.flash > 0 &&
      !this.reducedMotion &&
      frame.beat &&
      time - this.lastFlash >= FLASH_MIN_INTERVAL
    ) {
      this.lastFlash = time;
      this.flashAlpha = fx.flash * MAX_FLASH_ALPHA;
    }
    if (this.flashAlpha > 0.004 && !this.reducedMotion) {
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  private drawVignette(strength: number): void {
    if (strength <= 0) return;
    const { ctx } = this.main;
    const { width: w, height: h } = this.view;
    const key = `${w}x${h}`;
    if (this.vignette?.key !== key) {
      const gradient = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) / 2);
      gradient.addColorStop(0, 'rgb(0 0 0 / 0)');
      gradient.addColorStop(1, 'rgb(0 0 0 / 1)');
      this.vignette = { key, gradient };
    }
    ctx.globalAlpha = strength;
    ctx.fillStyle = this.vignette.gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
}
