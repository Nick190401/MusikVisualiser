import type { AudioFrame } from '../audio/analysis';
import type { CommonValues } from '../layers/common';
import { layerTypes } from '../layers/registry';
import type { LayerParams, LayerRenderer, Viewport } from '../layers/types';
import { css, hslToRgb, mix, parseHex, type Rgb } from '../params/color';
import type { TimedLine } from '../lyrics/text';
import { selectObjects, type LitObject } from '../objects/choices';
import type { Box, PictureObject, PictureObjects } from '../objects/detect';
import { objectOutline, outranking } from '../objects/edge';
import { objectLights } from '../objects/light';
import type { LayerConfig, Scene } from '../scene/scene';
import { GlStage } from './gl';
import { createRandom, randomSeed } from './random';
import {
  effectsSchema,
  POST_EFFECT_KEYS,
  SHADER_BACKGROUNDS,
  type BackgroundSettings,
  type EffectsSettings,
} from './schemas';

const BLOOM_SCALE = 0.25;
// Objects up to this share of the picture get the full extra brightness and glow.
const OBJECT_FULL_AREA = 0.15;
// How fast a lit object fades after its beat, like the beat detector's own pulse.
const OBJECT_PULSE_DECAY = 0.14;
// A neon outline stays faintly on between its beats, like a sign that is switched on.
const NEON_IDLE = 0.15;
const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const BLACK: Rgb = { r: 0, g: 0, b: 0 };
// The app's accent colour marks an object in the preview.
const HIGHLIGHT: Rgb = { r: 245, g: 181, b: 68 };
// Procedural backgrounds are smooth, so half resolution looks the same at a quarter of the cost.
const SHADER_SCALE = 0.5;
// A glitch is a burst of about 0.15 s (decay to the cut-off below), at most 3 per second.
const GLITCH_DECAY = 0.05;
const GLITCH_CUTOFF = 0.05;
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
  /** Timed lyrics of the current track (offset applied), for lyrics layers. */
  lyrics: readonly TimedLine[] | null;
  /** Objects found in pictures, by picture, for the background's object light. */
  readonly objects: WeakMap<ImageBitmap, PictureObjects>;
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

function rgb(hex: string): [number, number, number] {
  const { r, g, b } = parseHex(hex);
  return [r / 255, g / 255, b / 255];
}

function postActive(fx: EffectsSettings): boolean {
  return POST_EFFECT_KEYS.some((key) => fx[key] !== effectsSchema[key].default);
}

function supportsCanvasFilter(): boolean {
  const { ctx } = createSurface();
  if (typeof ctx.filter !== 'string') return false;
  ctx.filter = 'blur(2px)';
  return ctx.filter === 'blur(2px)';
}

/**
 * Frame pipeline: background on the visible canvas, layers on a transparent buffer (which
 * keeps trails and glow off the background), then glow, the WebGL filter pass, overlay
 * layers, beat flash and vignette.
 */
export class Renderer {
  /** Disables shake and flash, which are decorative and can be hard to watch. */
  reducedMotion = false;
  /**
   * Index of an object found in the background picture to mark, e.g. while the pointer is on
   * it in a list. Only the preview sets it; export and thumbnails use their own renderers.
   */
  highlight: number | null = null;

  private readonly main: Surface;
  private layers: Surface;
  private spare: Surface;
  private readonly bloom: Surface;
  private readonly filterSupported = supportsCanvasFilter();
  private readonly instances = new Map<string, { type: string; renderer: LayerRenderer<LayerParams> }>();
  private view: Viewport = { width: 1, height: 1, cx: 0.5, cy: 0.5, unit: 0.001 };
  private blurred: { source: ImageBitmap; blur: number; canvas: HTMLCanvasElement } | null = null;
  private vignette: { key: string; gradient: CanvasGradient } | null = null;
  private readonly random: () => number;
  private flashAlpha = 0;
  private lastFlash = Number.NEGATIVE_INFINITY;
  private objectFlashAt = Number.NEGATIVE_INFINITY;
  private objectFlashes = 0;
  /** Where the background picture was drawn in this frame, for marking its objects. */
  private picture: Box | null = null;
  /** Shared canvas for colouring object sprites; grows to the largest sprite drawn. */
  private scratch: Surface | null = null;
  private trackTime: number | null = null;
  private glitchAlpha = 0;
  private lastGlitch = Number.NEGATIVE_INFINITY;
  private shaderTime = 0;
  /** Created on first use, so scenes without filters never hold a WebGL context. */
  private stage: GlStage | null = null;
  private stageUnavailable = false;

