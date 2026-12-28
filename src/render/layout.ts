// Where each space sits on the board. Pure numbers: no DOM, no Three.js, so the tests can run in Node.
//
// The board is a 10 x 10 grid of cells. The 36 spaces run clockwise around the outer ring,
// nine per side; each corner space starts its side (indices 0, 9, 18 and 27).
// World units: one cell is 1 unit, and the board is centred on the origin in the XZ plane.
//
// Each street tile is split into three bands across its depth (design section 5.1), each on its own side:
//   - the group strip, on the inner edge (STRIP_DEPTH deep);
//   - the name, in a band on the outer side of the tile (the side nearest the camera on the bottom edge);
//   - the pieces and buildings, in the band between them.
// On the top row the name and the strip swap sides: the name stays on the side nearest the camera, so the pieces
// stand behind it (further from the camera), and the strip stays on the inner edge.

/** The gap left between neighbouring tiles, and the tile's half-width without it. */
export const TILE_GAP = 0.06;
/** The height of a tile's top above the board's frame: a tile is inlaid, so its walls show from the camera. */
export const TILE_TOP = 0.04;
export const TILE_HALF = (1 - TILE_GAP) / 2;
export const TILE_SIZE = 2 * TILE_HALF;
/** How far an owner mark's centre is from its tile's centre, along each axis (world units). */
export const OWNER_MARK_OFFSET = 0.3;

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
 * Which way a tile's name lies from its centre, as a unit step. The camera looks from +z, so a name moves toward the
 * camera (+z) on the bottom and top rows, and outward on the columns. A corner's name always lies on the +z edge.
 */
