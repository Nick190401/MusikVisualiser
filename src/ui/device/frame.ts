import { formatTime, h } from '../dom';
import type { Device, DeviceGeometry, Rect } from './geometry';
import { splitArtist } from './info';

// Plain line glyphs for the apps' controls, drawn here: no logos and no brand artwork.
const GLYPHS = {
  down: 'M6 9l6 6 6-6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  heart: 'M12 20s-7.5-4.6-9-9.5A4.7 4.7 0 0 1 12 7.6a4.7 4.7 0 0 1 9 2.9C19.5 15.4 12 20 12 20z',
  shuffle: 'M16 4h4v4M4 20L20 4M20 16v4h-4M14.5 14.5L20 20M4 4l5 5',
  previous: 'M6 5v14M19 5l-10 7 10 7z',
  next: 'M18 5v14M5 5l10 7-10 7z',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  comment: 'M4 5h16v11H10l-6 4z',
  share: 'M14 5l6 6-6 6M20 11H9a5 5 0 0 0-5 5v3',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  plus: 'M12 7v10M7 12h10M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
  inbox: 'M4 13l2-8h12l2 8v6H4zM4 13h5l1 2h4l1-2h5',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 20a8 8 0 0 1 16 0',
  menu: 'M4 7h16M4 12h16M4 17h16',
  play: 'M8 5v14l11-7z',
  pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
} as const;
type Glyph = keyof typeof GLYPHS;

const SVG_NS = 'http://www.w3.org/2000/svg';

function glyph(name: Glyph, filled = false): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `ui-glyph${filled ? ' ui-glyph-filled' : ''}`);
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', GLYPHS[name]);
  svg.append(path);
  return svg;
}

const div = (cls: string, ...children: (Node | string | null)[]) => h('div', { class: cls }, ...children);

/** What the mock apps show: the real song where there is one. */
export interface DeviceInfo {
  /** The track's title as taken from its file name; "Künstler - Titel" gives both. */
  readonly title: string;
  readonly cover: ImageBitmap | null;
  readonly time: number;
  readonly duration: number;
  readonly playing: boolean;
}

/** The parts of a mock app that change while it plays. */
interface Live {
  readonly titles: HTMLElement[];
  readonly artists: HTMLElement[];
  readonly covers: HTMLCanvasElement[];
  readonly bars: HTMLElement[];
  readonly now: HTMLElement | null;
  readonly total: HTMLElement | null;
  readonly clocks: HTMLElement[];
  readonly play: HTMLElement | null;
}

function place(element: HTMLElement, rect: Rect, origin: { x: number; y: number } = { x: 0, y: 0 }): void {
  element.style.left = `${rect.x - origin.x}px`;
  element.style.top = `${rect.y - origin.y}px`;
  element.style.width = `${rect.w}px`;
  element.style.height = `${rect.h}px`;
}

/**
 * Shows the preview inside a device: a desktop video page or a phone in a music or a
 * short-video app, as a frame of plain elements around the preview canvas. It never draws into
 * the canvas, so exports stay untouched. The mock controls are decoration only: hidden from
 * assistive technology, inert and not clickable.
 */
