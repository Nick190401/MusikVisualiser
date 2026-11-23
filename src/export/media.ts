import { UserFacingError } from '../errors';

// Light helpers the export dialog needs up front; the encoder itself loads on demand.

export const MAX_EXPORT_SECONDS = 30 * 60;
/** Above this estimated size the file must be streamed to disk instead of built in memory. */
export const MAX_IN_MEMORY_BYTES = 1024 ** 3;
export const AUDIO_BITRATE = 192_000;

export type Container = 'mp4' | 'webm';

export function estimateBytes(seconds: number, videoBitrate: number, includeAudio: boolean): number {
  return (seconds * (videoBitrate + (includeAudio ? AUDIO_BITRATE : 0))) / 8;
}

/** Visibility 0..1 at `t` seconds into a clip of `duration` seconds with linear fades. */
export function fadeGain(t: number, duration: number, fadeIn: number, fadeOut: number): number {
  let gain = 1;
  if (fadeIn > 0 && t < fadeIn) gain = Math.min(gain, t / fadeIn);
  if (fadeOut > 0 && t > duration - fadeOut) gain = Math.min(gain, (duration - t) / fadeOut);
  return Math.min(1, Math.max(0, gain));
}

/** Reads the duration from metadata, without decoding the whole file. */
export function probeDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(file);
    const done = (result: number | null) => {
      clearTimeout(timer);
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      if (result === null) reject(new UserFacingError('Die Länge der Audiodatei konnte nicht gelesen werden.'));
      else resolve(result);
    };
    const timer = setTimeout(() => done(null), 15_000);
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => done(Number.isFinite(audio.duration) ? audio.duration : null));
    audio.addEventListener('error', () => done(null));
    audio.src = url;
  });
}
