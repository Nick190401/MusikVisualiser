import { UserFacingError } from '../errors';

export type SourceKind = 'none' | 'file' | 'mic' | 'display';

const AUDIO_FILE_NAME = /\.(mp3|wav|wave|ogg|oga|opus|flac|m4a|aac|weba|webm|mp4)$/i;

export function isAudioFile(file: File): boolean {
  return file.type.startsWith('audio/') || AUDIO_FILE_NAME.test(file.name);
}

interface Graph {
  readonly ctx: AudioContext;
  /** Mixing point every source feeds; analysis and recording tap it. */
  readonly input: GainNode;
  /** Only read as a buffer of recent samples; the FFT runs in Analyzer. */
  readonly tap: AnalyserNode;
  /** Playback volume for files only, applied after analysis. */
  readonly volume: GainNode;
  recordTap: MediaStreamAudioDestinationNode | null;
}

function micErrorMessage(error: unknown): string {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Mikrofonzugriff wurde verweigert. Erlaube ihn in den Website-Einstellungen des Browsers.';
    case 'NotFoundError':
      return 'Kein Mikrofon gefunden.';
    case 'NotReadableError':
      return 'Das Mikrofon wird gerade von einer anderen Anwendung blockiert.';
    case 'OverconstrainedError':
      return 'Das gewählte Eingabegerät ist nicht mehr verfügbar.';
    default:
      return 'Das Mikrofon konnte nicht gestartet werden.';
  }
}

function displayErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return 'Freigabe abgebrochen.';
  if (name === 'NotSupportedError') return 'Dieser Browser kann kein System-Audio freigeben.';
  return 'Die Freigabe konnte nicht gestartet werden.';
}

/**
 * Owns the Web Audio graph and the active source. Files play through a single <audio>
 * element (an element can only be wrapped in one MediaElementAudioSourceNode for its
 * lifetime). Microphone and shared system audio are analysed only and never routed to
 * the speakers, which would cause feedback or doubled audio.
 */
export class AudioEngine extends EventTarget {
  readonly element: HTMLAudioElement;
  source: SourceKind = 'none';

  private graph: Graph | null = null;
  private stream: MediaStream | null = null;
  private streamNode: MediaStreamAudioSourceNode | null = null;
  private objectUrl: string | null = null;
  private queue: File[] = [];
  private index = -1;
  private volumeLevel = 0.8;

  constructor() {
    super();
    this.element = document.createElement('audio');
    this.element.preload = 'auto';
    this.element.addEventListener('ended', () => {
      if (!this.next()) this.emitChange();
    });
    this.element.addEventListener('error', () => this.handleMediaError());
  }

  get tap(): AnalyserNode | null {
    return this.graph?.tap ?? null;
  }

  get currentFile(): File | null {
    return this.source === 'file' ? (this.queue[this.index] ?? null) : null;
  }

  get track(): { name: string; index: number; total: number } | null {
    const file = this.source === 'file' ? this.queue[this.index] : undefined;
    return file ? { name: file.name, index: this.index, total: this.queue.length } : null;
  }

  get hasNext(): boolean {
    return this.source === 'file' && this.index + 1 < this.queue.length;
  }

  get volume(): number {
    return this.volumeLevel;
  }

  get deviceId(): string | undefined {
    return this.source === 'mic' ? this.stream?.getAudioTracks()[0]?.getSettings().deviceId : undefined;
  }

  /**
   * Creates or resumes the AudioContext. Call it from user-gesture handlers: browsers only
   * start audio after the user has interacted with the page.
   */
  activate(): Graph {
    const graph = this.graph ?? this.createGraph();
    if (graph.ctx.state === 'suspended') void graph.ctx.resume().catch(() => undefined);
    return graph;
  }

  /** Plays the audio files in order. Returns how many files were skipped as non-audio. */
  async playFiles(files: readonly File[]): Promise<number> {
    const playable = files.filter(isAudioFile);
    if (playable.length === 0) {
      throw new UserFacingError(
        'Keine Audiodatei erkannt. Unterstützt werden z. B. MP3, WAV, OGG, FLAC, M4A und AAC.',
      );
    }
    this.activate();
    this.releaseStream();
    this.queue = playable;
    this.source = 'file';
    await this.playIndex(0);
    return files.length - playable.length;
  }

  togglePlay(): void {
    if (this.source !== 'file') return;
    this.activate();
    if (this.element.paused) void this.startPlayback();
    else this.element.pause();
  }

  next(): boolean {
    if (!this.hasNext) return false;
    void this.playIndex(this.index + 1);
    return true;
  }

  previous(): void {
    if (this.source !== 'file') return;
    if (this.element.currentTime > 3 || this.index <= 0) {
      this.element.currentTime = 0;
      return;
    }
    void this.playIndex(this.index - 1);
  }

  seekTo(seconds: number): void {
    const duration = this.element.duration;
    if (this.source !== 'file' || !Number.isFinite(duration) || !Number.isFinite(seconds)) return;
    this.element.currentTime = Math.min(duration, Math.max(0, seconds));
  }

  seekBy(seconds: number): void {
    this.seekTo(this.element.currentTime + seconds);
  }

  setVolume(value: number): void {
    this.volumeLevel = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : this.volumeLevel;
    if (this.graph) this.graph.volume.gain.value = this.volumeLevel;
  }

