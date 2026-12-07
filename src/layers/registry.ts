import { barsLayer } from './bars';
import { curvesLayer } from './curves';
import { geometryLayer } from './geometry';
import { imageLayer } from './image';
import { landscapeLayer } from './landscape';
import { lyricsLayer } from './lyrics';
import { particlesLayer } from './particles';
import { radialLayer } from './radial';
import { ringsLayer } from './rings';
import { solidLayer } from './solid';
import { textLayer } from './text';
import type { LayerType } from './types';
import { waveformLayer } from './waveform';

/** All layer types, in the order the "add layer" menu lists them. */
export const LAYER_TYPES: readonly LayerType[] = [
  barsLayer,
  radialLayer,
  waveformLayer,
  particlesLayer,
  ringsLayer,
  geometryLayer,
  solidLayer,
  curvesLayer,
  landscapeLayer,
  textLayer,
  lyricsLayer,
  imageLayer,
];

export const layerTypes: ReadonlyMap<string, LayerType> = new Map(LAYER_TYPES.map((t) => [t.type, t]));
