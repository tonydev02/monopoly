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

/** A point on the table, in world units. The table lies in the XZ plane, centred on the origin. */
export interface Point {
  readonly x: number;
  readonly z: number;
}

/** The corner spaces (Khởi Hành and the three after it) sit at 0, 9, 18 and 27. */
export function isCorner(index: number): boolean {
  return index % PER_SIDE === 0;
}

/**
 * Which way a tile's name moves, as a unit step on each axis. The camera looks from +z, so the rows along the
 * bottom and top edges move their names toward the camera (+z), and the columns move theirs toward the outer edge.
 * A corner moves its name toward the camera and outward along x.
 */
export function nameDirection(index: number): Point {
  if (isCorner(index)) return { x: Math.sign(cellCentre(index).x), z: 1 };
  switch (cellOf(index).side) {
    case 0:
    case 2:
      return { x: 0, z: 1 };
    case 1:
      return { x: -1, z: 0 };
    default:
      return { x: 1, z: 0 };
  }
}

/**
 * Which way a tile's pieces and buildings stand from its centre: the opposite of the name on the rows (so they
 * sit further from the camera than the name, and their height projects onto nothing), and inward on the columns.
 */
export function pieceDirection(index: number): Point {
  if (isCorner(index)) return { x: -Math.sign(cellCentre(index).x), z: -1 };
  switch (cellOf(index).side) {
    case 0:
    case 2:
      return { x: 0, z: -1 };
    case 1:
      return { x: 1, z: 0 };
    default:
      return { x: -1, z: 0 };
  }
}

/**
 * Where a token stands on a tile, by seat (0 to 3). Pieces and buildings sit on the inner side of a street,
 * where the group strip is; the name sits on the outer side, so nothing stands in front of a label.
 * Corners keep their name in the outer quadrant and the pieces in the inner one.
 */
const STREET_SLOTS: readonly { readonly along: number; readonly inward: number }[] = [
  { along: -0.34, inward: 0.36 },
  { along: 0.34, inward: 0.36 },
  { along: -0.34, inward: 0.26 },
  { along: 0.34, inward: 0.26 },
];
const CORNER_SLOTS: readonly { readonly x: number; readonly z: number }[] = [
  { x: 0.38, z: 0.38 },
  { x: 0.38, z: 0.12 },
  { x: 0.12, z: 0.38 },
  { x: 0.38, z: 0.0 },
];
/** Depth of a building's centre on a street, measured from the tile's centre in its piece direction. */
const BUILDING_INWARD = 0.33;
/** Centre of a corner's prop, measured from the corner's centre on both axes in its piece direction. */
const CORNER_PROP_INWARD = 0.18;
/**
 * Label placement, as shares of the label cell. A street's name is wider along the edge than across it, so it
 * clears the group strip on the inner edge and leaves room for the pieces behind it. A corner's name is square.
 */
const STREET_LABEL = { shift: 0.12, along: 0.66, across: 0.46 } as const;
const CORNER_LABEL = { shift: 0.22, along: 0.44, across: 0.44 } as const;
/** The group strip runs along the inner edge of a street, this far in (world units). */
export const STRIP_DEPTH = 0.14;

/** A point `inward` units from a tile's centre in its piece direction, and `along` units across it. */
function pieceOffset(index: number, along: number, inward: number): Point {
  const centre = cellCentre(index);
  const dir = pieceDirection(index);
  return { x: centre.x + dir.x * inward + dir.z * along, z: centre.z + dir.z * inward + dir.x * along };
}

export function tokenSlot(index: number, seat: number): Point {
  if (!Number.isInteger(seat) || seat < 0 || seat > 3) throw new RangeError(`seat ${seat} is outside 0..3`);
  if (isCorner(index)) {
    const slot = CORNER_SLOTS[seat]!;
    const centre = cellCentre(index);
    const dir = pieceDirection(index);
    return { x: centre.x + dir.x * slot.x, z: centre.z + dir.z * slot.z };
  }
  const slot = STREET_SLOTS[seat]!;
  return pieceOffset(index, slot.along, slot.inward);
}

/** Centre of a street's building footprint. */
export function buildingAnchor(index: number): Point {
  return pieceOffset(index, 0, BUILDING_INWARD);
}

/** Centre of a corner's prop. */
export function cornerPropCentre(index: number): Point {
  const centre = cellCentre(index);
  const dir = pieceDirection(index);
  return { x: centre.x + dir.x * CORNER_PROP_INWARD, z: centre.z + dir.z * CORNER_PROP_INWARD };
}

/**
 * Where the name sits in its label cell, in cell fractions (x to the right, y down, as on the canvas), and the size
 * of its box in the same fractions. The board's +x is the canvas's right and its +z is down.
 */
export function labelPlacement(index: number): {
  readonly dx: number;
  readonly dy: number;
  readonly width: number;
  readonly height: number;
} {
  const dir = nameDirection(index);
  if (isCorner(index)) {
    const rule = CORNER_LABEL;
    return { dx: dir.x * rule.shift, dy: dir.z * rule.shift, width: rule.along, height: rule.across };
  }
  const rule = STREET_LABEL;
  // Along the edge: x on a row, z on a column. Across it: the other axis.
  const alongX = dir.z !== 0;
  return {
    dx: dir.x * rule.shift,
    dy: dir.z * rule.shift,
    width: alongX ? rule.along : rule.across,
    height: alongX ? rule.across : rule.along,
  };
}

/** The group strip on a street: its band along the inner edge, in world units. Streets only. */
export function stripBand(index: number): { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number } {
  const centre = cellCentre(index);
  const dir = pieceDirection(index);
  if (dir.z !== 0) {
    // A row: the strip runs the full width of the tile, and STRIP_DEPTH deep from its inner edge.
    const inner = centre.z + dir.z * 0.5;
    const outer = inner - dir.z * STRIP_DEPTH;
    return { x0: centre.x - 0.5, x1: centre.x + 0.5, z0: Math.min(inner, outer), z1: Math.max(inner, outer) };
  }
  const inner = centre.x + dir.x * 0.5;
  const outer = inner - dir.x * STRIP_DEPTH;
  return { x0: Math.min(inner, outer), x1: Math.max(inner, outer), z0: centre.z - 0.5, z1: centre.z + 0.5 };
}
