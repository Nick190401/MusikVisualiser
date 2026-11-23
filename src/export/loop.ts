import { layerTypes } from '../layers/registry';
import type { ParamSchema } from '../params/schema';
import { effectsSchema } from '../render/schemas';
import type { Scene } from '../scene/scene';

/**
 * The rotation speed (°/s) closest to `value` that makes whole turns in `seconds`, so rigid
 * motion lines up at the loop point instead of showing twice during the crossfade. Below a
 * quarter turn per loop the motion stops; between a quarter and a half it makes one turn.
 * Keeps `value` when no whole number of turns fits into the allowed range.
 */
export function wholeTurns(value: number, seconds: number, min: number, max: number): number {
  if (value === 0 || !(seconds > 0)) return value;
  const turn = 360 / seconds;
  const exact = Math.abs(value) / turn;
  let turns = Math.round(exact);
  if (turns === 0 && exact >= 0.25) turns = 1;
  if (turns === 0) return 0;
  const fits = Math.floor((value > 0 ? max : -min) / turn + 1e-9);
  if (fits < 1) return value;
  return Math.sign(value) * Math.min(fits, turns) * turn;
}

/** Speeds that do nothing while their amount is 0; they stay as set. */
const NEEDS: Readonly<Record<string, string>> = { motionOrbitSpeed: 'motionOrbit' };

function snapRotations(schema: ParamSchema, values: Record<string, unknown>, seconds: number, skip: readonly string[]): void {
  for (const [key, def] of Object.entries(schema)) {
    if (def.kind !== 'number' || def.unit !== '°/s' || skip.includes(key)) continue;
    if (Object.hasOwn(NEEDS, key) && values[NEEDS[key]] === 0) continue;
    const value = values[key];
    if (typeof value === 'number') values[key] = wholeTurns(value, seconds, def.min, def.max);
  }
}

/**
 * Prepares a scene snapshot (never the live scene) for a seamless loop of `seconds`.
 * Colour cycles and the trail swirl only blend during the crossfade, so they stay as set.
 */
export function snapToLoop(scene: Scene, seconds: number): void {
  snapRotations(effectsSchema, scene.effects, seconds, ['spin', 'hueDrift']);
  for (const layer of scene.layers) {
    const type = layerTypes.get(layer.type);
    if (type) snapRotations(type.schema, layer.params, seconds, ['hueSpeed']);
  }
}

/** Weight of the replayed loop start in crossfade frame `index` of `count`: 0 → 1, eased. */
export function crossfadeWeight(index: number, count: number): number {
  if (count <= 1) return 1;
  const t = Math.min(1, Math.max(0, index / (count - 1)));
  return t * t * (3 - 2 * t);
}
