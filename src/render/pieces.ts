// The four tokens and the two dice, built in code. Each token stands on its base at y = 0 and is centred on the origin.
// A token is about 60 percent of a tile wide (design section 5.1) and lies wide across the edge it stands on (x on a
// row; table.ts turns it a quarter for a column). Each has a thin ring in its player's colour under it.
import { BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, Quaternion, RingGeometry, Vector3 } from 'three';
import { ALUMINIUM, COFFEE, CREAM, INK, IVORY, LACQUER, PAPER, STRAW, WOOD } from './palette.ts';
import { merge, paint, rgb, type Pose, type Rgb } from './parts.ts';

/** The four tokens, by seat: a step-through scooter, a nón lá, a xích lô and a cà phê phin. */
export const TOKEN_KINDS = ['scooter', 'non-la', 'xich-lo', 'ca-phe-phin'] as const;
export type TokenKind = (typeof TOKEN_KINDS)[number];

/** The player colour of each seat, under its token. Thin rings, so the four read apart at a glance. */
export const SEAT_COLOURS: readonly string[] = ['#B5352A', '#2E8F7B', '#3C5AA6', '#E0952B'];
/** Lifts the ring just above a tile's top (the token stands at the tile's top, so its ring sits on the tile). */
const RING_Y = 0.012;
const RING_OUTER = { x: 0.29, z: 0.15 };
const RING_INNER = { x: 0.245, z: 0.105 };

export const DIE_SIZE = 0.26;
const PIP_OFFSET = DIE_SIZE / 2 + 0.001;
const PIP_SPACING = DIE_SIZE / 4;

/** A primitive squashed across z, so a round token has the depth of its street band. */
function squashed(source: BufferGeometry, z: number): BufferGeometry {
  return source.scale(1, 1, z);
}

/**
 * A step-through scooter seen from the side (wide along x): a footboard, a seat, a rear body, a steering stem with its
 * handlebar, and two wheels. `origin` moves and scales it, so a scooter knot on a corner can reuse it.
 */
export function scooterParts(body: Rgb, origin: Pose = {}): BufferGeometry[] {
  const ink = rgb(INK);
  const s = origin.s ?? 1;
  const place = (x: number, y: number, z: number, colour: Rgb, source: BufferGeometry, rz = 0, rx = 0): BufferGeometry =>
    paint(source, colour, {
      x: (origin.x ?? 0) + x * s,
      y: (origin.y ?? 0) + y * s,
      z: (origin.z ?? 0) + z * s,
      rx,
      rz,
      s,
    });
  return [
    place(-0.04, 0.12, 0, body, new BoxGeometry(0.3, 0.1, 0.14)),
    place(-0.1, 0.22, 0, ink, new BoxGeometry(0.16, 0.05, 0.12)),
    place(0.12, 0.2, 0, rgb(STRAW), new BoxGeometry(0.1, 0.05, 0.02), 0),
    place(0.15, 0.2, 0, ink, new CylinderGeometry(0.018, 0.018, 0.2, 5), 0.42),
    place(0.2, 0.33, 0, ink, new BoxGeometry(0.02, 0.02, 0.14)),
    place(-0.2, 0.07, 0, ink, new CylinderGeometry(0.07, 0.07, 0.04, 9), 0, Math.PI / 2),
    place(0.2, 0.07, 0, ink, new CylinderGeometry(0.07, 0.07, 0.04, 9), 0, Math.PI / 2),
  ];
}

/** A nón lá: a wide straw cone with a dark band and a knob, squashed across z to fit its band. */
function nonLaParts(): BufferGeometry[] {
  return [
    paint(squashed(new ConeGeometry(0.28, 0.15, 14), 0.46), rgb(STRAW), { y: 0.075 }),
    paint(squashed(new CylinderGeometry(0.19, 0.19, 0.025, 14), 0.46), rgb(LACQUER), { y: 0.02 }),
    paint(new CylinderGeometry(0.03, 0.03, 0.03, 6), rgb(INK), { y: 0.165 }),
  ];
}