  /** Renderers with the same seed, scene and input draw identical frames. */
  constructor(
    canvas: HTMLCanvasElement,
    private readonly assets: RenderAssets,
    seed = randomSeed(),
  ) {
    this.random = createRandom(seed);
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
    this.stage?.resize(w, h);
    this.view = { width: w, height: h, cx: w / 2, cy: h / 2, unit: Math.min(w, h) / 1000 };
    this.vignette = null;
  }

  /** Releases the WebGL context; the renderer keeps working without filters. */
  dispose(): void {
    this.stage?.dispose();
    this.stage = null;
    this.stageUnavailable = true;
  }

  /** Drops trail history, e.g. when a different scene is loaded. */
  clearTrails(): void {
    for (const { canvas, ctx } of [this.layers, this.spare]) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  /** `trackTime`: position in the current track in seconds; null for live input. */
  render(scene: Scene, frame: AudioFrame, time: number, dt: number, trackTime: number | null = null): void {
    this.trackTime = trackTime;
    const { ctx } = this.main;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.drawBackground(scene.background, frame, time, dt);
    this.prepareLayerBuffer(scene.effects, dt);
    this.drawLayers(scene, frame, time, dt);
    this.applySymmetry(scene.effects, time);
    this.composite(scene.effects, frame);
    this.applyFilters(scene.effects, frame, time, dt);
    // Overlay layers skip trails, symmetry and glow, so titles and logos stay readable.
    for (const layer of scene.layers) {
      if (layer.enabled && (layer.params as unknown as CommonValues).overlay) this.drawLayer(ctx, layer, frame, time, dt);
    }
    this.drawFlash(scene.effects, frame, time, dt);
    this.drawVignette(scene.effects.vignette);
    if (this.highlight !== null) this.drawHighlight(scene.background);
  }

  private glStage(): GlStage | null {
    if (!this.stage && !this.stageUnavailable) {
      const stage = new GlStage();
      if (stage.available) {
        stage.resize(this.view.width, this.view.height);
        this.stage = stage;
      } else {
        stage.dispose();
        this.stageUnavailable = true;
      }
    }
    return this.stage?.available ? this.stage : null;
  }

  private drawBackground(bg: BackgroundSettings, frame: AudioFrame, time: number, dt: number): void {
    const { ctx } = this.main;
    const { width: w, height: h } = this.view;
    this.picture = null;
    const shader = SHADER_BACKGROUNDS.get(bg.mode);
    if (shader !== undefined && this.drawShaderBackground(bg, shader, frame, dt)) {
      // Drawn by WebGL; without it the shader modes fall back to the radial gradient below.
    } else if (bg.mode === 'image' && this.assets.background) {
      this.drawImageBackground(bg, frame, time);
    } else if (bg.mode === 'linear') {
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, bg.color1);
      gradient.addColorStop(1, bg.color2);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    } else if (bg.mode === 'radial') {
      this.fillRadial(bg.color1, bg.color2);
    } else if (shader !== undefined) {
      this.fillRadial(css(mix(parseHex(bg.shaderColor2), parseHex(bg.shaderColor1), 0.3 * bg.shaderGlow)), bg.shaderColor2);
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

  private fillRadial(inner: string, outer: string): void {
    const { ctx } = this.main;
    const { width: w, height: h } = this.view;
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(1, outer);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }

  private drawShaderBackground(bg: BackgroundSettings, mode: number, frame: AudioFrame, dt: number): boolean {
    // The bass speeds the pattern up; accumulating keeps it smooth while the tempo changes.
    this.shaderTime += dt * bg.shaderSpeed * (1 + bg.shaderReact * frame.bass);
    const stage = this.glStage();
    if (!stage) return false;
    const size = stage.renderBackground(
      {
        mode,
        time: this.shaderTime,
        energy: bg.shaderGlow * (1 + bg.shaderReact * frame.bass * 0.8),
        detail: bg.shaderDetail,
        color1: rgb(bg.shaderColor1),
        color2: rgb(bg.shaderColor2),
      },
      SHADER_SCALE,
    );
    if (!size) return false;
    const { width: w, height: h } = this.view;
    this.main.ctx.drawImage(stage.canvas, 0, stage.canvas.height - size.height, size.width, size.height, 0, 0, w, h);
    return true;
  }

  private drawImageBackground(bg: BackgroundSettings, frame: AudioFrame, time: number): void {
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
    this.picture = { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
    const found = this.assets.objects.get(this.assets.background as ImageBitmap);
    // Like the beat flash, the flashing objects stay still for people who reduce motion.
    if (found && bg.objectMode !== 'off' && !this.reducedMotion) this.drawObjectLights(bg, frame, time, found, this.picture);
  }

  /** Where a box of the picture (fractions of it) lies on the canvas this frame. */
  private static place(picture: Box, box: Box): [number, number, number, number] {
    return [picture.x + box.x * picture.w, picture.y + box.y * picture.h, box.w * picture.w, box.h * picture.h];
  }

  /**
   * Lights the chosen objects of the background picture with the music, in the chosen style.
   * Each style first brings the object back from the dimming as far as it is lit.
   */
  private drawObjectLights(bg: BackgroundSettings, frame: AudioFrame, time: number, found: PictureObjects, picture: Box): void {
    // Beats light objects at most three times a second, held to the same limit as the flash.
    if (frame.beat && time - this.objectFlashAt >= FLASH_MIN_INTERVAL) {
      this.objectFlashAt = time;
      this.objectFlashes++;
    }
    const lit = selectObjects(found.objects, bg, found.choices);
    if (lit.length === 0) return;
    const pulse = Math.exp(-Math.max(0, time - this.objectFlashAt) / OBJECT_PULSE_DECAY);
    const beat = { beatCount: this.objectFlashes, beatPulse: pulse, bass: frame.bass, mid: frame.mid, treble: frame.treble };
    const areas = lit.map((entry) => found.objects[entry.index].area);
    const reactions = lit.map((entry) => entry.reaction);
    const lights = objectLights(bg.objectMode, beat, areas, bg.objectAfterglow, { reactions, time, tempo: bg.objectTempo });
    const { ctx } = this.main;
    lit.forEach((entry, slot) => {
      const object = found.objects[entry.index];
      const light = lights[slot];
      if (light < 0.004 && bg.objectStyle !== 'neon') return;
      const color = this.lightColor(bg, entry, slot, time);
      if (bg.objectStyle === 'neon') this.drawNeon(bg, found, entry.index, picture, light, color ?? parseHex(object.tone));
      else if (bg.objectStyle === 'tint') this.drawTint(bg, object, picture, light, color ?? parseHex(object.tone));
      // Only things jump: a large area such as the sky lights too softly (see the area caps) to
      // cover its own enlarged copy, which would show the picture twice.
      else if (bg.objectStyle === 'pop' && object.thing) this.drawPop(bg, object, picture, light, color);
      else this.drawGlow(bg, object, picture, light, color);
      ctx.globalCompositeOperation = 'source-over';
    });
    ctx.globalAlpha = 1;
  }

  /** The object's own light colour, the picture's single or rainbow colour; null for its own colours. */
  private lightColor(bg: BackgroundSettings, entry: LitObject, slot: number, time: number): Rgb | null {
    if (entry.color) return parseHex(entry.color);
    if (bg.objectColorMode === 'single') return parseHex(bg.objectColor);
    // Neighbours far apart on the colour wheel, all slowly turning: the same at the same time.
    if (bg.objectColorMode === 'rainbow') return hslToRgb(slot * 137.5 + time * 40, 0.9, 0.6);
    return null;
  }

  /** The object back from the dimming, `alpha` of the way. */
  private undim(object: PictureObject, picture: Box, alpha: number): void {
    if (alpha <= 0) return;
    const { ctx } = this.main;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(object.cutout, ...Renderer.place(picture, object.box));
  }

  /** Brightens the object and gives it a halo, in its own colours or `color`. */
  private drawGlow(bg: BackgroundSettings, object: PictureObject, picture: Box, light: number, color: Rgb | null): void {
    const { ctx } = this.main;
    this.undim(object, picture, light);
    // "screen" brightens without blowing bright areas out to white; large areas such as a road
    // or the sky get less of it, so they shimmer instead of flashing the whole picture.
    const size = Math.min(1, OBJECT_FULL_AREA / object.area);
    ctx.globalCompositeOperation = 'screen';
    if (bg.objectBoost > 0) {
      ctx.globalAlpha = Math.min(1, light * bg.objectBoost * size);
      ctx.drawImage(object.cutout, ...Renderer.place(picture, object.box));
    }
    if (bg.objectGlow > 0) {
      ctx.globalAlpha = Math.min(1, light * bg.objectGlow * 0.7 * size);
      this.drawSprite(object.halo, color, Renderer.place(picture, object.glowBox));
    }
  }

  /** A glowing line along the object's edge, faintly on between beats. */
  private drawNeon(bg: BackgroundSettings, found: PictureObjects, index: number, picture: Box, light: number, color: Rgb): void {
    const { ctx } = this.main;
    const object = found.objects[index];
    this.undim(object, picture, light * Math.min(1, bg.objectBoost));
    const outline = objectOutline(object, bg.objectLine, outranking(found.objects, index));
    const shown = Math.max(light, NEON_IDLE);
    const at = Renderer.place(picture, object.glowBox);
    // Additive light; the core is paler than the glow, like a tube.
    ctx.globalCompositeOperation = 'lighter';
    if (bg.objectGlow > 0) {
      ctx.globalAlpha = Math.min(1, shown * bg.objectGlow * 0.9);
      this.drawSprite(outline.glow, color, at);
    }
    ctx.globalAlpha = Math.min(1, shown);
    this.drawSprite(outline.line, mix(color, WHITE, 0.45), at);
  }

  /** The object takes on the light colour, keeping its own light and shade. */
  private drawTint(bg: BackgroundSettings, object: PictureObject, picture: Box, light: number, color: Rgb): void {
    const { ctx } = this.main;
    this.undim(object, picture, light);
    const at = Renderer.place(picture, object.box);
    const size = Math.min(1, OBJECT_FULL_AREA / object.area);
    ctx.globalCompositeOperation = 'color';
    ctx.globalAlpha = Math.min(1, light * 0.85);
    this.drawSprite(object.cutout, color, at);
    ctx.globalCompositeOperation = 'screen';
    if (bg.objectBoost > 0) {
      ctx.globalAlpha = Math.min(1, light * bg.objectBoost * size * 0.5);
      this.drawSprite(object.cutout, color, at);
    }
    if (bg.objectGlow > 0) {
      ctx.globalAlpha = Math.min(1, light * bg.objectGlow * 0.7 * size);
      this.drawSprite(object.halo, color, Renderer.place(picture, object.glowBox));
    }
  }

  /** The object grows towards the viewer over a soft shadow, then settles back. */
  private drawPop(bg: BackgroundSettings, object: PictureObject, picture: Box, light: number, color: Rgb | null): void {
    const { ctx } = this.main;
    const grow = 1 + bg.objectPop * light;
    const scaled = (at: [number, number, number, number]): [number, number, number, number] => {
      const [x, y, w, h] = Renderer.place(picture, object.box);
      const cx = x + w / 2;
      const cy = y + h / 2;
      return [cx + (at[0] - cx) * grow, cy + (at[1] - cy) * grow, at[2] * grow, at[3] * grow];
    };
    const body = scaled(Renderer.place(picture, object.box));
    const halo = scaled(Renderer.place(picture, object.glowBox));
    // The shadow falls a little below, as if the object rose from the picture.
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = Math.min(0.55, light * 0.7);
    this.drawSprite(object.halo, BLACK, [halo[0], halo[1] + body[3] * 0.04 * light, halo[2], halo[3]]);
    // Opaque quickly, so the bigger copy never shows the original through it.
    ctx.globalAlpha = Math.min(1, 2 * light);
    ctx.drawImage(object.cutout, ...body);
    const size = Math.min(1, OBJECT_FULL_AREA / object.area);
    ctx.globalCompositeOperation = 'screen';
    if (bg.objectBoost > 0) {
      ctx.globalAlpha = Math.min(1, light * bg.objectBoost * size * 0.6);
      ctx.drawImage(object.cutout, ...body);
    }
    if (bg.objectGlow > 0) {
      ctx.globalAlpha = Math.min(1, light * bg.objectGlow * 0.6 * size);
      this.drawSprite(object.halo, color, halo);
    }
  }

  /**
   * Draws a sprite at `at` with the current alpha and blending; with a colour, its shape filled
   * with that colour (via the shared scratch canvas, at about the size it is drawn).
   */
  private drawSprite(sprite: HTMLCanvasElement, color: Rgb | null, at: readonly [number, number, number, number]): void {
    const { ctx } = this.main;
    if (!color) {
      ctx.drawImage(sprite, ...at);
      return;
    }
    const w = Math.max(1, Math.min(sprite.width, Math.ceil(at[2])));
    const h = Math.max(1, Math.min(sprite.height, Math.ceil(at[3])));
    this.scratch ??= createSurface();
    const scratch = this.scratch;
    if (scratch.canvas.width < w || scratch.canvas.height < h) {
      scratch.canvas.width = Math.max(scratch.canvas.width, w);
      scratch.canvas.height = Math.max(scratch.canvas.height, h);
    }
    const s = scratch.ctx;
    s.globalAlpha = 1;
    s.globalCompositeOperation = 'source-over';
    // Scaling samples a pixel beyond the part that is drawn: what an earlier, larger sprite left
    // there would show as a thin line along the edge.
    s.clearRect(0, 0, w + 2, h + 2);
    s.drawImage(sprite, 0, 0, w, h);
    // "source-atop" keeps the sprite's alpha and only touches where it is: unlike "source-in"
    // it leaves the rest of the shared canvas alone.
    s.globalCompositeOperation = 'source-atop';
    s.fillStyle = css(color);
    s.fillRect(0, 0, w, h);
    s.globalCompositeOperation = 'source-over';
    ctx.drawImage(scratch.canvas, 0, 0, w, h, ...at);
  }

  /** Marks one object of the background picture (preview only, see `highlight`). */
  private drawHighlight(bg: BackgroundSettings): void {
    const picture = this.picture;
    const image = this.assets.background;
    const found = image && picture && bg.mode === 'image' ? this.assets.objects.get(image) : undefined;
    const index = this.highlight ?? -1;
    const object = found?.objects[index];
    if (!found || !object || !picture) return;
    const { ctx } = this.main;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.35;
    ctx.drawImage(object.cutout, ...Renderer.place(picture, object.box));
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    this.drawSprite(objectOutline(object, bg.objectLine, outranking(found.objects, index)).line, HIGHLIGHT, Renderer.place(picture, object.glowBox));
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
          random: this.random,
          trackTime: this.trackTime,
          lyrics: this.assets.lyrics,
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
      dx = (this.random() * 2 - 1) * distance;
      dy = (this.random() * 2 - 1) * distance;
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

  /** Colour grading, retro and distortion filters over everything but overlay layers. */
  private applyFilters(fx: EffectsSettings, frame: AudioFrame, time: number, dt: number): void {
    const motion = !this.reducedMotion;
    this.glitchAlpha *= Math.exp(-dt / GLITCH_DECAY);
    if (motion && fx.glitch > 0 && frame.beat && time - this.lastGlitch >= FLASH_MIN_INTERVAL) {
      this.lastGlitch = time;
      this.glitchAlpha = 1;
    }
    if (!postActive(fx)) return;
    const stage = this.glStage();
    if (!stage) return;
    const { unit } = this.view;
    const drawn = stage.applyPost(this.main.canvas, {
      unit,
      time,
      bass: frame.bass,
      saturation: fx.saturation,
      contrast: fx.contrast,
      brightness: fx.brightness,
      hue: (((fx.hueShift + fx.hueDrift * time) % 360) * Math.PI) / 180,
      grain: fx.grain,
      scanlines: fx.scanlines,
      curvature: fx.curvature,
      chroma: fx.chroma + (motion ? fx.beatSplit * frame.beatPulse * 3 : 0),
      ripple: fx.ripple,
      zoom: motion ? fx.beatZoom * frame.beatPulse : 0,
      glitch: motion && this.glitchAlpha > GLITCH_CUTOFF ? fx.glitch * this.glitchAlpha : 0,
      pixel: fx.pixelate > 1 ? fx.pixelate * unit : 0,
      levels: fx.posterize > 1 ? fx.posterize : 0,
    });
    if (drawn) this.main.ctx.drawImage(stage.canvas, 0, 0);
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
