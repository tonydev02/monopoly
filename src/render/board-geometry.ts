// The static board as one mesh: a rounded slab, one tile per space, and a group colour strip on each street.
// Everything is flat-shaded quads and vertex colours. Every vertex carries its tile number, so tests can
// check that the board has one tile per space. Pure Three.js geometry: no DOM, so it runs in Node.

import { BufferGeometry, Color, Float32BufferAttribute, Uint8BufferAttribute } from 'three';
import type { Group, Space } from '../rules/game-data.ts';
import { cellOf, cellRect, innerEdge, labelUv, whitePatchUv, HALF, SPACE_COUNT, TILE_GAP, TILE_TOP, type Rect } from './layout.ts';
import { FRAME, TILE_EDGE, WALL } from './palette.ts';

export const SLAB_HALF = HALF + 0.3;
const SLAB_RADIUS = 0.5;
const SLAB_DEPTH = 0.3;
const ARC_SEGMENTS = 6;
const TILE_LIFT = TILE_TOP;
const STRIP_WIDTH = 0.14;
const STRIP_LIFT = TILE_TOP + 0.004;
/** Tile value of the slab's vertices: not a space. */
const SLAB_TILE = 255;

type Vec3 = readonly [number, number, number];
type Rgb = readonly [number, number, number];

interface Vertex {
  readonly p: Vec3;
  readonly uv: readonly [number, number];
  readonly c: Rgb;
}

const UP: Vec3 = [0, 1, 0];
const WHITE: Rgb = [1, 1, 1];

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalise(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

/** Collects triangles. Each one is wound so that its front faces the normal given for it. */
class MeshBuilder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly colours: number[] = [];
  readonly tiles: number[] = [];

  triangle(a: Vertex, b: Vertex, c: Vertex, normal: Vec3, tile: number): void {
    const facing = dot(cross(sub(b.p, a.p), sub(c.p, a.p)), normal) >= 0;
    for (const v of facing ? [a, b, c] : [a, c, b]) {
      this.positions.push(...v.p);
      this.normals.push(...normal);
      this.uvs.push(v.uv[0], v.uv[1]);
      this.colours.push(...v.c);
      this.tiles.push(tile);
    }
  }

  /** A quad given in order around its edge: two triangles. */
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, normal: Vec3, tile: number): void {
    this.triangle(a, b, c, normal, tile);
    this.triangle(a, c, d, normal, tile);
  }
}

function vertex(p: Vec3, uv: readonly [number, number], c: Rgb): Vertex {
  return { p, uv, c };
}

function hexToRgb(hex: string): Rgb {
  const colour = new Color(hex);
  return [colour.r, colour.g, colour.b];
}

/** Outline of the rounded slab, on the y = 0 plane, in order around the board. */
function slabOutline(): Vec3[] {
  const inner = SLAB_HALF - SLAB_RADIUS;
  const corners: readonly (readonly [number, number, number])[] = [
    [inner, inner, 0],
    [-inner, inner, Math.PI / 2],
    [-inner, -inner, Math.PI],
    [inner, -inner, (3 * Math.PI) / 2],
  ];
  // Each corner arc runs from its first point to its last; the straight edges join one arc to the next.
  const points: Vec3[] = [];
  for (const [cx, cz, start] of corners) {
    for (let k = 0; k <= ARC_SEGMENTS; k++) {
      const angle = start + ((Math.PI / 2) * k) / ARC_SEGMENTS;
      points.push([cx + SLAB_RADIUS * Math.cos(angle), 0, cz + SLAB_RADIUS * Math.sin(angle)]);
    }
  }
  return points;
}

function addSlab(builder: MeshBuilder): void {
  const outline = slabOutline();
  const patch = whitePatchUv();
  const uv: [number, number] = [patch.u, patch.v];
  const frame = hexToRgb(FRAME);
  const wall = hexToRgb(WALL);
  const centre: Vec3 = [0, 0, 0];
  const count = outline.length;
  for (let k = 0; k < count; k++) {
    const p0 = outline[k]!;
    const p1 = outline[(k + 1) % count]!;
    builder.triangle(vertex(centre, uv, frame), vertex(p0, uv, frame), vertex(p1, uv, frame), UP, SLAB_TILE);

    const mid = normalise([(p0[0] + p1[0]) / 2, 0, (p0[2] + p1[2]) / 2]);
    const down0: Vec3 = [p0[0], -SLAB_DEPTH, p0[2]];
    const down1: Vec3 = [p1[0], -SLAB_DEPTH, p1[2]];
    builder.quad(
      vertex(p0, uv, wall),
      vertex(p1, uv, wall),
      vertex(down1, uv, wall),
      vertex(down0, uv, wall),
      mid,
      SLAB_TILE,
    );
  }
}

