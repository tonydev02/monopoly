// The default camera: how far the board stands from the view so that it fills the screen. Pure Three.js maths, no DOM,
// so the tests can run in Node. The board is measured by projecting its slab and the height of its buildings.
import { PerspectiveCamera, Vector3 } from 'three';
import { SLAB_HALF } from './board-geometry.ts';

/** The board's bounding box, as a share of the viewport: at most this much of the height (the smaller side on a laptop). */
export const FRAME_HEIGHT_SHARE = 0.85;
/** ... and at most this much of the width (on a phone in portrait, the width is the side that fills). */
export const FRAME_WIDTH_SHARE = 0.95;
/** The height that the box must hold: a hotel stands about this high, in board units. */
export const FRAME_TOP = 1.5;

export interface Shares {
  readonly width: number;
  readonly height: number;
}

/** The board's projected box in normalised device coordinates (-1 to 1 on both axes). */
export interface Box {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/**
 * The board's projected box for a camera `distance` away on the elevation line (the camera looks at the origin
 * from +z, lifted by `elevationRadians`). Covers the slab and the height of the tallest building.
 */
export function boardBox(distance: number, aspect: number, fovDegrees: number, elevationRadians: number): Box {
  const camera = new PerspectiveCamera(fovDegrees, aspect, 0.1, 200);
  camera.position.set(0, Math.sin(elevationRadians) * distance, Math.cos(elevationRadians) * distance);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const x of [-SLAB_HALF, SLAB_HALF]) {
    for (const y of [0, FRAME_TOP]) {
      for (const z of [-SLAB_HALF, SLAB_HALF]) {
        const p = new Vector3(x, y, z).project(camera);
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
    }
  }
  return { minX, maxX, minY, maxY };
}

/** The board's box as shares of the viewport (a span of 2 in normalised coordinates is the whole viewport). */
export function boardShare(distance: number, aspect: number, fovDegrees: number, elevationRadians: number): Shares {
  const box = boardBox(distance, aspect, fovDegrees, elevationRadians);
  return { width: (box.maxX - box.minX) / 2, height: (box.maxY - box.minY) / 2 };
}

/**
 * The vertical shift, in pixels, to pass to `camera.setViewOffset` so the board's box is centred on the viewport.
 * Perspective makes the near rows larger, so the box sits low on a plain look at the origin; shifting the view keeps
 * the orbit pivot at the board's centre.
 */
export function centringOffset(distance: number, aspect: number, fovDegrees: number, elevationRadians: number, viewHeight: number): number {
  const box = boardBox(distance, aspect, fovDegrees, elevationRadians);
  const centre = (box.minY + box.maxY) / 2;
  return (-centre * viewHeight) / 2;
}

/**
 * The smallest camera distance at which the board fits both limits: the largest view of the board that still
 * keeps it inside the frame. Shares fall as the distance grows, so a bisection finds the edge.
 */
export function fitDistance(aspect: number, fovDegrees: number, elevationRadians: number): number {
  const fits = (distance: number): boolean => {
    const share = boardShare(distance, aspect, fovDegrees, elevationRadians);
    return share.height <= FRAME_HEIGHT_SHARE && share.width <= FRAME_WIDTH_SHARE;
  };
  let near = 1;
  let far = 60;
  for (let step = 0; step < 40; step++) {
    const middle = (near + far) / 2;
    if (fits(middle)) far = middle;
    else near = middle;
  }
  return far;
}
