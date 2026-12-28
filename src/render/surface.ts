// The table under the board: a warm surface that fades into the page colour at its edge, so the board does not float
// on a flat page. Unlit and vertex-coloured, built in code (no texture), so it costs one draw call.
import { Color, Float32BufferAttribute, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { PAPER, TABLE } from './palette.ts';

const SIZE = 36;
const SEGMENTS = 24;
/** Just under the board's frame, so the board's walls stand on it. */
const HEIGHT = -0.32;
/** The table is TABLE-coloured inside FADE_FROM and PAPER-coloured beyond FADE_TO (world units from the origin). */
const FADE_FROM = 6.4;
const FADE_TO = 9.6;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function tableSurface(): Mesh {
  const geometry = new PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, HEIGHT, 0);
  const positions = geometry.getAttribute('position');
  const colours = new Float32Array(positions.count * 3);
  const table = new Color(TABLE);
  const page = new Color(PAPER);
  const colour = new Color();
  for (let v = 0; v < positions.count; v++) {
    const distance = Math.hypot(positions.getX(v), positions.getZ(v));
    colour.copy(table).lerp(page, smoothstep(FADE_FROM, FADE_TO, distance));
    colours.set([colour.r, colour.g, colour.b], v * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true }));
}
