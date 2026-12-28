// Geometry built in code: primitives are coloured with vertex colours, moved into place and given flat normals,
// then merged. Pure Three.js, no DOM, so it runs in Node for the tests.
import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Quaternion, Vector3, Euler } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Rgb = readonly [number, number, number];

/** A colour as Three.js stores it in vertex colours (converted from the sRGB hex). */
export function rgb(hex: string): Rgb {
  const colour = new Color(hex);
  return [colour.r, colour.g, colour.b];
}

/** Where a primitive goes: a position, Euler angles in radians, and a scale. Missing values are zero or one. */
export interface Pose {
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  readonly rx?: number;
  readonly ry?: number;
  readonly rz?: number;
  readonly s?: number;
}

/**
 * Turns one primitive into a coloured, flat-shaded, non-indexed part at the given pose.
 * The source is not changed. Non-indexed parts can all be merged together.
 */
export function paint(source: BufferGeometry, colour: Rgb, pose: Pose = {}): BufferGeometry {
  const scale = pose.s ?? 1;
  const matrix = new Matrix4().compose(
    new Vector3(pose.x ?? 0, pose.y ?? 0, pose.z ?? 0),
    new Quaternion().setFromEuler(new Euler(pose.rx ?? 0, pose.ry ?? 0, pose.rz ?? 0)),
    new Vector3(scale, scale, scale),
  );
  // Primitives are indexed; the flat normals below need one vertex per corner, so convert them.
  const part = source.index ? source.toNonIndexed() : source.clone();
  part.deleteAttribute('uv');
  part.applyMatrix4(matrix);
  part.computeVertexNormals();
  const count = part.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) colours.set(colour, v * 3);
  part.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return part;
}

/** Merges parts that share one material into one geometry: one draw call for all of them. */
export function merge(parts: readonly BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries([...parts], false);
  if (!merged) throw new Error('parts do not share attributes and cannot be merged');
  return merged;
}

/** Triangles in a geometry, for the budget tests. */
export function triangleCount(geometry: BufferGeometry): number {
  return geometry.getAttribute('position').count / 3;
}