  async useMicrophone(deviceId?: string): Promise<void> {
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) {
      throw new UserFacingError('Mikrofonzugriff ist nur über HTTPS oder localhost möglich.');
    }
    this.activate();
    let stream: MediaStream;
    try {
      stream = await devices.getUserMedia({
        audio: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });
    } catch (error) {
      throw new UserFacingError(micErrorMessage(error));
    }
    this.attachStream(stream, 'mic');
  }

  async useDisplayAudio(): Promise<void> {
    const devices = navigator.mediaDevices;
    if (!devices?.getDisplayMedia) {
      throw new UserFacingError('System-Audio wird hier nicht unterstützt. Nutze Chrome oder Edge am Computer.');
    }
    this.activate();
    // systemAudio/selfBrowserSurface are Chromium hints that other browsers ignore.
    const options = {
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      systemAudio: 'include',
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
    };
    let stream: MediaStream;
    try {
      stream = await devices.getDisplayMedia(options as DisplayMediaStreamOptions);
    } catch (error) {
      throw new UserFacingError(displayErrorMessage(error));
    }
    if (stream.getAudioTracks().length === 0) {
      for (const track of stream.getTracks()) track.stop();
      throw new UserFacingError(
        'Es wurde kein Audio freigegeben. Wähle in Chrome oder Edge einen Tab oder den ganzen Bildschirm und aktiviere „Audio teilen“. Firefox und Safari bieten das nicht an.',
      );
    }
    // The API requires a video track we never use. Throttle it rather than stop it:
    // stopping it ends the whole capture in some browsers.
    for (const track of stream.getVideoTracks()) {
      void track.applyConstraints({ frameRate: { max: 1 } }).catch(() => undefined);
    }
    this.attachStream(stream, 'display');
  }

  async inputDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput' && d.deviceId !== '');
  }

  stop(): void {
    this.releaseStream();
    this.clearFiles();
    this.source = 'none';
    this.emitChange();
  }

  /** Audio of the active source for recordings, independent of the playback volume. */
  recordingStream(): MediaStream {
    const graph = this.activate();
    if (!graph.recordTap) {
      graph.recordTap = graph.ctx.createMediaStreamDestination();
      graph.input.connect(graph.recordTap);
    }
    return graph.recordTap.stream;
  }

  private createGraph(): Graph {
    const ctx = new AudioContext();
    const input = ctx.createGain();
    const tap = ctx.createAnalyser();
    input.connect(tap);

    const elementNode = ctx.createMediaElementSource(this.element);
    const volume = ctx.createGain();
    volume.gain.value = this.volumeLevel;
    elementNode.connect(input);
    elementNode.connect(volume).connect(ctx.destination);

    this.graph = { ctx, input, tap, volume, recordTap: null };
    this.dispatchEvent(new Event('graph'));
    return this.graph;
  }

  private async playIndex(index: number): Promise<void> {
    const file = this.queue[index];
    if (!file) return;
    this.index = index;
    const previousUrl = this.objectUrl;
    this.objectUrl = URL.createObjectURL(file);
    this.element.src = this.objectUrl;
    if (previousUrl) URL.revokeObjectURL(previousUrl);
    this.emitChange();
    await this.startPlayback();
  }

  private async startPlayback(): Promise<void> {
    try {
      await this.element.play();
    } catch (error) {
      // AbortError: a newer file replaced this one. Decode failures arrive as 'error' events.
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        this.notify('Der Browser hat den automatischen Start blockiert. Klicke auf Abspielen.');
      }
    }
  }

  private handleMediaError(): void {
    if (this.source !== 'file' || !this.element.getAttribute('src')) return;
    const name = this.queue[this.index]?.name ?? 'Datei';
    this.notify(`„${name}“ kann nicht abgespielt werden: Format nicht unterstützt oder Datei beschädigt.`);
    if (!this.next()) this.emitChange();
  }

  private attachStream(stream: MediaStream, kind: 'mic' | 'display'): void {
    const graph = this.activate();
    this.releaseStream();
    this.clearFiles();
    const node = graph.ctx.createMediaStreamSource(stream);
    node.connect(graph.input);
    this.stream = stream;
    this.streamNode = node;
    this.source = kind;
    const onEnded = () => {
      if (this.stream !== stream) return;
      this.releaseStream();
      this.source = 'none';
      this.notify(kind === 'mic' ? 'Das Mikrofon wurde getrennt.' : 'Die Audio-Freigabe wurde beendet.');
      this.emitChange();
    };
    for (const track of stream.getTracks()) track.addEventListener('ended', onEnded);
    this.emitChange();
  }

  private releaseStream(): void {
    this.streamNode?.disconnect();
    this.streamNode = null;
    if (this.stream) for (const track of this.stream.getTracks()) track.stop();
    this.stream = null;
  }

  private clearFiles(): void {
    this.queue = [];
    this.index = -1;
    this.element.pause();
    this.element.removeAttribute('src');
    this.element.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
  }

  private emitChange(): void {
    this.dispatchEvent(new Event('change'));
  }

  private notify(message: string): void {
    this.dispatchEvent(new CustomEvent<string>('notice', { detail: message }));
  }
}
