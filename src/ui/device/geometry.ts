// Where the preview sits when it is shown inside a device: a desktop video page or a phone.
// Pure geometry in stage pixels, so the shell only positions elements and sizes the canvas.

export const PREVIEW_DEVICES = ['auto', 'off', 'desktop', 'phone-music', 'phone-clip'] as const;
export type PreviewDevice = (typeof PREVIEW_DEVICES)[number];
export type Device = Exclude<PreviewDevice, 'auto'>;
export type Goal = 'video' | 'clip' | 'canvas' | 'live';
export type Aspect = '16:9' | '9:16' | '1:1' | '4:5' | '21:9' | 'fill';

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface DeviceContext {
  /** The goal chosen in the studio; null where there is none. */
  readonly goal: Goal | null;
  readonly aspect: Aspect;
  readonly stageWidth: number;
  readonly fullscreen: boolean;
  /** The interface is hidden ("H"), e.g. for live visuals. */
  readonly uiHidden: boolean;
}

export interface DeviceGeometry {
  /** The device's body (bezel or monitor); null without a device. */
  readonly frame: Rect | null;
  /** The device's screen. */
  readonly screen: Rect;
  /** The part of the screen that shows the video: all of a phone, the player on a desktop page. */
  readonly view: Rect;
  /** Where the visual is drawn; it can reach past `view`, which then crops it. */
  readonly canvas: Rect;
}

// Current phones are about 19.5:9 tall, so a 9:16 Canvas fills the height and loses its sides.
export const PHONE_SCREEN = 9 / 19.5;
// Bezel around a phone screen, as a share of the screen's width.
const PHONE_BEZEL = 0.035;
// A short-video app keeps its tab bar below the video: about this share of the screen.
const CLIP_NAV = 0.075;
// Desktop: a 16:10 monitor, a thin bezel, a chin and a stand below it.
const MONITOR_SCREEN = 16 / 10;
const MONITOR_BEZEL = 0.012;
const MONITOR_CHIN = 0.03;
const MONITOR_STAND = 0.14;
// The video page: a top bar, a margin and a 16:9 player taking two thirds of the width.
const PAGE_BAR = 0.065;
const PAGE_MARGIN = 0.03;
const PAGE_PLAYER = 0.66;
// Room around a device so it never touches the stage's edges.
const STAGE_MARGIN = 0.05;
// Below this stage width a device would make the preview too small to judge.
export const MIN_DEVICE_STAGE = 560;

/** Which device to show: the user's choice, or for "auto" the one that fits the goal and format. */
export function resolveDevice(setting: PreviewDevice, context: DeviceContext): Device {
  if (context.fullscreen || context.uiHidden || context.stageWidth < MIN_DEVICE_STAGE) return 'off';
  if (setting !== 'auto') return setting;
  if (context.goal === 'live' || context.aspect === 'fill') return 'off';
  if (context.goal === 'canvas') return 'phone-music';
  if (context.aspect === '9:16') return 'phone-clip';
  if (context.aspect === '16:9' || context.aspect === '21:9') return 'desktop';
  return 'off';
}

/** The largest rect of `ratio` (width / height) inside `area`, centred. */
export function contain(area: Rect, ratio: number): Rect {
  const w = Math.min(area.w, area.h * ratio);
  const h = w / ratio;
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
}

/** The smallest rect of `ratio` that covers `area`, centred. */
export function cover(area: Rect, ratio: number): Rect {
  const w = Math.max(area.w, area.h * ratio);
  const h = w / ratio;
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
}

function inset(rect: Rect, left: number, top: number, right: number, bottom: number): Rect {
  return { x: rect.x + left, y: rect.y + top, w: rect.w - left - right, h: rect.h - top - bottom };
}

/**
 * Lays out `device` on a stage of `width`×`height` for a visual of `ratio`. A device keeps
 * `reserveTop` pixels free at the top of the stage, e.g. for a control lying over it there.
 */
export function deviceGeometry(device: Device, width: number, height: number, ratio: number, reserveTop = 0): DeviceGeometry {
  const stage: Rect = { x: 0, y: 0, w: width, h: height };
  if (device === 'off') {
    const canvas = contain(stage, ratio);
    return { frame: null, screen: canvas, view: canvas, canvas };
  }
  const margin = STAGE_MARGIN * Math.min(width, height);
  const area = inset(stage, margin, Math.max(margin, reserveTop), margin, margin);

  if (device === 'desktop') {
    // Body = screen + bezel + chin; the stand hangs below it.
    const bodyRatio = (1 + 2 * MONITOR_BEZEL) / (1 / MONITOR_SCREEN + 2 * MONITOR_BEZEL + MONITOR_CHIN + MONITOR_STAND);
    const outer = contain(area, bodyRatio);
    const screenW = outer.w / (1 + 2 * MONITOR_BEZEL);
    const bezel = screenW * MONITOR_BEZEL;
    const screen: Rect = { x: outer.x + bezel, y: outer.y + bezel, w: screenW, h: screenW / MONITOR_SCREEN };
    const frame: Rect = { x: outer.x, y: outer.y, w: outer.w, h: screen.h + 2 * bezel + screenW * MONITOR_CHIN };
    const playerW = screen.w * PAGE_PLAYER;
    const view: Rect = {
      x: screen.x + screen.w * PAGE_MARGIN,
      y: screen.y + screen.h * PAGE_BAR + screen.w * PAGE_MARGIN * 0.5,
      w: playerW,
      h: (playerW * 9) / 16,
    };
    // A player shows every format whole, with bars where it does not fit.
    return { frame, screen, view, canvas: contain(view, ratio) };
  }

  const bodyRatio = (PHONE_SCREEN * (1 + 2 * PHONE_BEZEL)) / (1 + 2 * PHONE_BEZEL * PHONE_SCREEN);
  const frame = contain(area, bodyRatio);
  const bezel = (frame.w / (1 + 2 * PHONE_BEZEL)) * PHONE_BEZEL;
  const screen = inset(frame, bezel, bezel, bezel, bezel);
  const view = device === 'phone-clip' ? inset(screen, 0, 0, 0, screen.h * CLIP_NAV) : screen;
  // Like the apps: the video fills the screen and long phones lose its sides.
  return { frame, screen, view, canvas: cover(view, ratio) };
}
