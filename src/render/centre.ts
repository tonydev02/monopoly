// The centre of the board and the corner props, all static: a low relief of the S-shaped coastline, the two card
// decks lying on it, and one small prop on each corner (design section 5.1). They merge into one mesh.
import { BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Shape } from 'three';
import type { Space } from '../rules/game-data.ts';
import { cornerPropCentre, type Point } from './layout.ts';
import { CREAM, INK, JADE, LACQUER, LAND, MOUNTAIN, PAPER, SEA, STONE, STRAW, WOOD } from './palette.ts';
import { merge, paint, rgb, type Rgb } from './parts.ts';
import { scooterParts } from './pieces.ts';
import { FONT_STACK } from './labels.ts';

/** The coastline is a tanh curve: land lies on the far side of it. Its height is z = COAST_HEIGHT * tanh(COAST_STEEPNESS * x). */
const COAST_HEIGHT = 2;
const COAST_STEEPNESS = 1.5;
/** The relief fills the middle of the board, inside the inner edge of the tiles (at 4). */
const RELIEF_EXTENT = 3.6;
const SEA_TOP = 0.02;
const LAND_TOP = 0.06;

/** Where the two card decks lie, and the calendar, on the land. */
export const DECK_SPOTS: Readonly<Record<'li-xi' | 'chuyen-pho', Point>> = {
  'li-xi': { x: 1.8, z: 2.5 },
  'chuyen-pho': { x: -1.9, z: 0.6 },
};
export const CALENDAR_SPOT: Point = { x: 0.4, z: 1.1 };
/** Where the two dice rest, on the sea. */
export const DICE_SPOTS: readonly Point[] = [
  { x: -0.5, z: -1.6 },
  { x: 0.5, z: -1.3 },
];
export const CALENDAR_SIZE = { width: 0.5, depth: 0.36 } as const;

export function coastZ(x: number): number {
  return COAST_HEIGHT * Math.tanh(COAST_STEEPNESS * x);
}

/** The land: the area beyond the coast, raised to LAND_TOP. The shape is drawn in (x, -z) and turned flat. */
function landGeometry(): BufferGeometry {
  const shape = new Shape();
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const x = -RELIEF_EXTENT + (2 * RELIEF_EXTENT * i) / steps;
    const z = coastZ(x);
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  }
  shape.lineTo(RELIEF_EXTENT, -RELIEF_EXTENT);
  shape.lineTo(-RELIEF_EXTENT, -RELIEF_EXTENT);
  shape.closePath();
  const extruded = new ExtrudeGeometry(shape, { depth: LAND_TOP, bevelEnabled: false });
  return paint(extruded, rgb(LAND), { rx: -Math.PI / 2 });
}

function seaGeometry(): BufferGeometry {
  const size = RELIEF_EXTENT * 2 + 0.3;
  return paint(new BoxGeometry(size, SEA_TOP, size), rgb(SEA), { y: SEA_TOP / 2 });
}

/** A card deck: a coloured base, and a cream top of cards. `colour` marks which deck it is. */
function deckParts(colour: Rgb, spot: Point): BufferGeometry[] {
  return [
    paint(new BoxGeometry(0.42, 0.04, 0.56), colour, { x: spot.x, y: LAND_TOP + 0.02, z: spot.z }),
    paint(new BoxGeometry(0.4, 0.03, 0.54), rgb(CREAM), { x: spot.x, y: LAND_TOP + 0.055, z: spot.z }),
  ];
}

/** Arch at Khởi Hành: a bus station gate, two lacquer pillars under a cream beam with a sign. */
function archParts(x: number, z: number): BufferGeometry[] {
  return [
    paint(new BoxGeometry(0.025, 0.18, 0.025), rgb(LACQUER), { x: x - 0.075, y: 0.09, z }),
    paint(new BoxGeometry(0.025, 0.18, 0.025), rgb(LACQUER), { x: x + 0.075, y: 0.09, z }),
    paint(new BoxGeometry(0.19, 0.045, 0.025), rgb(CREAM), { x, y: 0.2, z }),
    paint(new BoxGeometry(0.1, 0.025, 0.02), rgb(INK), { x, y: 0.18, z: z + 0.015 }),
  ];
}

/** A small knot of three scooters at Kẹt Xe, in three colours. */
function scooterKnotParts(x: number, z: number): BufferGeometry[] {
  const colours: readonly Rgb[] = [rgb(LACQUER), rgb(JADE), rgb(STRAW)];
  const spots = [
    { x: -0.05, z: 0.03 },
    { x: 0.05, z: -0.02 },
    { x: 0, z: -0.06 },
  ];
  return spots.flatMap((spot, i) => scooterParts(colours[i]!, { x: x + spot.x, y: 0, z: z + spot.z, s: 0.55 }));
}

/** A hammock café at Trạm Dừng Chân: four posts, a straw roof and a lacquer hammock. */
function hammockParts(x: number, z: number): BufferGeometry[] {
  const posts = [
    [-0.08, -0.06],
    [0.08, -0.06],
    [-0.08, 0.06],
    [0.08, 0.06],
  ] as const;
  return [
    ...posts.map(([dx, dz]) => paint(new CylinderGeometry(0.012, 0.012, 0.2, 5), rgb(WOOD), { x: x + dx, y: 0.1, z: z + dz })),
    paint(new ConeGeometry(0.12, 0.06, 4), rgb(STRAW), { x, y: 0.23, z, ry: Math.PI / 4 }),
    paint(new BoxGeometry(0.14, 0.012, 0.04), rgb(LACQUER), { x, y: 0.11, z }),
  ];
}

/** A small mountain at Đèo Hải Vân, with a snow cap and a dark tunnel mouth on its near side. */
function mountainParts(x: number, z: number): BufferGeometry[] {
  return [
    paint(new ConeGeometry(0.11, 0.17, 6), rgb(MOUNTAIN), { x, y: 0.085, z }),
    paint(new ConeGeometry(0.045, 0.04, 6), rgb(CREAM), { x, y: 0.16, z }),
    paint(new BoxGeometry(0.06, 0.05, 0.02), rgb(STONE), { x, y: 0.045, z: z + 0.1 }),
  ];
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
  const parts: BufferGeometry[] = [seaGeometry(), landGeometry()];
  parts.push(...deckParts(rgb(LACQUER), DECK_SPOTS['li-xi']));
  parts.push(...deckParts(rgb(JADE), DECK_SPOTS['chuyen-pho']));
  spaces.forEach((space, index) => parts.push(...cornerProp(space, index)));
  return merge(parts);
}

/** The month a round falls in: round 1 is January, every twelfth round is Tết (rule 1.5). */
export function monthOf(round: number): number {
  return ((round - 1) % 12) + 1;
}

/**
 * Paints the calendar's face on a canvas: the month, and the round. In a Tết round the face is lacquer red
 * and says Tết. Needs a browser canvas; the rest of the table does not.
 */
export function paintCalendar(canvas: HTMLCanvasElement, round: number, tet: boolean): void {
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
  ctx.font = `700 ${height * 0.42}px ${FONT_STACK}`;
  ctx.fillText(tet ? 'Tết' : `Tháng ${monthOf(round)}`, width / 2, height * 0.52);
  ctx.font = `600 ${height * 0.16}px ${FONT_STACK}`;
  ctx.fillText(tet ? `Tháng ${monthOf(round)}` : `Vòng ${round}`, width / 2, height * 0.86);
}
