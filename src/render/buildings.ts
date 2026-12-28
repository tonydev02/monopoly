// The buildings a street can hold, by build level (rule 1.6): a quán at level 1, a tube house of two floors at
// level 2, four floors at level 3 and a hotel at level 4. Each is one geometry drawn with instancing. The walls are
// white in the geometry, so an instance colour (a pastel, or the city colour for the quán's parasol) tints them.
// Sizes are in board units (one tile is one unit): a four-floor tube house is about one tile high and three times as
// tall as it is wide, and a hotel is taller still (design section 5.1).
import { BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry } from 'three';
import { CREAM, INK, LACQUER, STRAW, WOOD } from './palette.ts';
import { merge, paint, rgb } from './parts.ts';

export type BuildKind = 'quan' | 'tube-2' | 'tube-4' | 'hotel';

/** The kind shown at each build level 1 to 4. Level 0 shows nothing. */
export const KIND_BY_LEVEL: Readonly<Record<number, BuildKind>> = { 1: 'quan', 2: 'tube-2', 3: 'tube-4', 4: 'hotel' };

export const FLOOR_HEIGHT = 0.24;
const TUBE_WIDTH = 0.3;
const TUBE_DEPTH = 0.26;
const HOTEL_HEIGHT = 1.4;
const HOTEL_WIDTH = 0.3;
const HOTEL_DEPTH = 0.26;

/**
 * A quán: a market parasol on a pole, with two plastic stools in front. The parasol takes the city colour through the
 * instance colour; the rest is white or the palette's ink.
 */
function quanGeometry(): BufferGeometry {
  return merge([
    paint(new CylinderGeometry(0.014, 0.014, 0.4, 6), rgb(INK), { y: 0.2 }),
    paint(new ConeGeometry(0.19, 0.12, 12), rgb('#FFFFFF'), { y: 0.4 }),
    paint(new CylinderGeometry(0.05, 0.05, 0.1, 8), rgb('#FFFFFF'), { x: -0.1, y: 0.05, z: -0.1 }),
    paint(new CylinderGeometry(0.05, 0.05, 0.1, 8), rgb('#FFFFFF'), { x: 0.1, y: 0.05, z: -0.1 }),
  ]);
}

/**
 * A tube house: a narrow block of `floors` storeys, with a window on each floor and a shopfront door at the bottom,
 * all on the front (+z), and a darker roof. The building is turned so that its front faces the board's edge.
 */
function tubeGeometry(floors: number): BufferGeometry {
  const height = floors * FLOOR_HEIGHT;
  const front = TUBE_DEPTH / 2 + 0.003;
  const parts: BufferGeometry[] = [
    paint(new BoxGeometry(TUBE_WIDTH, height, TUBE_DEPTH), rgb('#FFFFFF'), { y: height / 2 }),
    paint(new BoxGeometry(TUBE_WIDTH + 0.03, 0.04, TUBE_DEPTH + 0.03), rgb(WOOD), { y: height + 0.02 }),
    paint(new BoxGeometry(TUBE_WIDTH * 0.36, FLOOR_HEIGHT * 0.5, 0.01), rgb(WOOD), { y: FLOOR_HEIGHT * 0.25, z: front }),
  ];
  for (let floor = 1; floor < floors; floor++) {
    parts.push(
      paint(new BoxGeometry(TUBE_WIDTH * 0.6, FLOOR_HEIGHT * 0.42, 0.01), rgb(INK), {
        y: (floor + 0.5) * FLOOR_HEIGHT,
        z: front,
      }),
    );
  }
  return merge(parts);
}

/** A hotel: the tallest block, cream walls with a window on each floor, a rooftop sign and a flagpole. */
function hotelGeometry(): BufferGeometry {
  const front = HOTEL_DEPTH / 2 + 0.003;
  const parts: BufferGeometry[] = [
    paint(new BoxGeometry(HOTEL_WIDTH, HOTEL_HEIGHT, HOTEL_DEPTH), rgb(CREAM), { y: HOTEL_HEIGHT / 2 }),
    paint(new BoxGeometry(HOTEL_WIDTH + 0.03, 0.04, HOTEL_DEPTH + 0.03), rgb(WOOD), { y: HOTEL_HEIGHT + 0.02 }),
    paint(new BoxGeometry(0.22, 0.12, 0.02), rgb(LACQUER), { y: HOTEL_HEIGHT + 0.1, z: front }),
    paint(new CylinderGeometry(0.012, 0.012, 0.16, 5), rgb(STRAW), { x: 0.1, y: HOTEL_HEIGHT + 0.12 }),
  ];
  for (let floor = 0; floor < 5; floor++) {
    parts.push(
      paint(new BoxGeometry(HOTEL_WIDTH * 0.6, 0.1, 0.01), rgb(INK), {
        y: 0.16 + floor * 0.24,
        z: front,
      }),
    );
  }
  return merge(parts);
}

const GEOMETRY: Readonly<Record<BuildKind, () => BufferGeometry>> = {
  quan: quanGeometry,
  'tube-2': () => tubeGeometry(2),
  'tube-4': () => tubeGeometry(4),
  hotel: hotelGeometry,
};

export function buildingGeometry(kind: BuildKind): BufferGeometry {
  return GEOMETRY[kind]();
}
