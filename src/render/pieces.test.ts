import { describe, expect, it } from 'vitest';
import { Box3, Quaternion, Vector3 } from 'three';
import { GAME_DATA } from '../rules/game-data.ts';
import { buildingGeometry, KIND_BY_LEVEL } from './buildings.ts';
import { decorGeometry } from './centre.ts';
import { triangleCount } from './parts.ts';
import { dieGeometry, faceNormal, restingOrientation, topValue, TOKEN_KINDS, tokenGeometry } from './pieces.ts';

// Budgets from design section 5.2: a token under 1,500 triangles, a building under 400, the board about 5,000.
const TOKEN_TRIANGLES = 1500;
const BUILDING_TRIANGLES = 400;

describe('the tokens', () => {
  it.each(TOKEN_KINDS)('%s fits a tile slot and stays within the triangle budget', (kind) => {
    const geometry = tokenGeometry(kind);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(triangleCount(geometry)).toBeLessThan(TOKEN_TRIANGLES);
    expect(box.max.y).toBeLessThanOrEqual(0.4);
    expect(box.min.y).toBeCloseTo(0, 6);
    expect(box.max.x - box.min.x).toBeLessThanOrEqual(0.24);
    expect(box.max.z - box.min.z).toBeLessThanOrEqual(0.24);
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
    expect(box.max.y).toBeLessThanOrEqual(0.25);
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
    expect(box.max.x - box.min.x).toBeLessThanOrEqual(0.34);
    expect(box.max.z - box.min.z).toBeLessThanOrEqual(0.28);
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
