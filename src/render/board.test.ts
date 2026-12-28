import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { GAME_DATA } from '../rules/game-data.ts';
import { buildBoardGeometry } from './board-geometry.ts';
import { cellCentre, cellOf, labelUv, SPACE_COUNT } from './layout.ts';

// The board mesh is checked against GAME_DATA, not against a copy of it.

const SLAB_TILE = 255;
const geometry = buildBoardGeometry(GAME_DATA.spaces, GAME_DATA.groups);
const positions = geometry.getAttribute('position');
const uvs = geometry.getAttribute('uv');
const colours = geometry.getAttribute('color');
const normals = geometry.getAttribute('normal');
const tiles = geometry.getAttribute('tile');
const vertexCount = positions.count;

/** Vertices of one tile's label face: the white ones, which carry the label sheet. */
function labelVertices(index: number): number[] {
  const out: number[] = [];
  for (let v = 0; v < vertexCount; v++) {
    if (tiles.getX(v) !== index) continue;
    if (colours.getX(v) === 1 && colours.getY(v) === 1 && colours.getZ(v) === 1) out.push(v);
  }
  return out;
}

describe('the board mesh', () => {
  it('has one tile per space in GAME_DATA, and no other tile', () => {
    const seen = new Set<number>();
    for (let v = 0; v < vertexCount; v++) seen.add(tiles.getX(v));
    seen.delete(SLAB_TILE);
    expect([...seen].sort((a, b) => a - b)).toEqual(
      Array.from({ length: GAME_DATA.spaces.length }, (_, index) => index),
    );
    expect(GAME_DATA.spaces).toHaveLength(SPACE_COUNT);
  });

  it('puts each tile in its cell, centred on the cell', () => {
    GAME_DATA.spaces.forEach((_, index) => {
      const label = labelVertices(index);
      expect(label.length, `tile ${index} label vertices`).toBe(6);
      let x = 0;
      let z = 0;
      for (const v of label) {
        x += positions.getX(v);
        z += positions.getZ(v);
      }
      const centre = cellCentre(index);
      expect(x / label.length).toBeCloseTo(centre.x, 6);
      expect(z / label.length).toBeCloseTo(centre.z, 6);
    });
  });

  it('gives each tile its own part of the label sheet', () => {
    GAME_DATA.spaces.forEach((_, index) => {
      const uv = labelUv(index);
      for (const v of labelVertices(index)) {
        const u = uvs.getX(v);
        const w = uvs.getY(v);
        expect(u).toBeGreaterThanOrEqual(uv.u0 - 1e-6);
        expect(u).toBeLessThanOrEqual(uv.u1 + 1e-6);
        expect(w).toBeGreaterThanOrEqual(uv.v0 - 1e-6);
        expect(w).toBeLessThanOrEqual(uv.v1 + 1e-6);
      }
    });
  });

  it('draws a group strip in the city colour on every street, and on no other space', () => {
    const streetCount = GAME_DATA.spaces.filter((space) => space.kind === 'street').length;
    expect(streetCount).toBe(20);
    GAME_DATA.spaces.forEach((space, index) => {
      const strips = new Set<string>();
      for (let v = 0; v < vertexCount; v++) {
        if (tiles.getX(v) !== index) continue;
        // Only the flat top of a tile (its label and strip) is a surface; its walls face sideways.
        if (normals.getY(v) < 0.5) continue;
        const isWhite = colours.getX(v) === 1 && colours.getY(v) === 1 && colours.getZ(v) === 1;
        if (!isWhite) strips.add(`${colours.getX(v)},${colours.getY(v)},${colours.getZ(v)}`);
      }
      if (space.kind !== 'street') {
        expect(strips.size, `${space.name} has no strip`).toBe(0);
        return;
      }
      const group = GAME_DATA.groups.find((candidate) => candidate.id === space.group);
      const expected = new Color(group!.colour);
      // Vertex colours are stored as 32-bit floats, so compare at that precision.
      const stored = [expected.r, expected.g, expected.b].map(Math.fround).join(',');
      expect([...strips], `${space.name} strip`).toEqual([stored]);
    });
  });

  it('places the four corners at 0, 9, 18 and 27 and nowhere else', () => {
    const corners = GAME_DATA.spaces
      .map((space, index) => (space.kind === 'corner' ? index : -1))
      .filter((index) => index >= 0);
    expect(corners).toEqual([0, 9, 18, 27]);
    for (const index of corners) {
      const { gx, gz } = cellOf(index);
      expect([0, 9]).toContain(gx);
      expect([0, 9]).toContain(gz);
    }
  });

  it('stays inside the triangle budget of design section 5.2 (about 5,000 for the board)', () => {
    expect(positions.count / 3).toBeLessThanOrEqual(5000);
  });
});
