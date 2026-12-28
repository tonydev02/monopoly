// The centre of the board and the corner props, all static: a low relief of Vietnam's S-shaped coast (sea to the east,
// the Mekong delta bulging at the bottom), the two card decks lying on the land, and one prop on each corner (design
// section 5.1). They merge into one mesh. Heights are in board units above the frame, which is at y = 0.
import { BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, Float32BufferAttribute } from 'three';
import type { Space } from '../rules/game-data.ts';
import { cornerPropCentre, type Point } from './layout.ts';
import { CREAM, INK, JADE, LACQUER, LAND, MOUNTAIN, PAPER, SEA, STONE, STRAW, WOOD } from './palette.ts';
import { merge, paint, rgb, type Rgb } from './parts.ts';
import { scooterParts } from './pieces.ts';
import { FONT_STACK } from './labels.ts';

/** The relief fills the middle of the board, inside the inner edge of the tiles. */
const RELIEF_EXTENT = 3.6;
/** Grid cells across the relief. Flat-shaded, so each cell is a facet of the low-poly coast. */
const RELIEF_CELLS = 44;
/** Heights: the sea lies just above the frame, the land is a low raised relief (design section 5.1). */
const SEA_TOP = 0.012;
const LAND_TOP = 0.07;
/** Width, on each side of the coast, of the soft edge where the land rises from the sea. */
const SHORE_HALF = 0.2;

/**
 * The coast, as control points (z, x): north at the top of the board (z = -3.6), south at the bottom (z = +3.6).
 * Land lies to the west (smaller x). The coast comes in from the east in the north, narrows to the middle, then
 * bulges east at the south, where the Mekong delta reaches into the sea.
 */
const COAST: readonly (readonly [number, number])[] = [
  [-3.6, 1.4],
  [-2.6, 0.4],
  [-1.4, -0.4],
  [0, -1.0],
  [1.2, -0.5],
  [2.2, 0.5],
  [3.0, 1.6],
  [3.6, 2.4],
];

/** The x of the coast at a z, by a Catmull-Rom curve through COAST (smooth, through every point). */
export function coastX(z: number): number {
  const clamped = Math.min(COAST[COAST.length - 1]![0], Math.max(COAST[0]![0], z));
  let k = 0;
  while (k < COAST.length - 2 && clamped > COAST[k + 1]![0]) k++;
  const [z0, x1] = COAST[k]!;
  const [z1, x2] = COAST[k + 1]!;
  const p0 = COAST[Math.max(0, k - 1)]![1];
  const p3 = COAST[Math.min(COAST.length - 1, k + 2)]![1];
  const t = (clamped - z0) / (z1 - z0);
  return (
    0.5 *
    (2 * x1 +
      (-p0 + x2) * t +
      (2 * p0 - 5 * x1 + 4 * x2 - p3) * t * t +
      (-p0 + 3 * x1 - 3 * x2 + p3) * t * t * t)
  );
}

/** Where the two card decks lie, and the calendar: all on the land. */
export const DECK_SPOTS: Readonly<Record<'li-xi' | 'chuyen-pho', Point>> = {
  'li-xi': { x: -2.2, z: -2.3 },
  'chuyen-pho': { x: -2.2, z: 1.9 },
};
export const CALENDAR_SPOT: Point = { x: -2.1, z: -0.1 };
/** Where the two dice rest, on the sea. */
export const DICE_SPOTS: readonly Point[] = [
  { x: 0.5, z: -0.9 },
  { x: 1.1, z: 0.1 },
];
/** The calendar is a flat board about one tile wide: large enough to read "Tháng 3" at the default zoom. */
export const CALENDAR_SIZE = { width: 1.0, depth: 0.6 } as const;
/** The calendar and the decks stand on the land at this height. */
export const LAND_LEVEL = LAND_TOP;

