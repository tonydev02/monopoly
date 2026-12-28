import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../rules/game-data.ts';
import {
  buildingAnchor,
  cellCentre,
  cellOf,
  cornerPropCentre,
  isCorner,
  labelPlacement,
  nameDirection,
  pieceDirection,
  stripBand,
  TILE_HALF,
  tokenSlot,
  type Point,
} from './layout.ts';

// Nothing may stand in front of a label. The table is drawn from a camera above the bottom edge, so anything standing
// on a tile covers the ground behind it. Pieces and buildings are kept on the inner side of each tile and the name
// on the outer side, so each object's footprint must stay clear of the name's box. These tests check the footprints.

interface Box {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

function around(centre: Point, halfX: number, halfZ: number): Box {
  return { x0: centre.x - halfX, x1: centre.x + halfX, z0: centre.z - halfZ, z1: centre.z + halfZ };
}

function overlaps(a: Box, b: Box): boolean {
  const eps = 1e-9;
  return a.x0 < b.x1 - eps && b.x0 < a.x1 - eps && a.z0 < b.z1 - eps && b.z0 < a.z1 - eps;
}

/** The name's box, in world units, from the tile's centre. */
function labelBox(index: number): Box {
  const centre = cellCentre(index);
  const place = labelPlacement(index);
  return around({ x: centre.x + place.dx, z: centre.z + place.dz }, place.width / 2, place.height / 2);
}

describe('label placement', () => {
  it('moves the names of the two rows toward the camera, and the columns toward the outer edge', () => {
    for (let index = 0; index < 36; index++) {
      const name = nameDirection(index);
      if (isCorner(index)) {
        // A corner's name always lies on the edge nearest the camera.
        expect(name).toEqual({ x: 0, z: 1 });
      } else if (cellOf(index).side === 0 || cellOf(index).side === 2) {
        expect(name).toEqual({ x: 0, z: 1 });
      } else {
        expect(name.z).toBe(0);
        expect(Math.abs(name.x)).toBe(1);
      }
    }
  });

  it('stands the pieces on the opposite side of the name, so they never cover it', () => {
    for (let index = 0; index < 36; index++) {
      const name = nameDirection(index);
      const pieces = pieceDirection(index);
      expect(pieces.x * name.x + pieces.z * name.z, `space ${index}`).toBeLessThanOrEqual(0);
    }
  });

  it('keeps every name clear of the group strip on the inner edge', () => {
    for (let index = 0; index < GAME_DATA.spaces.length; index++) {
      if (isCorner(index)) continue;
      const band = stripBand(index);
      const strip: Box = { x0: band.x0, x1: band.x1, z0: band.z0, z1: band.z1 };
      expect(overlaps(labelBox(index), strip), `space ${index}`).toBe(false);
    }
  });

  it('keeps every name inside its tile', () => {
    for (let index = 0; index < 36; index++) {
      const centre = cellCentre(index);
      const box = labelBox(index);
      expect(box.x0).toBeGreaterThanOrEqual(centre.x - TILE_HALF - 1e-9);
      expect(box.x1).toBeLessThanOrEqual(centre.x + TILE_HALF + 1e-9);
      expect(box.z0).toBeGreaterThanOrEqual(centre.z - TILE_HALF - 1e-9);
      expect(box.z1).toBeLessThanOrEqual(centre.z + TILE_HALF + 1e-9);
    }
  });
});

describe('piece and building footprints', () => {
  // Half sizes in world units: a token is about 60 percent of a tile wide (design section 5.1); a tube house is
  // 0.3 wide and 0.28 deep; a corner prop fills most of its corner (see pieces.ts and buildings.ts).
  // A token is wide along the edge it stands on: across x on a row, across z on a column (table.ts turns it).
  const TOKEN_WIDE = 0.28;
  const TOKEN_DEEP = 0.13;
  const BUILDING_HALF = { x: 0.15, z: 0.14 };
  const PROP_HALF = { x: 0.4, z: 0.3 };
  const tokenHalf = (index: number) => (pieceDirection(index).x === 0 ? { x: TOKEN_WIDE, z: TOKEN_DEEP } : { x: TOKEN_DEEP, z: TOKEN_WIDE });

  it('keeps every token on its tile', () => {
    for (let index = 0; index < GAME_DATA.spaces.length; index++) {
      const centre = cellCentre(index);
      for (let seat = 0; seat < 4; seat++) {
        const slot = tokenSlot(index, seat);
        const half = tokenHalf(index);
        expect(Math.abs(slot.x - centre.x) + half.x).toBeLessThanOrEqual(TILE_HALF + 1e-6);
        expect(Math.abs(slot.z - centre.z) + half.z).toBeLessThanOrEqual(TILE_HALF + 1e-6);
      }
    }
  });

  it('keeps every street footprint (tokens and the building) clear of its name', () => {
    for (let index = 0; index < GAME_DATA.spaces.length; index++) {
      if (isCorner(index)) continue;
      const name = labelBox(index);
      for (let seat = 0; seat < 4; seat++) {
        const slot = tokenSlot(index, seat);
        const half = tokenHalf(index);
        expect(overlaps(name, around(slot, half.x, half.z)), `space ${index} seat ${seat}`).toBe(false);
      }
      const anchor = buildingAnchor(index);
      const dir = pieceDirection(index);
      // The building's footprint is wider along the edge than across it, so turn the half sizes to the edge.
      const halfX = dir.x === 0 ? BUILDING_HALF.x : BUILDING_HALF.z;
      const halfZ = dir.z === 0 ? BUILDING_HALF.x : BUILDING_HALF.z;
      expect(overlaps(name, around(anchor, halfX, halfZ)), `space ${index} building`).toBe(false);
    }
  });

  it('keeps every corner prop and token clear of its name', () => {
    for (let index = 0; index < GAME_DATA.spaces.length; index++) {
      if (!isCorner(index)) continue;
      const name = labelBox(index);
      expect(overlaps(name, around(cornerPropCentre(index), PROP_HALF.x, PROP_HALF.z)), `corner ${index} prop`).toBe(false);
      for (let seat = 0; seat < 4; seat++) {
        expect(overlaps(name, around(tokenSlot(index, seat), TOKEN_WIDE, TOKEN_DEEP)), `corner ${index} seat ${seat}`).toBe(false);
      }
    }
  });

  it('never has a footprint nearer the camera than a name it overlaps (nothing projects onto a name)', () => {
    // The camera is above the bottom edge. A footprint covers the ground further from the camera than itself, so
    // where a footprint and a name share an x range, the footprint must lie wholly further from the camera (lower z).
    for (let index = 0; index < GAME_DATA.spaces.length; index++) {
      const name = labelBox(index);
      const footprints: Box[] = [];
      const half = tokenHalf(index);
      for (let seat = 0; seat < 4; seat++) footprints.push(around(tokenSlot(index, seat), half.x, half.z));
      if (isCorner(index)) footprints.push(around(cornerPropCentre(index), PROP_HALF.x, PROP_HALF.z));
      else footprints.push(around(buildingAnchor(index), BUILDING_HALF.x, BUILDING_HALF.z));
      for (const footprint of footprints) {
        const sharesX = footprint.x0 < name.x1 - 1e-9 && name.x0 < footprint.x1 - 1e-9;
        if (sharesX) expect(footprint.z1, `space ${index}`).toBeLessThanOrEqual(name.z0 + 1e-6);
      }
    }
  });
});
