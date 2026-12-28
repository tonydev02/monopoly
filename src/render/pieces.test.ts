import { describe, expect, it } from 'vitest';
import { Box3, Quaternion, Vector3 } from 'three';
import { GAME_DATA } from '../rules/game-data.ts';
import { buildingGeometry, KIND_BY_LEVEL } from './buildings.ts';
import { decorGeometry } from './centre.ts';
import { triangleCount } from './parts.ts';
import { DIE_SIZE, dieGeometry, faceNormal, restingOrientation, SEAT_COLOURS, topValue, TOKEN_KINDS, tokenGeometry } from './pieces.ts';
import { Color } from 'three';

// Budgets from design section 5.2: a token under 1,500 triangles, a building under 400, the board about 5,000.
const TOKEN_TRIANGLES = 1500;
const BUILDING_TRIANGLES = 400;

describe('the tokens', () => {
  it.each(TOKEN_KINDS)('%s is about 60 percent of a tile wide and fits its band, within the triangle budget', (kind) => {
    const geometry = tokenGeometry(kind);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(triangleCount(geometry)).toBeLessThan(TOKEN_TRIANGLES);
    expect(box.max.y).toBeLessThanOrEqual(0.42);
    // Round parts are faceted, so a wheel's lowest edge can sit a little above the base: within a centimetre.
    expect(Math.abs(box.min.y)).toBeLessThan(0.01);
    // A tile is one unit less its gap (0.94): 60 percent of that is about 0.56.
    expect(box.max.x - box.min.x).toBeGreaterThanOrEqual(0.5);
    expect(box.max.x - box.min.x).toBeLessThanOrEqual(0.6);
    // Across a band of 0.38 to 0.42 (layout.ts), the ring included.
    expect(box.max.z - box.min.z).toBeLessThanOrEqual(0.34);
  });

  it.each(TOKEN_KINDS.map((kind, seat) => [kind, seat] as const))('%s has its seat colour in its ring', (kind, seat) => {
    const colours = tokenGeometry(kind).getAttribute('color');
    const want = new Color(SEAT_COLOURS[seat]!);
    const found = Array.from({ length: colours.count }, (_, v) => v).some(
      (v) => Math.abs(colours.getX(v) - want.r) < 1e-4 && Math.abs(colours.getY(v) - want.g) < 1e-4 && Math.abs(colours.getZ(v) - want.b) < 1e-4,
    );
    expect(found).toBe(true);
  });

  it('has no NaN in any vertex', () => {
    for (const kind of TOKEN_KINDS) {
      const positions = tokenGeometry(kind).getAttribute('position').array;
      expect(Array.from(positions).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('the dice', () => {
  it.each([1, 2, 3, 4, 5, 6])('rests with %i on top, whatever way it turns', (value) => {
    for (const yaw of [0, 0.7, 2.1, 4.4]) {
      expect(topValue(restingOrientation(value, yaw))).toBe(value);
    }
  });

  it('keeps opposite faces adding to seven', () => {
    const up = new Vector3(0, 1, 0);
    expect(faceNormal(1).dot(faceNormal(6))).toBe(-1);
    expect(faceNormal(2).dot(faceNormal(5))).toBe(-1);
    expect(faceNormal(3).dot(faceNormal(4))).toBe(-1);
    expect(faceNormal(1).dot(up)).toBe(1);
  });

  it('sits on its base, within budget', () => {
    const geometry = dieGeometry();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.min.y).toBeGreaterThanOrEqual(-1e-6);
    expect(box.max.y).toBeLessThanOrEqual(DIE_SIZE + 0.01);
    expect(triangleCount(geometry)).toBeLessThan(TOKEN_TRIANGLES);
  });

  it('a tumble that ends at rest shows the rolled face', () => {
    const rest = restingOrientation(4, 1.3);
    const tumbling = rest.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0));
    expect(topValue(tumbling)).toBe(4);
  });
});

describe('the buildings', () => {
  it.each(Object.entries(KIND_BY_LEVEL))('the level %s building (%s) is within the triangle budget', (_level, kind) => {
    const geometry = buildingGeometry(kind as 'quan' | 'tube-2' | 'tube-4' | 'hotel');
    expect(triangleCount(geometry)).toBeLessThan(BUILDING_TRIANGLES);
    geometry.computeBoundingBox();
    const box = new Box3().copy(geometry.boundingBox!);
    // A tile's building footprint is 0.3 by 0.26 (layout.ts). A quán's parasol overhangs its stools, high above them.
    expect(box.max.x - box.min.x).toBeLessThanOrEqual(0.42);
    expect(box.max.z - box.min.z).toBeLessThanOrEqual(0.4);
  });

  it('a four-floor tube house is about one tile high and clearly taller than it is wide', () => {
    const geometry = buildingGeometry('tube-4');
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const height = box.max.y;
    const width = box.max.x - box.min.x;
    expect(height).toBeGreaterThanOrEqual(0.9);
    expect(height).toBeLessThanOrEqual(1.05);
    expect(height / width).toBeGreaterThan(2.5);
  });

  it('a hotel stands taller than a tile', () => {
    const geometry = buildingGeometry('hotel');
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.max.y).toBeGreaterThan(1.2);
  });

  it('grows in height from a quán to a hotel', () => {
    const heights = (['quan', 'tube-2', 'tube-4', 'hotel'] as const).map((kind) => {
      const geometry = buildingGeometry(kind);
      geometry.computeBoundingBox();
      return geometry.boundingBox!.max.y;
    });
    expect(heights[0]!).toBeLessThan(heights[1]!);
    expect(heights[1]!).toBeLessThan(heights[2]!);
    expect(heights[2]!).toBeLessThan(heights[3]!);
  });
});

describe('the static decor', () => {
  it('is one mesh of centre relief and corner props, in budget', () => {
    const geometry = decorGeometry(GAME_DATA.spaces);
    expect(triangleCount(geometry)).toBeLessThan(5000);
    expect(geometry.getAttribute('color').count).toBe(geometry.getAttribute('position').count);
  });
});