export function nameDirection(index: number): Point {
  if (isCorner(index)) return { x: 0, z: 1 };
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
 * Which way a tile's pieces and buildings lie from its centre: the opposite of the name. Pieces stand further from
 * the camera than the name, so they never cover it.
 */
export function pieceDirection(index: number): Point {
  const name = nameDirection(index);
  return { x: -name.x, z: -name.z };
}

/** Distances from a street tile's centre, along its name and piece directions, and the depth of each band. */
interface Bands {
  readonly nameAt: number;
  readonly nameDepth: number;
  readonly pieceAt: number;
  readonly pieceDepth: number;
  /** Distance between the two seat rows on the piece band. */
  readonly rowStep: number;
}

/**
 * The bands of a street. On the bottom and the columns the name is outermost and the pieces sit beside the strip.
 * On the top row the strip is on the name's side, so the name takes the band next to it and the pieces go outward.
 */
const STREET_BANDS: Readonly<Record<'name-outer' | 'name-inner', Bands>> = {
  'name-outer': { nameAt: 0.26, nameDepth: 0.4, pieceAt: 0.17, pieceDepth: 0.4, rowStep: 0.14 },
  'name-inner': { nameAt: 0.12, nameDepth: 0.42, pieceAt: 0.27, pieceDepth: 0.38, rowStep: 0.1 },
};

/** The group strip on the inner edge of a street, this far in from the tile's edge (world units). */
export const STRIP_DEPTH = 0.14;
/** The longest a name's line runs across its tile (world units): what is left of the tile at each end. */
const NAME_RUN = 0.84;

function bandsOf(index: number): Bands {
  return cellOf(index).side === 2 ? STREET_BANDS['name-inner'] : STREET_BANDS['name-outer'];
}

/** A point `along` units across a tile from its centre, and `inward` units along the piece direction. */
function pieceOffset(index: number, across: number, along: number): Point {
  const centre = cellCentre(index);
  const dir = pieceDirection(index);
  return { x: centre.x + dir.x * along + dir.z * across, z: centre.z + dir.z * along + dir.x * across };
}

/**
 * Where a token stands on a tile, by seat (0 to 3). Two seats share each row across the tile, and the two rows lie one
 * behind the other on the piece side. A token is about 60 percent of a tile wide, so two side by side overlap a little.
 */
const STREET_SLOTS: readonly { readonly across: number; readonly row: number }[] = [
  { across: -0.17, row: 0 },
  { across: 0.17, row: 0 },
  { across: -0.17, row: 1 },
  { across: 0.17, row: 1 },
];
const CORNER_SLOTS: readonly { readonly x: number; readonly z: number }[] = [
  { x: -0.17, z: -0.2 },
  { x: 0.17, z: -0.2 },
  { x: -0.17, z: 0.0 },
  { x: 0.17, z: 0.0 },
];

/** Corner prop: its centre on the piece side of the tile, and the name band on the +z edge. */
const CORNER_PROP_ALONG = -0.1;
const CORNER_NAME = { z: 0.335, depth: 0.27, width: 0.84 } as const;

export function tokenSlot(index: number, seat: number): Point {
  if (!Number.isInteger(seat) || seat < 0 || seat > 3) throw new RangeError(`seat ${seat} is outside 0..3`);
  if (isCorner(index)) {
    const slot = CORNER_SLOTS[seat]!;
    const centre = cellCentre(index);
    return { x: centre.x + slot.x, z: centre.z + CORNER_PROP_ALONG + slot.z };
  }
  const slot = STREET_SLOTS[seat]!;
  const bands = bandsOf(index);
  return pieceOffset(index, slot.across, bands.pieceAt + bands.rowStep * (slot.row - 0.5));
}

/**
 * How a token turns on a tile: a token is wide across x, so on a column (sides 1 and 3) it turns a quarter, to be
 * wide along the edge it stands on.
 */
export function tokenYaw(index: number): number {
  const side = cellOf(index).side;
  return !isCorner(index) && (side === 1 || side === 3) ? Math.PI / 2 : 0;
}

/** Centre of a street's building footprint. */
export function buildingAnchor(index: number): Point {
  return pieceOffset(index, 0, bandsOf(index).pieceAt);
}

/**
 * Where a space's owner mark sits: a small square at one corner of its tile, away from the tokens (which stand on the
 * middle of the tile) and from the building (which stands on the piece band). The same corner on every tile.
 */
export function ownerMarkCentre(index: number): Point {
  const centre = cellCentre(index);
  return { x: centre.x - OWNER_MARK_OFFSET, z: centre.z - OWNER_MARK_OFFSET };
}

/** Centre of a corner's prop. */
export function cornerPropCentre(index: number): Point {
  const centre = cellCentre(index);
  return { x: centre.x, z: centre.z + CORNER_PROP_ALONG };
}

/**
 * Where a name sits, in world units from the tile's centre (x right, z toward the camera), and the size of its box.
 * `turn` is 1 when the name runs along the column, so a column's name reads up the board (a quarter turn).
 */
export function labelPlacement(index: number): {
  readonly dx: number;
  readonly dz: number;
  readonly width: number;
  readonly height: number;
  readonly turn: 0 | 1;
} {
  if (isCorner(index)) {
    return { dx: 0, dz: CORNER_NAME.z, width: CORNER_NAME.width, height: CORNER_NAME.depth, turn: 0 };
  }
  const dir = nameDirection(index);
  const bands = bandsOf(index);
  // The name's band is `nameDepth` deep, measured along nameDirection; the text runs for `run` across the tile.
  const run = NAME_RUN;
  const alongRows = dir.z !== 0;
  return {
    dx: dir.x * bands.nameAt,
    dz: dir.z * bands.nameAt,
    width: alongRows ? run : bands.nameDepth,
    height: alongRows ? bands.nameDepth : run,
    turn: alongRows ? 0 : 1,
  };
}

/** The group strip on a street: its band along the inner edge, in world units. Streets only. */
export function stripBand(index: number): { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number } {
  const centre = cellCentre(index);
  const x0 = centre.x - TILE_HALF;
  const x1 = centre.x + TILE_HALF;
  const z0 = centre.z - TILE_HALF;
  const z1 = centre.z + TILE_HALF;
  switch (innerEdge(cellOf(index).side)) {
    case 'z0':
      return { x0, x1, z0, z1: z0 + STRIP_DEPTH };
    case 'z1':
      return { x0, x1, z0: z1 - STRIP_DEPTH, z1 };
    case 'x0':
      return { x0, x1: x0 + STRIP_DEPTH, z0, z1 };
    default:
      return { x0: x1 - STRIP_DEPTH, x1, z0, z1 };
  }
}
