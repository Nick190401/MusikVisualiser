import type { AudioFrame } from '../audio/analysis';

/** How the objects found in the background picture light up with the music. */
export const LIGHT_MODES = ['off', 'cycle', 'random', 'all', 'sound'] as const;
export type LightMode = (typeof LIGHT_MODES)[number];

// A large area (sky, a wall) lights up only as much as an object of this share of the picture
// would, and all lit objects together at most as much as this share, so the whole screen
// never flashes; small objects keep their full light next to a big one.
const MAX_OBJECT_AREA = 0.12;
const MAX_LIT_AREA = 0.25;

type LightFrame = Pick<AudioFrame, 'beatCount' | 'beatPulse' | 'bass' | 'mid' | 'treble'>;

/** A fixed shuffle of the beat number, so "random" never draws from the shared random source. */
function shuffled(beat: number, count: number): number {
  const pick = (n: number) => Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0;
  const index = pick(beat) % count;
  // The same object twice in a row would look like a missed beat.
  return count > 1 && index === pick(beat - 1) % count ? (index + 1) % count : index;
}

/**
 * How brightly each object is lit in this frame (0..1), worked out from the frame alone so
 * seeking, export and loop replays agree. `areas` are the objects' shares of the picture,
 * largest first; `afterglow` (0..1) lets a beat's light linger longer.
 */
export function objectLights(mode: LightMode, frame: LightFrame, areas: readonly number[], afterglow: number): Float32Array {
  const count = areas.length;
  const out = new Float32Array(count);
  if (count === 0 || mode === 'off') return out;
  const flash = Math.max(0, Math.min(1, frame.beatPulse)) ** (2 / (1 + 3 * Math.max(0, Math.min(1, afterglow))));
  if (mode === 'cycle') out[frame.beatCount % count] = flash;
  else if (mode === 'random') out[shuffled(frame.beatCount, count)] = flash;
  else if (mode === 'all') out.fill(flash);
  else {
    // Large objects follow the bass, middle-sized ones the mids, small ones the highs.
    const bands = [frame.bass, frame.mid, frame.treble];
    for (let i = 0; i < count; i++) {
      const level = bands[Math.min(2, Math.floor((3 * i) / count))];
      const t = Math.max(0, Math.min(1, (level - 0.2) / 0.7));
      out[i] = t * t * (3 - 2 * t);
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
