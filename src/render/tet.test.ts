import { describe, expect, it } from 'vitest';
import { InstancedMesh } from 'three';
import { TetScene } from './tet.ts';

/** The petals' instance matrices, as numbers, so two frames can be compared. */
function petalMatrices(scene: TetScene): number[] {
  const petals = scene.group.children.find((child): child is InstancedMesh => child instanceof InstancedMesh && child.count > 0 && child.count === 36);
  return petals ? [...petals.instanceMatrix.array] : [];
}

describe('the Tết scene', () => {
  it('is shown only while a Tết round is on', () => {
    const scene = new TetScene(true);
    expect(scene.group.visible).toBe(false);
    scene.setOn(true);
    expect(scene.group.visible).toBe(true);
    scene.setOn(false);
    expect(scene.group.visible).toBe(false);
    expect(scene.tick(1000)).toBe(false);
  });

  it('is never shown under reduced motion, not even in a Tết round', () => {
    const scene = new TetScene(false);
    scene.setOn(true);
    expect(scene.group.visible).toBe(false);
    expect(scene.tick(1000)).toBe(false);
  });

  it('keeps the petals falling while it is on, and stops asking for frames when it is off', () => {
    const scene = new TetScene(true);
    scene.setOn(true);
    expect(scene.tick(1000)).toBe(true);
    const first = petalMatrices(scene);
    expect(scene.tick(1500)).toBe(true);
    expect(petalMatrices(scene)).not.toEqual(first);
    scene.setOn(false);
    expect(scene.tick(2000)).toBe(false);
  });

  it('is light: a few hundred triangles in three draw calls', () => {
    const scene = new TetScene(true);
    expect(scene.triangleCount()).toBeGreaterThan(0);
    expect(scene.triangleCount()).toBeLessThanOrEqual(1000);
    expect(scene.group.children).toHaveLength(3);
  });
});
