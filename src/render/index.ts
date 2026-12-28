// 3D scene: the only folder that imports Three.js.
import { Color, PerspectiveCamera, Scene, WebGLRenderer } from 'three';

const PAPER = 0xf4ead5;

/** Draws one empty frame in the board's paper colour; the board itself comes later. */
export function createStage(canvas: HTMLCanvasElement): void {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);

  const scene = new Scene();
  scene.background = new Color(PAPER);
  const camera = new PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 100);

  renderer.render(scene, camera);
}
