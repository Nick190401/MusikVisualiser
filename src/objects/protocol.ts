/** Messages between the page and the object detection worker. */

export interface DetectionRequest {
  /** RGBA pixels of the picture, scaled down to at most {@link DETECTION_SIDE} pixels. */
  readonly pixels: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  /** Path on this site of the folder that holds the model files. */
  readonly modelBase: string;
}

export interface DetectedSegment {
  /** COCO panoptic category id, see labels.ts. */
  readonly category: number;
  readonly score: number;
  /** Alpha per pixel of the request picture: 255 inside the segment, soft at its edge. */
  readonly mask: Uint8Array;
}

export type DetectionMessage =
  | { readonly type: 'loading'; readonly loaded: number; readonly total: number }
  | { readonly type: 'analyzing' }
  | { readonly type: 'result'; readonly segments: readonly DetectedSegment[] }
  | { readonly type: 'error'; readonly message: string };

/** Served from public/models (see scripts/fetch-model.mjs), never from another site. */
export const DETECTION_MODEL = 'Xenova/detr-resnet-50-panoptic';

/** Longest side of the picture the model looks at; masks come back at this size. */
export const DETECTION_SIDE = 640;
