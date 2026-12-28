// Where each space sits on the board. Pure numbers: no DOM, no Three.js, so the tests can run in Node.
//
// The board is a 10 x 10 grid of cells. The 36 spaces run clockwise around the outer ring,
// nine per side; each corner space starts its side (indices 0, 9, 18 and 27).
// World units: one cell is 1 unit, and the board is centred on the origin in the XZ plane.

export const GRID = 10;
export const HALF = GRID / 2;
export const SPACE_COUNT = 36;
export const PER_SIDE = SPACE_COUNT / 4;

/** Side 0 is the bottom edge (nearest the default camera), then clockwise: left, top, right. */
export type Side = 0 | 1 | 2 | 3;

export interface Cell {
  readonly side: Side;
  /** Grid column and row, each 0 to 9. */
  readonly gx: number;
  readonly gz: number;
}

/** Cell of a space index, 0 to 35. */
export function cellOf(index: number): Cell {
  if (!Number.isInteger(index) || index < 0 || index >= SPACE_COUNT) {
    throw new RangeError(`space index ${index} is outside 0..${SPACE_COUNT - 1}`);
  }
  const side = Math.floor(index / PER_SIDE) as Side;
  const j = index % PER_SIDE;
  switch (side) {
    case 0:
      return { side, gx: GRID - 1 - j, gz: GRID - 1 };
    case 1:
      return { side, gx: 0, gz: GRID - 1 - j };
    case 2:
      return { side, gx: j, gz: 0 };
    default:
      return { side, gx: GRID - 1, gz: j };
  }
}

export interface Rect {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

/** The full cell, in world units. */
export function cellRect(index: number): Rect {
  const { gx, gz } = cellOf(index);
  return { x0: gx - HALF, x1: gx - HALF + 1, z0: gz - HALF, z1: gz - HALF + 1 };
}

/** The cell's centre, in world units. */
export function cellCentre(index: number): { x: number; z: number } {
  const { x0, x1, z0, z1 } = cellRect(index);
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
}

/** Which edge of a cell faces the middle of the board: the edge a group strip is drawn on. */
export function innerEdge(side: Side): 'x0' | 'x1' | 'z0' | 'z1' {
  switch (side) {
    case 0:
      return 'z0';
    case 1:
      return 'x1';
    case 2:
      return 'z1';
    default:
      return 'x0';
  }
}

// Label sheet: one square canvas holding one label per space, in a 6 x 6 grid of cells.
// The bottom-right corner is kept white; flat colour strips sample it, so one material serves both.
export const SHEET_PX = 2048;
export const SHEET_CELLS = 6;
export const SHEET_CELL_PX = 336;
export const WHITE_PATCH = { x0: 2024, y0: 2024, x1: 2044, y1: 2044 } as const;

export interface UvRect {
  readonly u0: number;
  readonly u1: number;
  /** Lower and upper V. Canvas row 0 is the top of the texture, which is V = 1. */
  readonly v0: number;
  readonly v1: number;
}

/** The part of the label sheet that belongs to a space. */
export function labelUv(index: number): UvRect {
  if (!Number.isInteger(index) || index < 0 || index >= SPACE_COUNT) {
    throw new RangeError(`space index ${index} is outside 0..${SPACE_COUNT - 1}`);
  }
  const col = index % SHEET_CELLS;
  const row = Math.floor(index / SHEET_CELLS);
  return {
    u0: (col * SHEET_CELL_PX) / SHEET_PX,
    u1: ((col + 1) * SHEET_CELL_PX) / SHEET_PX,
    v0: 1 - ((row + 1) * SHEET_CELL_PX) / SHEET_PX,
    v1: 1 - (row * SHEET_CELL_PX) / SHEET_PX,
  };
}

export function whitePatchUv(): { u: number; v: number } {
  const u = (WHITE_PATCH.x0 + WHITE_PATCH.x1) / 2 / SHEET_PX;
  const v = 1 - (WHITE_PATCH.y0 + WHITE_PATCH.y1) / 2 / SHEET_PX;
  return { u, v };
}
