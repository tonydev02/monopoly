import { describe, expect, it } from 'vitest';
import { boardShare, fitDistance, FRAME_HEIGHT_SHARE, FRAME_WIDTH_SHARE } from './framing.ts';

const FOV = 35;
const ELEVATION = (40 * Math.PI) / 180;

describe('the default camera', () => {
  it('fills the width of a laptop screen first: the board is wider than tall on screen, so width is the limit', () => {
    // At 40 degrees the board is about 1.9 times as wide as it is tall on a 16:10 screen, so 95 percent of the width
    // leaves the height at about 81 percent of the smaller side (not 85: the width is the limit).
    const aspect = 1440 / 900;
    const share = boardShare(fitDistance(aspect, FOV, ELEVATION), aspect, FOV, ELEVATION);
    expect(share.width).toBeGreaterThan(FRAME_WIDTH_SHARE - 0.02);
    expect(share.width).toBeLessThanOrEqual(FRAME_WIDTH_SHARE + 1e-6);
    expect(share.height).toBeGreaterThan(0.78);
    expect(share.height).toBeLessThanOrEqual(FRAME_HEIGHT_SHARE + 1e-6);
  });

  it('fills the width of a phone in portrait', () => {
    const aspect = 390 / 844;
    const share = boardShare(fitDistance(aspect, FOV, ELEVATION), aspect, FOV, ELEVATION);
    expect(share.width).toBeGreaterThan(FRAME_WIDTH_SHARE - 0.02);
    expect(share.width).toBeLessThanOrEqual(FRAME_WIDTH_SHARE + 1e-6);
  });

  it('keeps the board in the frame at every size it is drawn at', () => {
    for (const [width, height] of [
      [1920, 1080],
      [1280, 720],
      [768, 1024],
      [390, 844],
    ] as const) {
      const aspect = width / height;
      const share = boardShare(fitDistance(aspect, FOV, ELEVATION), aspect, FOV, ELEVATION);
      expect(share.width).toBeLessThanOrEqual(FRAME_WIDTH_SHARE + 1e-6);
      expect(share.height).toBeLessThanOrEqual(FRAME_HEIGHT_SHARE + 1e-6);
    }
  });
});