/** The relief: a grid of flat-shaded facets, raised on the land and fading to the sea at the soft shore. */
function reliefGeometry(): BufferGeometry {
  const n = RELIEF_CELLS;
  const step = (2 * RELIEF_EXTENT) / n;
  const sea = rgb(SEA);
  const land = rgb(LAND);
  const at = (i: number, j: number): { p: [number, number, number]; c: Rgb } => {
    const x = -RELIEF_EXTENT + i * step;
    const z = -RELIEF_EXTENT + j * step;
    // Positive on the land side of the coast, negative at sea; the shore is a smooth ramp across SHORE_HALF.
    const onLand = Math.min(1, Math.max(0, (coastX(z) - x + SHORE_HALF) / (2 * SHORE_HALF)));
    const t = onLand * onLand * (3 - 2 * onLand);
    return {
      p: [x, SEA_TOP + (LAND_TOP - SEA_TOP) * t, z],
      c: [sea[0] + (land[0] - sea[0]) * t, sea[1] + (land[1] - sea[1]) * t, sea[2] + (land[2] - sea[2]) * t],
    };
  };
  const positions: number[] = [];
  const colours: number[] = [];
  const push = (v: { p: [number, number, number]; c: Rgb }): void => {
    positions.push(...v.p);
    colours.push(...v.c);
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const a = at(i, j);
      const b = at(i + 1, j);
      const c = at(i + 1, j + 1);
      const d = at(i, j + 1);
      // Wound so that the top of each facet faces up (counter-clockwise seen from above).
      push(a);
      push(c);
      push(b);
      push(a);
      push(d);
      push(c);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A card deck: a stack of cards whose sides are the deck's colour, and a cream top card. */
function deckParts(colour: Rgb, spot: Point): BufferGeometry[] {
  return [
    paint(new BoxGeometry(0.36, 0.1, 0.5), colour, { x: spot.x, y: LAND_TOP + 0.05, z: spot.z }),
    paint(new BoxGeometry(0.34, 0.012, 0.48), rgb(CREAM), { x: spot.x, y: LAND_TOP + 0.106, z: spot.z }),
  ];
}

/** Arch at Khởi Hành: a bus station gate, two lacquer pillars under a cream beam with a sign on it. */
function archParts(x: number, z: number): BufferGeometry[] {
  return [
    paint(new BoxGeometry(0.06, 0.5, 0.06), rgb(LACQUER), { x: x - 0.32, y: 0.25, z }),
    paint(new BoxGeometry(0.06, 0.5, 0.06), rgb(LACQUER), { x: x + 0.32, y: 0.25, z }),
    paint(new BoxGeometry(0.76, 0.1, 0.08), rgb(CREAM), { x, y: 0.52, z }),
    paint(new BoxGeometry(0.4, 0.07, 0.02), rgb(INK), { x, y: 0.5, z: z + 0.04 }),
  ];
}

/** Three scooters at Kẹt Xe, in three colours, parked in a loose knot. */
function scooterKnotParts(x: number, z: number): BufferGeometry[] {
  const colours: readonly Rgb[] = [rgb(LACQUER), rgb(JADE), rgb(STRAW)];
  const spots = [
    { x: -0.16, z: -0.1 },
    { x: 0.14, z: -0.06 },
    { x: 0, z: 0.1 },
  ];
  return spots.flatMap((spot, i) => scooterParts(colours[i]!, { x: x + spot.x, y: 0, z: z + spot.z, s: 0.46 }));
}

/** A hammock café at Trạm Dừng Chân: four posts, a straw roof and a lacquer hammock slung between two of them. */
function hammockParts(x: number, z: number): BufferGeometry[] {
  const posts = [
    [-0.27, -0.14],
    [0.27, -0.14],
    [-0.27, 0.14],
    [0.27, 0.14],
  ] as const;
  return [
    ...posts.map(([dx, dz]) => paint(new CylinderGeometry(0.02, 0.02, 0.42, 6), rgb(WOOD), { x: x + dx, y: 0.21, z: z + dz })),
    paint(squashed(new ConeGeometry(0.4, 0.18, 4), 0.7), rgb(STRAW), { x, y: 0.51, z, ry: Math.PI / 4 }),
    paint(new BoxGeometry(0.46, 0.03, 0.22), rgb(LACQUER), { x, y: 0.26, z }),
  ];
}

/** A small mountain at Đèo Hải Vân, with a snow cap and a dark tunnel mouth on its near side. */
function mountainParts(x: number, z: number): BufferGeometry[] {
  return [
    paint(new ConeGeometry(0.36, 0.5, 7), rgb(MOUNTAIN), { x, y: 0.25, z }),
    paint(new ConeGeometry(0.13, 0.14, 7), rgb(CREAM), { x, y: 0.43, z }),
    paint(new BoxGeometry(0.22, 0.16, 0.06), rgb(STONE), { x, y: 0.08, z: z + 0.2 }),
  ];
}

/** Squashes a primitive across z, so a flat part keeps its band depth. */
function squashed(source: BufferGeometry, z: number): BufferGeometry {
  return source.scale(1, 1, z);
}

function cornerProp(space: Space, index: number): BufferGeometry[] {
  if (space.kind !== 'corner') return [];
  const at = cornerPropCentre(index);
  switch (space.corner) {
    case 'start':
      return archParts(at.x, at.z);
    case 'traffic-jam':
      return scooterKnotParts(at.x, at.z);
    case 'rest-stop':
      return hammockParts(at.x, at.z);
    case 'mountain-pass':
      return mountainParts(at.x, at.z);
  }
}

/** Everything static in the centre and at the corners, as one merged geometry. */
export function decorGeometry(spaces: readonly Space[]): BufferGeometry {
  const parts: BufferGeometry[] = [reliefGeometry()];
  parts.push(...deckParts(rgb(LACQUER), DECK_SPOTS['li-xi']));
  parts.push(...deckParts(rgb(JADE), DECK_SPOTS['chuyen-pho']));
  spaces.forEach((space, index) => parts.push(...cornerProp(space, index)));
  return merge(parts);
}

/** The month a round falls in: round 1 is January, every twelfth round is Tết (rule 1.5). */
export function monthOf(round: number): number {
  return ((round - 1) % 12) + 1;
}

/** The words on the calendar's face, in the interface language. */
export interface CalendarText {
  readonly tet: string;
  month(month: number): string;
  round(round: number): string;
}

/**
 * Paints the calendar's face on a canvas: the month, and the round. In a Tết round the face is lacquer red
 * and shows the Tết word. Needs a browser canvas; the rest of the table does not.
 */
export function paintCalendar(canvas: HTMLCanvasElement, round: number, tet: boolean, words: CalendarText): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available for the calendar');
  const { width, height } = canvas;
  const ink = tet ? PAPER : INK;
  ctx.fillStyle = tet ? LACQUER : PAPER;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = ink;
  ctx.lineWidth = height * 0.04;
  ctx.strokeRect(height * 0.04, height * 0.04, width - height * 0.08, height - height * 0.08);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${height * 0.36}px ${FONT_STACK}`;
  ctx.fillText(tet ? words.tet : words.month(monthOf(round)), width / 2, height * 0.52);
  ctx.font = `600 ${height * 0.16}px ${FONT_STACK}`;
  ctx.fillText(tet ? words.month(monthOf(round)) : words.round(round), width / 2, height * 0.86);
}