/** The rectangle a tile fills, with a gap left between neighbours. */
function tileRect(rect: Rect): Rect {
  const g = TILE_GAP / 2;
  return { x0: rect.x0 + g, x1: rect.x1 - g, z0: rect.z0 + g, z1: rect.z1 - g };
}

function addTile(builder: MeshBuilder, index: number, space: Space, groups: readonly Group[]): void {
  const rect = tileRect(cellRect(index));
  const uv = labelUv(index);
  addWalls(builder, rect, index);
  const y = TILE_LIFT;
  // The label reads upright from the default camera, which looks from +Z: the text's top points to -Z.
  const nearLeft = vertex([rect.x0, y, rect.z1], [uv.u0, uv.v0], WHITE);
  const nearRight = vertex([rect.x1, y, rect.z1], [uv.u1, uv.v0], WHITE);
  const farRight = vertex([rect.x1, y, rect.z0], [uv.u1, uv.v1], WHITE);
  const farLeft = vertex([rect.x0, y, rect.z0], [uv.u0, uv.v1], WHITE);
  builder.quad(nearLeft, nearRight, farRight, farLeft, UP, index);

  if (space.kind !== 'street') return;
  const group = groups.find((candidate) => candidate.id === space.group);
  if (!group) throw new Error(`street "${space.name}" names unknown group "${space.group}"`);
  const colour = hexToRgb(group.colour);
  const patch = whitePatchUv();
  const uvPatch: [number, number] = [patch.u, patch.v];
  const band = stripBand(rect, innerEdge(cellOf(index).side));
  const y2 = STRIP_LIFT;
  builder.quad(
    vertex([band.x0, y2, band.z1], uvPatch, colour),
    vertex([band.x1, y2, band.z1], uvPatch, colour),
    vertex([band.x1, y2, band.z0], uvPatch, colour),
    vertex([band.x0, y2, band.z0], uvPatch, colour),
    UP,
    index,
  );
}

/**
 * The four walls of a tile, from the frame up to the tile's top, in the tile edge colour. They show where a tile
 * stands above the frame, so each tile reads as an inlaid piece and not as a printed square.
 */
function addWalls(builder: MeshBuilder, rect: Rect, tile: number): void {
  const colour = hexToRgb(TILE_EDGE);
  const uv: readonly [number, number] = [0, 0];
  const top = TILE_LIFT;
  const wall = (ax: number, az: number, bx: number, bz: number, normal: Vec3): void => {
    builder.quad(
      vertex([ax, 0, az], uv, colour),
      vertex([bx, 0, bz], uv, colour),
      vertex([bx, top, bz], uv, colour),
      vertex([ax, top, az], uv, colour),
      normal,
      tile,
    );
  };
  wall(rect.x0, rect.z0, rect.x1, rect.z0, [0, 0, -1]);
  wall(rect.x0, rect.z1, rect.x1, rect.z1, [0, 0, 1]);
  wall(rect.x0, rect.z0, rect.x0, rect.z1, [-1, 0, 0]);
  wall(rect.x1, rect.z0, rect.x1, rect.z1, [1, 0, 0]);
}

/** The strip along the tile's inner edge, as a rectangle. */
function stripBand(rect: Rect, edge: 'x0' | 'x1' | 'z0' | 'z1'): Rect {
  switch (edge) {
    case 'z0':
      return { x0: rect.x0, x1: rect.x1, z0: rect.z0, z1: rect.z0 + STRIP_WIDTH };
    case 'z1':
      return { x0: rect.x0, x1: rect.x1, z0: rect.z1 - STRIP_WIDTH, z1: rect.z1 };
    case 'x0':
      return { x0: rect.x0, x1: rect.x0 + STRIP_WIDTH, z0: rect.z0, z1: rect.z1 };
    default:
      return { x0: rect.x1 - STRIP_WIDTH, x1: rect.x1, z0: rect.z0, z1: rect.z1 };
  }
}

/**
 * Builds the board mesh geometry: one tile per space (vertex attribute `tile` holds the space index),
 * a colour strip on every street in its city's colour, and the rounded slab underneath.
 * Draw it with a single material that has the label sheet as its map and vertex colours on.
 */
export function buildBoardGeometry(spaces: readonly Space[], groups: readonly Group[]): BufferGeometry {
  if (spaces.length !== SPACE_COUNT) {
    throw new Error(`the board needs ${SPACE_COUNT} spaces, got ${spaces.length}`);
  }
  const builder = new MeshBuilder();
  addSlab(builder);
  spaces.forEach((space, index) => addTile(builder, index, space, groups));

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(builder.positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(builder.normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(builder.uvs, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(builder.colours, 3));
  geometry.setAttribute('tile', new Uint8BufferAttribute(builder.tiles, 1));
  return geometry;
}
