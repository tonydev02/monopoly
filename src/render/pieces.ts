// The four tokens and the two dice, built in code. Each token stands on its base at y = 0 and is centred on the
// origin; a token fits a 0.2 by 0.24 footprint and stays under 0.4 high (design section 5.1, budget 1,500 triangles).
import { BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, Quaternion, Vector3 } from 'three';
import { ALUMINIUM, COFFEE, CREAM, INK, IVORY, JADE, LACQUER, PAPER, STRAW, WOOD } from './palette.ts';
import { merge, paint, rgb, type Pose, type Rgb } from './parts.ts';

/** The four tokens, by seat: a step-through scooter, a nón lá, a xích lô and a cà phê phin. */
export const TOKEN_KINDS = ['scooter', 'non-la', 'xich-lo', 'ca-phe-phin'] as const;
export type TokenKind = (typeof TOKEN_KINDS)[number];

export const DIE_SIZE = 0.22;
const PIP_OFFSET = DIE_SIZE / 2 + 0.001;
const PIP_SPACING = DIE_SIZE / 4;

/**
 * A scooter facing +z, with its own origin: `origin` moves and scales the whole scooter, so a scooter knot can
 * reuse it. `body` is the colour of its body.
 */
export function scooterParts(body: Rgb, origin: Pose = {}): BufferGeometry[] {
  const ink = rgb(INK);
  const s = origin.s ?? 1;
  const place = (x: number, y: number, z: number, colour: Rgb, source: BufferGeometry, rz = 0): BufferGeometry =>
    paint(source, colour, {
      x: (origin.x ?? 0) + x * s,
      y: (origin.y ?? 0) + y * s,
      z: (origin.z ?? 0) + z * s,
      rz,
      s,
    });
  return [
    place(0, 0.12, 0, body, new BoxGeometry(0.14, 0.08, 0.18)),
    place(0, 0.18, -0.03, ink, new BoxGeometry(0.12, 0.04, 0.09)),
    place(0, 0.2, 0.07, ink, new BoxGeometry(0.03, 0.2, 0.03)),
    place(0, 0.3, 0.07, ink, new BoxGeometry(0.14, 0.03, 0.03)),
    place(0, 0.05, -0.07, ink, new CylinderGeometry(0.05, 0.05, 0.04, 8), Math.PI / 2),
    place(0, 0.05, 0.07, ink, new CylinderGeometry(0.05, 0.05, 0.04, 8), Math.PI / 2),
  ];
}

function nonLaParts(): BufferGeometry[] {
  return [
    paint(new CylinderGeometry(0.06, 0.06, 0.06, 8), rgb(WOOD), { y: 0.03 }),
    paint(new ConeGeometry(0.12, 0.07, 10), rgb(STRAW), { y: 0.095 }),
    paint(new CylinderGeometry(0.012, 0.012, 0.02, 6), rgb(INK), { y: 0.14 }),
  ];
}

function xichLoParts(): BufferGeometry[] {
  const ink = rgb(INK);
  return [
    paint(new BoxGeometry(0.16, 0.1, 0.14), rgb(JADE), { y: 0.1 }),
    paint(new BoxGeometry(0.12, 0.05, 0.08), rgb(CREAM), { y: 0.2, z: -0.02 }),
    paint(new ConeGeometry(0.12, 0.08, 4), rgb(PAPER), { y: 0.3, ry: Math.PI / 4 }),
    paint(new CylinderGeometry(0.06, 0.06, 0.03, 8), ink, { x: -0.1, y: 0.06, rz: Math.PI / 2 }),
    paint(new CylinderGeometry(0.06, 0.06, 0.03, 8), ink, { x: 0.1, y: 0.06, rz: Math.PI / 2 }),
  ];
}

function phinParts(): BufferGeometry[] {
  return [
    paint(new CylinderGeometry(0.09, 0.09, 0.02, 10), rgb(CREAM), { y: 0.01 }),
    paint(new CylinderGeometry(0.065, 0.065, 0.1, 8), rgb(COFFEE), { y: 0.07 }),
    paint(new CylinderGeometry(0.07, 0.07, 0.06, 8), rgb(ALUMINIUM), { y: 0.16 }),
    paint(new CylinderGeometry(0.02, 0.02, 0.03, 6), rgb(INK), { y: 0.2 }),
  ];
}

export function tokenGeometry(kind: TokenKind): BufferGeometry {
  switch (kind) {
    case 'scooter':
      return merge(scooterParts(rgb(LACQUER)));
    case 'non-la':
      return merge(nonLaParts());
    case 'xich-lo':
      return merge(xichLoParts());
    case 'ca-phe-phin':
      return merge(phinParts());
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