export class DevicePreview {
  readonly element = div('device');
  private readonly body = div('device-body');
  private readonly stand = div('device-stand');
  private readonly screen = div('device-screen');
  /** Black behind the canvas where a player shows bars around a format that does not fill it. */
  private readonly view = div('device-view');
  private readonly ui = h('div', { class: 'device-ui', 'aria-hidden': 'true', inert: true });
  private device: Device | null = null;
  private live: Live | null = null;
  private shown = DevicePreview.nothingShown();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.screen.append(this.view, canvas, this.ui);
    this.element.append(this.stand, this.body, this.screen);
  }

  /** Lays the device out (see deviceGeometry) and puts the canvas where the video shows. */
  apply(device: Device, geometry: DeviceGeometry): void {
    this.element.dataset.device = device;
    const framed = geometry.frame !== null;
    this.body.hidden = !framed;
    this.stand.hidden = device !== 'desktop';
    if (geometry.frame) {
      place(this.body, geometry.frame);
      place(this.stand, { x: geometry.frame.x, y: geometry.frame.y + geometry.frame.h, w: geometry.frame.w, h: geometry.frame.h * 0.18 });
    }
    place(this.screen, geometry.screen);
    place(this.canvas, geometry.canvas, geometry.screen);
    this.view.hidden = device !== 'desktop';
    if (device === 'desktop') place(this.view, geometry.view, geometry.screen);
    this.element.style.setProperty('--screen-w', `${geometry.screen.w}px`);
    if (device !== this.device) {
      this.device = device;
      this.build(device);
    }
    if (device === 'desktop') {
      const player = this.ui.querySelector<HTMLElement>('.ui-player');
      const info = this.ui.querySelector<HTMLElement>('.ui-page-info');
      const side = this.ui.querySelector<HTMLElement>('.ui-page-side');
      const s = geometry.screen;
      const v = geometry.view;
      if (player) place(player, v, s);
      if (info) place(info, { x: v.x, y: v.y + v.h, w: v.w, h: s.y + s.h - v.y - v.h }, s);
      if (side) place(side, { x: v.x + v.w, y: v.y, w: s.x + s.w - v.x - v.w, h: s.y + s.h - v.y }, s);
    } else if (device === 'phone-clip') {
      const nav = this.ui.querySelector<HTMLElement>('.ui-nav');
      const s = geometry.screen;
      const v = geometry.view;
      if (nav) place(nav, { x: s.x, y: v.y + v.h, w: s.w, h: s.y + s.h - v.y - v.h }, s);
    }
  }

  /** What a freshly built mock app shows: nothing yet, so the first update fills in everything. */
  private static nothingShown() {
    return { title: '', artist: '', cover: undefined as ImageBitmap | null | undefined, now: '', total: '', clock: '', playing: null as boolean | null, progress: -1 };
  }

  /** Updates song, cover, time and clock where they changed. */
  setInfo(info: DeviceInfo): void {
    const live = this.live;
    if (!live) return;
    const { artist, title } = splitArtist(info.title);
    const shown = this.shown;
    const name = title || 'Songtitel';
    const by = artist ?? 'Künstler';
    if (name !== shown.title) {
      shown.title = name;
      for (const element of live.titles) element.textContent = name;
    }
    if (by !== shown.artist) {
      shown.artist = by;
      for (const element of live.artists) element.textContent = element.dataset.handle === 'true' ? `@${by.toLowerCase().replace(/\s+/g, '')}` : by;
    }
    if (info.cover !== shown.cover) {
      shown.cover = info.cover;
      for (const cover of live.covers) this.drawCover(cover, info.cover);
    }
    const duration = Number.isFinite(info.duration) && info.duration > 0 ? info.duration : 0;
    const progress = duration > 0 ? Math.min(1, Math.max(0, info.time / duration)) : 0;
    if (Math.abs(progress - shown.progress) > 0.001) {
      shown.progress = progress;
      for (const bar of live.bars) bar.style.transform = `scaleX(${progress.toFixed(4)})`;
    }
    const now = formatTime(info.time);
    const total = duration > 0 ? formatTime(duration) : '0:00';
    if (live.now && now !== shown.now) live.now.textContent = shown.now = now;
    if (live.total && total !== shown.total) live.total.textContent = shown.total = total;
    const date = new Date();
    const clock = `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
    if (clock !== shown.clock) {
      shown.clock = clock;
      for (const element of live.clocks) element.textContent = clock;
    }
    if (live.play && info.playing !== shown.playing) {
      shown.playing = info.playing;
      live.play.replaceChildren(glyph(info.playing ? 'pause' : 'play', true));
    }
  }

  private drawCover(target: HTMLCanvasElement, cover: ImageBitmap | null): void {
    const ctx = target.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, target.width, target.height);
    if (!cover) return;
    const scale = Math.max(target.width / cover.width, target.height / cover.height);
    const w = cover.width * scale;
    const height = cover.height * scale;
    ctx.drawImage(cover, (target.width - w) / 2, (target.height - height) / 2, w, height);
  }

  private build(device: Device): void {
    this.shown = DevicePreview.nothingShown();
    const titles: HTMLElement[] = [];
    const artists: HTMLElement[] = [];
    const covers: HTMLCanvasElement[] = [];
    const bars: HTMLElement[] = [];
    const clocks: HTMLElement[] = [];
    const title = (cls: string) => {
      const element = div(cls);
      titles.push(element);
      return element;
    };
    const artist = (cls: string, handle = false) => {
      const element = div(cls);
      if (handle) element.dataset.handle = 'true';
      artists.push(element);
      return element;
    };
    const cover = (cls: string) => {
      const element = h('canvas', { class: cls, width: 96, height: 96 });
      covers.push(element);
      return element;
    };
    const bar = (cls: string) => {
      const fill = div('ui-bar-fill');
      bars.push(fill);
      return div(cls, fill);
    };
    const statusBar = () => {
      const clock = div('ui-clock');
      clocks.push(clock);
      return div('ui-status', clock, div('ui-status-icons', div('ui-signal'), div('ui-battery')));
    };
    let now: HTMLElement | null = null;
    let total: HTMLElement | null = null;
    let play: HTMLElement | null = null;

    if (device === 'phone-music') {
      now = div('ui-time');
      total = div('ui-time');
      play = div('ui-play');
      this.ui.replaceChildren(
        div(
          'ui-music',
          statusBar(),
          div('ui-top', glyph('down'), div('ui-top-text', div('ui-top-label', 'Wiedergabe aus Playlist'), div('ui-top-name', 'Playlist')), glyph('more')),
          div(
            'ui-bottom',
            div('ui-track', div('ui-titles', title('ui-title'), artist('ui-artist')), glyph('heart')),
            bar('ui-bar'),
            div('ui-times', now, total),
            div('ui-controls', glyph('shuffle'), glyph('previous', true), play, glyph('next', true), glyph('repeat')),
          ),
        ),
      );
    } else if (device === 'phone-clip') {
      this.ui.replaceChildren(
        div(
          'ui-clip',
          statusBar(),
          div('ui-actions', div('ui-avatar', cover('ui-avatar-image')), glyph('heart', true), glyph('comment', true), glyph('share'), div('ui-disc', cover('ui-disc-image'))),
          div('ui-caption', artist('ui-handle', true), title('ui-caption-text'), div('ui-sound', '♫ ', title('ui-sound-title'), ' · ', artist('ui-sound-artist'))),
          bar('ui-clip-bar'),
          div('ui-nav', glyph('home'), glyph('search'), glyph('plus'), glyph('inbox'), glyph('user')),
        ),
      );
    } else if (device === 'desktop') {
      this.ui.replaceChildren(
        div(
          'ui-page',
          div('ui-page-bar', glyph('menu'), div('ui-page-search'), div('ui-page-dot')),
          div('ui-player', bar('ui-player-bar')),
          div('ui-page-info', title('ui-page-title'), div('ui-page-channel', div('ui-page-avatar', cover('ui-page-avatar-image')), artist('ui-page-artist')), div('ui-page-actions', div('ui-pill'), div('ui-pill'), div('ui-pill'))),
          div('ui-page-side', ...Array.from({ length: 5 }, () => div('ui-side-item', div('ui-side-thumb'), div('ui-side-lines', div('ui-line'), div('ui-line ui-line-short'))))),
        ),
      );
    } else {
      this.ui.replaceChildren();
    }
    this.live = device === 'off' ? null : { titles, artists, covers, bars, now, total, clocks, play };
  }
}