/** A xích lô: a jade cab on two rear wheels, under a cream canopy. Wide across x. */
function xichLoParts(): BufferGeometry[] {
  const ink = rgb(INK);
  return [
    paint(new BoxGeometry(0.34, 0.12, 0.2), rgb(IVORY), { y: 0.13 }),
    paint(new BoxGeometry(0.34, 0.04, 0.22), rgb(LACQUER), { y: 0.075 }),
    paint(new BoxGeometry(0.26, 0.06, 0.16), rgb(COFFEE), { y: 0.22, z: -0.01 }),
    paint(new CylinderGeometry(0.018, 0.018, 0.2, 5), rgb(WOOD), { x: -0.14, y: 0.3, z: -0.1 }),
    paint(new CylinderGeometry(0.018, 0.018, 0.2, 5), rgb(WOOD), { x: 0.14, y: 0.3, z: -0.1 }),
    paint(new CylinderGeometry(0.018, 0.018, 0.2, 5), rgb(WOOD), { x: -0.14, y: 0.3, z: 0.1 }),
    paint(new CylinderGeometry(0.018, 0.018, 0.2, 5), rgb(WOOD), { x: 0.14, y: 0.3, z: 0.1 }),
    paint(squashed(new ConeGeometry(0.27, 0.12, 4), 0.5), rgb(PAPER), { y: 0.36 }),
    paint(new CylinderGeometry(0.085, 0.085, 0.04, 10), ink, { x: -0.23, y: 0.085, rz: Math.PI / 2 }),
    paint(new CylinderGeometry(0.085, 0.085, 0.04, 10), ink, { x: 0.23, y: 0.085, rz: Math.PI / 2 }),
  ];
}

/** A cà phê phin: a glass with coffee in it, on a saucer, under an aluminium filter. Squashed across z. */
function phinParts(): BufferGeometry[] {
  return [
    paint(squashed(new CylinderGeometry(0.27, 0.27, 0.025, 14), 0.5), rgb(CREAM), { y: 0.012 }),
    paint(squashed(new CylinderGeometry(0.15, 0.13, 0.17, 12), 0.6), rgb(IVORY), { y: 0.1 }),
    paint(squashed(new CylinderGeometry(0.125, 0.11, 0.1, 12), 0.6), rgb(COFFEE), { y: 0.07 }),
    paint(squashed(new CylinderGeometry(0.24, 0.2, 0.09, 14), 0.5), rgb(ALUMINIUM), { y: 0.22 }),
    paint(squashed(new CylinderGeometry(0.04, 0.04, 0.04, 8), 0.5), rgb(INK), { y: 0.29 }),
  ];
}

/** The ring under a token: a flat ellipse in the player's colour. */
function seatRing(seat: number): BufferGeometry {
  const ring = new RingGeometry(RING_INNER.x, RING_OUTER.x, 28);
  ring.rotateX(-Math.PI / 2);
  ring.scale(1, 1, RING_OUTER.z / RING_OUTER.x);
  return paint(ring, rgb(SEAT_COLOURS[seat]!), { y: RING_Y });
}

/** The token for one seat: its object and the ring in its player colour, as one geometry. */
export function tokenGeometry(kind: TokenKind): BufferGeometry {
  const seat = TOKEN_KINDS.indexOf(kind);
  const ring = seatRing(seat);
  switch (kind) {
    case 'scooter':
      return merge([...scooterParts(rgb(SEAT_COLOURS[0]!)), ring]);
    case 'non-la':
      return merge([...nonLaParts(), ring]);
    case 'xich-lo':
      return merge([...xichLoParts(), ring]);
    case 'ca-phe-phin':
      return merge([...phinParts(), ring]);
  }
}

