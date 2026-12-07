import type { Settings } from '../../export/settings';
import type { IconName } from '../dom';

export type Goal = Settings['goal'];
/** The four steps; the current one is not stored, since songs and pictures are not either. */
export type StepId = 'start' | 'look' | 'adjust' | 'finish';

/** What the user wants to make; it decides the format, the looks offered and the last step. */
export interface GoalInfo {
  readonly id: Goal;
  readonly name: string;
  /** One line on the start card. */
  readonly summary: string;
  readonly icon: IconName;
  readonly aspect: Settings['aspect'];
  /** What the last step does. */
  readonly finish: 'video' | 'canvas' | 'live';
}

export const GOALS: readonly GoalInfo[] = [
  { id: 'video', name: 'Musikvideo', summary: 'Querformat 16:9 mit Ton, z. B. für YouTube.', icon: 'film', aspect: '16:9', finish: 'video' },
  { id: 'clip', name: 'Hochkant-Clip', summary: 'Hochformat 9:16 für Shorts, Reels und TikTok.', icon: 'phone', aspect: '9:16', finish: 'video' },
  { id: 'canvas', name: 'Spotify Canvas', summary: 'Kurze Schleife zu deinem Cover, 3–8 Sekunden ohne Ton.', icon: 'image', aspect: '9:16', finish: 'canvas' },
  { id: 'live', name: 'Live-Visuals', summary: 'Läuft zu Mikrofon oder System-Audio, im Vollbild.', icon: 'monitor', aspect: 'fill', finish: 'live' },
];

export function goalInfo(goal: Goal): GoalInfo {
  return GOALS.find((entry) => entry.id === goal) ?? GOALS[0];
}

export const STEPS: readonly StepId[] = ['start', 'look', 'adjust', 'finish'];

/** The step's name in the step bar; the last one says what happens there. */
export function stepLabel(step: StepId, goal: Goal): string {
  if (step === 'start') return 'Start';
  if (step === 'look') return 'Look';
  if (step === 'adjust') return 'Anpassen';
  return goalInfo(goal).finish === 'live' ? 'Live' : 'Export';
}

export function nextStep(step: StepId): StepId | null {
  return STEPS[STEPS.indexOf(step) + 1] ?? null;
}

/** Text of the button that leads on from `step`. */
export function nextLabel(step: StepId, goal: Goal): string | null {
  const next = nextStep(step);
  if (next === 'look') return 'Weiter: Look wählen';
  if (next === 'adjust') return 'Weiter: Anpassen';
  if (next === 'finish') return goalInfo(goal).finish === 'live' ? 'Weiter: Live starten' : 'Weiter: Export';
  return null;
}

/** The three choices of quality in step ④; "Mehr Optionen" sets the values one by one. */
export const QUALITY_PRESETS = [
  { id: 'fast', name: 'Schnell', detail: '720p · 30 fps', resolution: '720', quality: 'medium', fps: '30' },
  { id: 'standard', name: 'Empfohlen', detail: '1080p · 60 fps', resolution: '1080', quality: 'high', fps: '60' },
  { id: 'best', name: 'Beste', detail: '4K · 60 fps', resolution: '2160', quality: 'very-high', fps: '60' },
] as const satisfies readonly {
  id: string;
  name: string;
  detail: string;
  resolution: Settings['resolution'];
  quality: Settings['quality'];
  fps: Settings['fps'];
}[];

export type QualityPreset = (typeof QUALITY_PRESETS)[number];

/** The quality choice the settings match, or null for an own combination. */
export function activeQuality(settings: Pick<Settings, 'resolution' | 'quality' | 'fps'>): QualityPreset | null {
  return QUALITY_PRESETS.find((preset) => preset.resolution === settings.resolution && preset.quality === settings.quality && preset.fps === settings.fps) ?? null;
}

/** Usual lengths of a vertical clip, in seconds. */
export const CLIP_LENGTHS = [15, 30, 60] as const;
