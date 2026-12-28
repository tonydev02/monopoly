// The buildings a street can hold, by build level (rule 1.6): a quán at level 1, a tube house of two floors at
// level 2, four floors at level 3 and a hotel at level 4. Each is one geometry drawn with instancing. The walls are
// white in the geometry, so an instance colour (a pastel, or the city colour for the quán's parasol) tints them.
import { BoxGeometry, BufferGeometry, CylinderGeometry, ConeGeometry } from 'three';
import { CREAM, INK, LACQUER, STRAW, WOOD } from './palette.ts';
import { merge, paint, rgb } from './parts.ts';

export type BuildKind = 'quan' | 'tube-2' | 'tube-4' | 'hotel';

/** The kind shown at each build level 1 to 4. Level 0 shows nothing. */
export const KIND_BY_LEVEL: Readonly<Record<number, BuildKind>> = { 1: 'quan', 2: 'tube-2', 3: 'tube-4', 4: 'hotel' };

export const FLOOR_HEIGHT = 0.13;
const TUBE_WIDTH = 0.24;
const TUBE_DEPTH = 0.2;
const HOTEL_HEIGHT = 0.6;

/** A quán: a pole, a parasol and two plastic stools. The parasol takes the city colour through the instance colour. */
function quanGeometry(): BufferGeometry {
  return merge([
    paint(new CylinderGeometry(0.01, 0.01, 0.22, 5), rgb(INK), { y: 0.11 }),
    paint(new ConeGeometry(0.13, 0.08, 10), rgb('#FFFFFF'), { y: 0.2 }),
    paint(new CylinderGeometry(0.035, 0.035, 0.07, 6), rgb('#FFFFFF'), { x: -0.07, y: 0.035, z: -0.03 }),
    paint(new CylinderGeometry(0.035, 0.035, 0.07, 6), rgb('#FFFFFF'), { x: 0.07, y: 0.035, z: -0.03 }),
  ]);
}

/**
 * A tube house: a narrow block of `floors` storeys, with a window band on each floor facing +z (its front) and
 * a darker roof. Its front is +z; the building is turned so that front faces the board's edge.
 */
function tubeGeometry(floors: number): BufferGeometry {
  const height = floors * FLOOR_HEIGHT;
  const parts: BufferGeometry[] = [
    paint(new BoxGeometry(TUBE_WIDTH, height, TUBE_DEPTH), rgb('#FFFFFF'), { y: height / 2 }),
    paint(new BoxGeometry(TUBE_WIDTH + 0.02, 0.025, TUBE_DEPTH + 0.02), rgb(WOOD), { y: height + 0.012 }),
  ];
  for (let floor = 0; floor < floors; floor++) {
    parts.push(
      paint(new BoxGeometry(TUBE_WIDTH * 0.66, FLOOR_HEIGHT * 0.36, 0.01), rgb(INK), {
        y: (floor + 0.5) * FLOOR_HEIGHT,
        z: TUBE_DEPTH / 2 + 0.003,
      }),
    );
  }
  return merge(parts);
}

/** A hotel: the tallest block, cream walls, window bands and a red sign on the roof, facing +z. */
function hotelGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [
    paint(new BoxGeometry(0.28, HOTEL_HEIGHT, 0.2), rgb(CREAM), { y: HOTEL_HEIGHT / 2 }),
    paint(new BoxGeometry(0.3, 0.025, 0.22), rgb(WOOD), { y: HOTEL_HEIGHT + 0.012 }),
    paint(new BoxGeometry(0.14, 0.06, 0.02), rgb(LACQUER), { y: HOTEL_HEIGHT + 0.055, z: 0.06 }),
    paint(new CylinderGeometry(0.012, 0.012, 0.05, 5), rgb(STRAW), { x: 0.1, y: HOTEL_HEIGHT + 0.05 }),
  ];
  for (let floor = 0; floor < 5; floor++) {
    parts.push(
      paint(new BoxGeometry(0.2, 0.04, 0.01), rgb(INK), {
        y: 0.08 + floor * 0.1,
        z: 0.103,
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