/** Die faces by value. Opposite faces add to seven. Each normal is the outward direction of that face. */
const FACE_NORMAL: readonly (readonly [number, number, number])[] = [
  [0, 1, 0], // 1
  [1, 0, 0], // 2
  [0, 0, 1], // 3
  [0, 0, -1], // 4
  [-1, 0, 0], // 5
  [0, -1, 0], // 6
];
/** Pip positions on a face, in units of PIP_SPACING, as [across, down] pairs. */
const PIPS: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 0]],
  [[-1, -1], [1, 1]],
  [[-1, -1], [0, 0], [1, 1]],
  [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  [[-1, -1], [-1, 1], [0, 0], [1, -1], [1, 1]],
  [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
];

/** The outward normal of the face that shows `value` (1 to 6). */
export function faceNormal(value: number): Vector3 {
  const n = FACE_NORMAL[value - 1];
  if (!n) throw new RangeError(`a die shows 1 to 6, not ${value}`);
  return new Vector3(...n);
}

/** Rotation that turns the die so the face showing `value` points straight up. */
export function restingOrientation(value: number, yaw = 0): Quaternion {
  const tilt = new Quaternion().setFromUnitVectors(faceNormal(value), new Vector3(0, 1, 0));
  return new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(tilt);
}

/** Which face value points up when the die has this orientation. */
export function topValue(orientation: Quaternion): number {
  const up = new Vector3(0, 1, 0);
  let best = 1;
  let bestDot = -Infinity;
  for (let value = 1; value <= 6; value++) {
    const dot = faceNormal(value).applyQuaternion(orientation).dot(up);
    if (dot > bestDot) {
      bestDot = dot;
      best = value;
    }
  }
  return best;
}

/** Two directions across a face, as unit vectors: the pips are laid out along them. */
function faceAxes(normal: readonly [number, number, number]): [[number, number, number], [number, number, number]] {
  if (normal[1] !== 0) return [[1, 0, 0], [0, 0, 1]];
  if (normal[0] !== 0) return [[0, 0, 1], [0, 1, 0]];
  return [[1, 0, 0], [0, 1, 0]];
}

/** One die, centred on the origin with its base on y = 0. Pips are coloured ink. */
export function dieGeometry(): BufferGeometry {
  const body = paint(new BoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE), rgb(IVORY), { y: DIE_SIZE / 2 });
  const parts: BufferGeometry[] = [body];
  const pipColour = rgb(INK);
  FACE_NORMAL.forEach((normal, face) => {
    const [nx, ny, nz] = normal;
    // The face resting on the table carries no pips: they would sink into the table, and nobody sees that face.
    if (ny < 0) return;
    const [[ax, ay, az], [bx, by, bz]] = faceAxes(normal);
    const pipTilt = pipOrientation(nx, ny, nz);
    const centreX = nx * PIP_OFFSET;
    const centreY = DIE_SIZE / 2 + ny * PIP_OFFSET;
    const centreZ = nz * PIP_OFFSET;
    for (const [across, down] of PIPS[face] ?? []) {
      const x = centreX + (ax * across + bx * down) * PIP_SPACING;
      const y = centreY + (ay * across + by * down) * PIP_SPACING;
      const z = centreZ + (az * across + bz * down) * PIP_SPACING;
      parts.push(paint(new CylinderGeometry(0.022, 0.022, 0.006, 8), pipColour, { x, y, z, ...pipTilt }));
    }
  });
  return merge(parts);
}

/** Turns a pip disc (whose axis is y) so that it lies flat on the face with this normal. */
function pipOrientation(nx: number, ny: number, nz: number): Pose {
  if (ny > 0) return {};
  if (ny < 0) return { rx: Math.PI };
  if (nx > 0) return { rz: -Math.PI / 2 };
  if (nx < 0) return { rz: Math.PI / 2 };
  return nz > 0 ? { rx: Math.PI / 2 } : { rx: -Math.PI / 2 };
}
