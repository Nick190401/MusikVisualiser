import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  WebMOutputFormat,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
} from 'mediabunny';
import { Analyzer, BufferSampleSource } from '../audio/analysis';
import { UserFacingError } from '../errors';
import { Renderer, type RenderAssets } from '../render/renderer';
import { snapshotScene, type Scene } from '../scene/scene';
import {
  AUDIO_BITRATE,
  MAX_EXPORT_SECONDS,
  MAX_IN_MEMORY_BYTES,
  estimateBytes,
  fadeGain,
  probeDuration,
  type Container,
} from './media';

const MAX_AUDIO_FILE_BYTES = 1024 ** 3;
const SAMPLE_RATE = 48_000;
// Long enough for history-based layers (trails, landscapes) to fill before the clip starts.
const PREROLL_SECONDS = 4;
const AUDIO_LEAD_SECONDS = 1;

const VIDEO_CODECS = {
  mp4: ['avc', 'hevc', 'vp9', 'av1'],
  webm: ['vp9', 'av1', 'vp8'],
} as const;
const AUDIO_CODECS = { mp4: ['aac', 'opus'], webm: ['opus'] } as const;

export interface ExportJob {
  readonly file: File;
  readonly scene: Scene;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  /** Video bits per second. */
  readonly bitrate: number;
  readonly container: Container;
  /** Range within the track, in seconds. */
  readonly start: number;
  readonly end: number;
  readonly fadeIn: number;
  readonly fadeOut: number;
  readonly includeAudio: boolean;
  /** Streams to this file (File System Access API); otherwise the video is built in memory. */
  readonly writable?: FileSystemWritableFileStream;
  readonly signal: AbortSignal;
  /** Images and title for the export renderer. */
  readonly assets: RenderAssets;
  readonly onProgress?: (done: number, total: number) => void;
  /** Called a few times per second with the canvas of the frame just encoded. */
  readonly onPreview?: (canvas: HTMLCanvasElement) => void;
}

export interface ExportResult {
  /** The finished file when built in memory; null when it was streamed to disk. */
  readonly blob: Blob | null;
  readonly extension: string;
}

async function decodeAudio(file: File): Promise<AudioBuffer> {
  if (file.size > MAX_AUDIO_FILE_BYTES) {
    throw new UserFacingError('Die Audiodatei ist zu groß für den Export (höchstens 1 GB).');
  }
  const duration = await probeDuration(file);
  if (duration > MAX_EXPORT_SECONDS) {
    throw new UserFacingError('Die Audiodatei ist zu lang für den Export (höchstens 30 Minuten).');
  }
  let data: ArrayBuffer;
  try {
    data = await file.arrayBuffer();
  } catch {
    throw new UserFacingError('Die Audiodatei konnte nicht gelesen werden.');
  }
  try {
    return await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(data);
  } catch {
    throw new UserFacingError('Die Audiodatei konnte nicht dekodiert werden. Versuche MP3, WAV, FLAC oder M4A.');
  }
}

function mixToMono(buffer: AudioBuffer): Float32Array {
  if (buffer.numberOfChannels === 1) return buffer.getChannelData(0);
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += data[i];
  }
  const scale = 1 / buffer.numberOfChannels;
  for (let i = 0; i < out.length; i++) out[i] *= scale;
  return out;
}

/** Copies `length` frames starting at `from` and applies the clip fades. */
function audioChunk(
  source: AudioBuffer,
  from: number,
  length: number,
  clipOffset: number,
  gain: (t: number) => number,
): AudioBuffer {
  const chunk = new AudioBuffer({ length, numberOfChannels: source.numberOfChannels, sampleRate: source.sampleRate });
  const rate = source.sampleRate;
  const startGain = gain(clipOffset);
  const endGain = gain(clipOffset + length / rate);
  const constant = startGain === 1 && endGain === 1;
  for (let c = 0; c < source.numberOfChannels; c++) {
    const out = chunk.getChannelData(c);
    out.set(source.getChannelData(c).subarray(from, from + length));
    if (!constant) for (let i = 0; i < length; i++) out[i] *= gain(clipOffset + i / rate);
  }
  return chunk;
}

/** Yields to the event loop without timer throttling, so progress can repaint. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(null);
  });
}

function abortError(): DOMException {
  return new DOMException('Export abgebrochen', 'AbortError');
}

/**
 * The muxer closes its stream when canceled, and closing a file stream commits it. This
 * proxy only commits once the export has succeeded and discards the file otherwise.
 */
function commitOnSuccess(
  file: FileSystemWritableFileStream,
  succeeded: () => boolean,
): WritableStream<{ type: 'write'; data: Uint8Array<ArrayBuffer>; position: number }> {
  return new WritableStream({
    write: (chunk) => file.write({ type: 'write', position: chunk.position, data: chunk.data }),
    close: () => (succeeded() ? file.close() : file.abort()),
    abort: (reason) => file.abort(reason),
  });
}

/**
 * Renders the track frame by frame, independent of real time, and encodes it with
 * WebCodecs. Because analysis is offline, the result is frame-exact at any resolution,
 * however long each frame takes to draw.
 */
export async function exportVideo(job: ExportJob): Promise<ExportResult> {
  try {
    return await encode(job);
  } catch (error) {
    // Also covers failures before the muxer exists, so no half-written file is kept.
    await job.writable?.abort().catch(() => undefined);
    throw error;
  }
}

