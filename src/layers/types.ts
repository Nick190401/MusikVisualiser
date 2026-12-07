import type { AudioFrame } from '../audio/analysis';
import type { TimedLine } from '../lyrics/text';
import type { ParamPrimitive, ParamSchema, ParamValues } from '../params/schema';

export interface Viewport {
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly cy: number;
  /** 1/1000 of the shorter side, so sizes look the same at every resolution. */
  readonly unit: number;
}

export interface DrawContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly frame: AudioFrame;
  readonly view: Viewport;
  /** Seconds since start. */
  readonly time: number;
  readonly dt: number;
  /** Layer opacity. Layers that set globalAlpha themselves multiply by it. */
  readonly alpha: number;
  /** The image assigned to this layer, for layer types that use one. */
  readonly image: ImageBitmap | null;
  /** Title of the current track, for text placeholders. */
  readonly title: string;
  /** The renderer's seeded random source; layers must not use any other randomness. */
  readonly random: () => number;
  /** Position in the current track in seconds; null for live input or without a track. */
  readonly trackTime: number | null;
  /** Timed lyrics of the current track, if any. */
  readonly lyrics: readonly TimedLine[] | null;
}

export interface LayerRenderer<P> {
  draw(dc: DrawContext, params: P): void;
}

export type LayerParams = Record<string, ParamPrimitive>;

export interface LayerType<S extends ParamSchema = ParamSchema> {
  readonly type: string;
  readonly label: string;
  readonly schema: S;
  /** The layer shows a user-chosen image (not stored in presets). */
  readonly usesImage?: boolean;
  create(): LayerRenderer<ParamValues<S>>;
}

/**
 * Erases a layer's parameter type for the registry. Sound because the scene only ever
 * hands a layer params produced by sanitizeParams(layer.schema, ...).
 */
export function defineLayer<const S extends ParamSchema>(layer: LayerType<S>): LayerType {
  return layer as unknown as LayerType;
}
