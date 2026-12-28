// The Tết scene: strings of lanterns along three edges of the board, and apricot petals falling across it. It is on only in
// a Tết round (rule 1.5) and only when the person has not asked for reduced motion. It is light: about 830 triangles in
// three draw calls (the lanterns and the petals are instanced; the strings are lines).
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { HALF, TILE_TOP } from './layout.ts';

const LANTERNS_PER_EDGE = [7, 5, 5] as const;
const STRING_HEIGHT = 1.3;
const STRING_SAG = 0.22;
const STRING_SEGMENTS = 12;
const LANTERN_RADIUS = 0.12;
const LANTERN_HANG = 0.16;
const PETAL_COUNT = 36;
const PETAL_TOP = 2.4;
const PETAL_FALL_SPEED = 0.32;
const PETAL_SWAY = 0.18;
const MAX_STEP_S = 0.1;
const LACQUER = 0xb5352a;
const APRICOT = 0xf2c230;
const STRING_INK = 0x22304a;

interface Petal {
  x: number;
  y: number;
  z: number;
  phase: number;
  spin: number;
  turn: number;
}

/** The three edges the strings hang along: the far edge, then the two sides. Each is [from, to] in board coordinates. */
const EDGES: readonly [Vector3, Vector3][] = [
  [new Vector3(-HALF, STRING_HEIGHT, -HALF), new Vector3(HALF, STRING_HEIGHT, -HALF)],
  [new Vector3(-HALF, STRING_HEIGHT, -HALF), new Vector3(-HALF, STRING_HEIGHT, HALF)],
  [new Vector3(HALF, STRING_HEIGHT, -HALF), new Vector3(HALF, STRING_HEIGHT, HALF)],
];

/** A small deterministic generator: the petals fall the same way in every Tết round. */
function generator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** The point on a string between two ends, sagging in the middle like a hung cord. */
function stringPoint(from: Vector3, to: Vector3, t: number): Vector3 {
  const sag = 4 * t * (1 - t) * STRING_SAG;
  return new Vector3().lerpVectors(from, to, t).setY(from.y - sag);
}

/** Triangles one instanced mesh draws: its triangles per copy times its copies. */
function trianglesOf(mesh: InstancedMesh): number {
  const geometry = mesh.geometry;
  const indices = geometry.index ? geometry.index.count : geometry.attributes['position']!.count;
  return (indices / 3) * mesh.count;
}

export class TetScene {
  /** Add to the scene once. Hidden unless a Tết round is on and motion is allowed. */
  readonly group = new Group();

  private readonly lanterns: InstancedMesh;
  private readonly petals: InstancedMesh;
  private readonly petalState: Petal[] = [];
  private readonly matrix = new Matrix4();
  private readonly quaternion = new Quaternion();
  private readonly position = new Vector3();
  private readonly scale = new Vector3(1, 1, 1);
  private readonly euler = new Euler();
  private on = false;
  private last = -1;

  private readonly animate: boolean;

  /** `animate` is false under reduced motion: the scene then never shows. */
  constructor(animate: boolean) {
    this.animate = animate;
    const random = generator(20260101);
    const lanternGeometry = new SphereGeometry(LANTERN_RADIUS, 6, 4);
    lanternGeometry.scale(1, 1.25, 1);
    const lanterns = new InstancedMesh(lanternGeometry, new MeshLambertMaterial({ color: LACQUER, emissive: new Color(0x3a0a05) }), LANTERNS_PER_EDGE.reduce((a, b) => a + b, 0));
    this.lanterns = lanterns;
    const strings = new BufferGeometry();
    const stringPositions: number[] = [];
    let slot = 0;
    EDGES.forEach(([from, to], edge) => {
      for (let i = 0; i < STRING_SEGMENTS; i++) {
        const a = stringPoint(from, to, i / STRING_SEGMENTS);
        const b = stringPoint(from, to, (i + 1) / STRING_SEGMENTS);
        stringPositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
      const count = LANTERNS_PER_EDGE[edge] ?? 0;
      for (let i = 0; i < count; i++) {
        const at = stringPoint(from, to, (i + 1) / (count + 1));
        this.position.set(at.x, at.y - LANTERN_HANG, at.z);
        this.matrix.compose(this.position, this.quaternion.identity(), this.scale.set(1, 1, 1));
        lanterns.setMatrixAt(slot++, this.matrix);
      }
    });
    strings.setAttribute('position', new Float32BufferAttribute(stringPositions, 3));
    lanterns.instanceMatrix.needsUpdate = true;
    this.group.add(lanterns, new LineSegments(strings, new LineBasicMaterial({ color: STRING_INK })));

    this.petals = new InstancedMesh(new PlaneGeometry(0.14, 0.1), new MeshLambertMaterial({ color: APRICOT, side: DoubleSide }), PETAL_COUNT);
    for (let i = 0; i < PETAL_COUNT; i++) {
      this.petalState.push({
        x: (random() * 2 - 1) * HALF,
        y: TILE_TOP + random() * (PETAL_TOP - TILE_TOP),
        z: (random() * 2 - 1) * HALF,
        phase: random() * Math.PI * 2,
        spin: 1 + random() * 2,
        turn: random() * Math.PI * 2,
      });
    }
    this.group.add(this.petals);
    this.group.visible = false;
  }

  /** Shows the scene for a Tết round and hides it otherwise. Always hidden under reduced motion. */
  setOn(on: boolean): void {
    this.on = on && this.animate;
    this.group.visible = this.on;
    if (!this.on) this.last = -1;
  }

  /** Moves the petals to `now` (milliseconds). Returns true while the scene needs another frame. */
  tick(now: number): boolean {
    if (!this.on) return false;
    const step = this.last < 0 ? 0 : Math.min(MAX_STEP_S, (now - this.last) / 1000);
    this.last = now;
    const seconds = now / 1000;
    this.petalState.forEach((petal, i) => {
      petal.y -= PETAL_FALL_SPEED * step;
      if (petal.y < TILE_TOP) {
        petal.y = PETAL_TOP;
        petal.phase += 1.3;
      }
      petal.turn += petal.spin * step;
      const x = petal.x + Math.sin(seconds * 0.9 + petal.phase) * PETAL_SWAY;
      this.position.set(x, petal.y, petal.z);
      this.euler.set(petal.turn, petal.turn * 0.6, 0);
      this.quaternion.setFromEuler(this.euler);
      this.matrix.compose(this.position, this.quaternion, this.scale.set(1, 1, 1));
      this.petals.setMatrixAt(i, this.matrix);
    });
    this.petals.instanceMatrix.needsUpdate = true;
    return true;
  }

  /** Triangles the scene draws when it is on. For the budget (design section 5.2) and its test. */
  triangleCount(): number {
    return trianglesOf(this.lanterns) + trianglesOf(this.petals);
  }
}