async function encode(job: ExportJob): Promise<ExportResult> {
  const { width, height, fps, signal } = job;
  if (width % 2 || height % 2) throw new RangeError('Video dimensions must be even');
  const scene = snapshotScene(job.scene);

  const audio = await decodeAudio(job.file);
  if (signal.aborted) throw abortError();
  const start = Math.min(Math.max(0, job.start), audio.duration);
  const end = Math.min(Math.max(start, job.end), audio.duration);
  const duration = end - start;
  if (duration < 0.5) throw new UserFacingError('Der Zeitraum ist zu kurz (mindestens 0,5 Sekunden).');

  if (!job.writable && estimateBytes(duration, job.bitrate, job.includeAudio) > MAX_IN_MEMORY_BYTES) {
    throw new UserFacingError(
      'Das Video würde größer als 1 GB. Wähle eine geringere Qualität oder Auflösung, einen kürzeren Zeitraum oder nutze Chrome bzw. Edge, die direkt auf die Festplatte schreiben.',
    );
  }

  // A bare number would be read as a quality factor; the bitrate must be passed explicitly.
  const quality = new Quality({ bitrate: job.bitrate, bitrateMode: 'variable' });
  const audioQuality = new Quality({ bitrate: AUDIO_BITRATE });
  const format =
    job.container === 'mp4'
      ? new Mp4OutputFormat({ fastStart: job.writable ? false : 'in-memory' })
      : new WebMOutputFormat();
  const videoCodec = await getFirstEncodableVideoCodec([...VIDEO_CODECS[job.container]], {
    width,
    height,
    quality,
    frameRate: fps,
  });
  if (!videoCodec) {
    throw new UserFacingError(
      `Dein Browser kann ${job.container.toUpperCase()}-Video in ${width}×${height} nicht kodieren. Wähle eine kleinere Auflösung oder ein anderes Format.`,
    );
  }
  const audioCodec = job.includeAudio
    ? await getFirstEncodableAudioCodec([...AUDIO_CODECS[job.container]], {
        numberOfChannels: audio.numberOfChannels,
        sampleRate: audio.sampleRate,
        quality: audioQuality,
      })
    : null;
  if (job.includeAudio && !audioCodec) {
    throw new UserFacingError('Dein Browser kann den Ton für dieses Format nicht kodieren. Probiere das andere Format.');
  }

  const canvas = document.createElement('canvas');
  const renderer = new Renderer(canvas, job.assets);
  renderer.resize(width, height);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;

  let succeeded = false;
  const target = job.writable
    ? new StreamTarget(commitOnSuccess(job.writable, () => succeeded), { chunked: true })
    : new BufferTarget();
  const output = new Output({ format, target });
  const video = new CanvasSource(canvas, { codec: videoCodec, quality, keyFrameInterval: 2, latencyMode: 'quality' });
  output.addVideoTrack(video, { frameRate: fps });
  const sound = audioCodec ? new AudioBufferSource({ codec: audioCodec, quality: audioQuality }) : null;
  if (sound) output.addAudioTrack(sound);

  const mono = mixToMono(audio);
  const source = new BufferSampleSource(mono, audio.sampleRate);
  const analyzer = new Analyzer(source);
  const dt = 1 / fps;
  const frames = Math.max(1, Math.round(duration * fps));
  const gain = (t: number) => fadeGain(t, duration, job.fadeIn, job.fadeOut);
  const firstSample = Math.round(start * audio.sampleRate);
  const totalSamples = Math.min(audio.length - firstSample, Math.round(duration * audio.sampleRate));
  let samplesAdded = 0;

  const addAudioUntil = async (seconds: number) => {
    if (!sound) return;
    const until = Math.min(totalSamples, Math.round(seconds * audio.sampleRate));
    while (samplesAdded < until) {
      const length = Math.min(until - samplesAdded, audio.sampleRate);
      await sound.add(audioChunk(audio, firstSample + samplesAdded, length, samplesAdded / audio.sampleRate, gain));
      samplesAdded += length;
    }
  };

  try {
    await output.start();
    // Mid-track clips: run analysis and layers (without encoding) so smoothing, beat
    // statistics, particles, trails and histories are already settled at the first frame.
    for (let t = Math.max(0, start - PREROLL_SECONDS); t < start; t += dt) {
      if (signal.aborted) throw abortError();
      source.seek(t);
      analyzer.update(dt, scene.audio);
      renderer.render(scene, analyzer, t - start, dt);
    }

    let lastYield = performance.now();
    let lastPreview = 0;
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) throw abortError();
      const t = i * dt;
      source.seek(start + t);
      analyzer.update(dt, scene.audio);
      renderer.render(scene, analyzer, t, dt);
      const visible = gain(t);
      if (visible < 1) {
        ctx.globalAlpha = 1 - visible;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 1;
      }
      await video.add(t, dt);
      await addAudioUntil(t + AUDIO_LEAD_SECONDS);

      job.onProgress?.(i + 1, frames);
      const now = performance.now();
      if (now - lastPreview > 150) {
        job.onPreview?.(canvas);
        lastPreview = now;
      }
      if (now - lastYield > 30) {
        await yieldToEventLoop();
        lastYield = performance.now();
      }
    }
    await addAudioUntil(duration);
    if (signal.aborted) throw abortError();
    succeeded = true;
    await output.finalize();
  } catch (error) {
    succeeded = false;
    await output.cancel().catch(() => undefined);
    await job.writable?.abort().catch(() => undefined);
    throw error;
  }

  const buffer = target instanceof BufferTarget ? target.buffer : null;
  return {
    blob: buffer ? new Blob([buffer], { type: format.mimeType }) : null,
    extension: format.fileExtension,
  };
}
