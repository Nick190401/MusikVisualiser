import type { AudioFrame } from '../audio/analysis';

/** How the objects found in the background picture light up with the music. */
export const LIGHT_MODES = ['off', 'cycle', 'random', 'all', 'sound', 'bass', 'mid', 'treble', 'drift'] as const;
export type LightMode = (typeof LIGHT_MODES)[number];
/** Every mode in which something lights up. */
export const LIT_MODES: readonly LightMode[] = LIGHT_MODES.filter((mode) => mode !== 'off');

/** What a single object follows instead of the picture's mode. */
export const OBJECT_REACTIONS = ['inherit', 'beat', 'bass', 'mid', 'treble'] as const;
export type ObjectReaction = (typeof OBJECT_REACTIONS)[number];

// A large area (sky, a wall) lights up only as much as an object of this share of the picture
// would, and all lit objects together at most as much as this share, so the whole screen
// never flashes; small objects keep their full light next to a big one.
const MAX_OBJECT_AREA = 0.12;
const MAX_LIT_AREA = 0.25;
// "drift" hands the light on at most twice a second: a slow wave, never a flicker.
const MIN_TEMPO = 0.5;

type LightFrame = Pick<AudioFrame, 'beatCount' | 'beatPulse' | 'bass' | 'mid' | 'treble'>;

export interface LightOptions {
  /** Per object, largest first like `areas`; missing entries follow the mode. */
  readonly reactions?: readonly ObjectReaction[];
  /** Seconds since the start, for "drift". */
  readonly time?: number;
  /** Seconds the light stays with each object in "drift". */
  readonly tempo?: number;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** A fixed shuffle of the beat number, so "random" never draws from the shared random source. */
function shuffled(beat: number, count: number): number {
  const pick = (n: number) => Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0;
  const index = pick(beat) % count;
  // The same object twice in a row would look like a missed beat.
  return count > 1 && index === pick(beat - 1) % count ? (index + 1) % count : index;
}

/** Light from a band level: quiet stays dark, loud lights fully, with a soft knee. */
function bandLight(level: number): number {
  const t = clamp01((level - 0.2) / 0.7);
  return t * t * (3 - 2 * t);
}

/** "drift": a smooth wave that hands the light from one object to the next; one object breathes. */
function driftLight(slot: number, count: number, time: number, tempo: number): number {
  const position = time / Math.max(MIN_TEMPO, tempo);
  const phase = ((position % count) + count) % count;
  const gap = Math.abs(phase - slot);
  const distance = Math.min(gap, count - gap);
  return distance < 1 ? 0.5 + 0.5 * Math.cos(Math.PI * distance) : 0;
}

/**
 * How brightly each object is lit in this frame (0..1), worked out from the frame and time
 * alone so seeking, export and loop replays agree. `areas` are the objects' shares of the
 * picture, largest first; `afterglow` (0..1) lets a beat's light linger longer. Objects with an
 * own reaction follow it; the others share the picture's mode and take turns among themselves.
 */
export function objectLights(
  mode: LightMode,
  frame: LightFrame,
  areas: readonly number[],
  afterglow: number,
  options: LightOptions = {},
): Float32Array {
  const count = areas.length;
  const out = new Float32Array(count);
  if (count === 0 || mode === 'off') return out;
  const flash = clamp01(frame.beatPulse) ** (2 / (1 + 3 * clamp01(afterglow)));
  const levels = { bass: frame.bass, mid: frame.mid, treble: frame.treble };

  const group: number[] = [];
  for (let i = 0; i < count; i++) {
    const reaction = options.reactions?.[i] ?? 'inherit';
    if (reaction === 'inherit') group.push(i);
    else if (reaction === 'beat') out[i] = flash;
    else out[i] = bandLight(levels[reaction]);
  }
  const n = group.length;
  if (n > 0) {
    if (mode === 'cycle') out[group[frame.beatCount % n]] = flash;
    else if (mode === 'random') out[group[shuffled(frame.beatCount, n)]] = flash;
    else if (mode === 'all') for (const i of group) out[i] = flash;
    else if (mode === 'sound') {
      // Large objects follow the bass, middle-sized ones the mids, small ones the highs.
      const bands = [frame.bass, frame.mid, frame.treble];
      group.forEach((i, rank) => (out[i] = bandLight(bands[Math.min(2, Math.floor((3 * rank) / n))])));
    } else if (mode === 'drift') {
      group.forEach((i, slot) => (out[i] = driftLight(slot, n, options.time ?? 0, options.tempo ?? 1.5)));
    } else {
      for (const i of group) out[i] = bandLight(levels[mode]);
    }
  }

  let lit = 0;
  for (let i = 0; i < count; i++) {
    if (areas[i] > MAX_OBJECT_AREA) out[i] *= MAX_OBJECT_AREA / areas[i];
    lit += out[i] * areas[i];
  }
  if (lit > MAX_LIT_AREA) {
    const scale = MAX_LIT_AREA / lit;
    for (let i = 0; i < count; i++) out[i] *= scale;
  }
  return out;
}
