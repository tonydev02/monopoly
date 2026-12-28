// 3D scene: the only folder that imports Three.js (apart from its own tests).
// Draws on demand: a frame is rendered when the camera moves, the window resizes, or on start. Nothing animates yet.
import {
  CanvasTexture,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GAME_DATA } from '../rules/game-data.ts';
import { buildBoardGeometry } from './board-geometry.ts';
import { paintLabelSheet } from './labels.ts';
import { PAPER } from './palette.ts';

const FOV_DEGREES = 35;
/** Radius of the sphere that must stay in view: the board's half-diagonal, with a margin. */
const FIT_RADIUS = 6.2;
/** Default view: 50 degrees above the board, from the bottom edge. */
const ELEVATION_RADIANS = (50 * Math.PI) / 180;
const ZOOM_IN_LIMIT = 0.4;
const ZOOM_OUT_LIMIT = 1.6;

export interface Stage {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
}

/** Distance at which the fit sphere fills the view, whichever of the vertical or horizontal field is narrower. */
function fitDistance(aspect: number): number {
  const vertical = (FOV_DEGREES * Math.PI) / 360;
  const horizontal = Math.atan(Math.tan(vertical) * aspect);
  return FIT_RADIUS / Math.sin(Math.min(vertical, horizontal));
}

/** Builds the board and the camera and starts drawing into the canvas. The menu is already on screen by then. */
export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);

  const scene = new Scene();
  scene.background = new Color(PAPER);

  const sheet = new CanvasTexture(paintLabelSheet(GAME_DATA.spaces));
  sheet.colorSpace = SRGBColorSpace;
  sheet.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const material = new MeshLambertMaterial({ map: sheet, vertexColors: true });
  const board = new Mesh(buildBoardGeometry(GAME_DATA.spaces, GAME_DATA.groups), material);
  board.matrixAutoUpdate = false; // the board never moves
  board.updateMatrix();
  scene.add(board);

  scene.add(new HemisphereLight(0xffffff, 0xd8c7a3, 2.0));
  const sun = new DirectionalLight(0xffffff, 1.375);
  sun.position.set(3, 10, 6);
  scene.add(sun);

  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.1, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0, 0);
  controls.enablePan = false;
  controls.enableDamping = false; // damping needs a frame loop; this scene has none
  controls.minPolarAngle = 0.15;
  controls.maxPolarAngle = 1.3;

  let fit = 0;
  const direction = { x: 0, y: Math.sin(ELEVATION_RADIANS), z: Math.cos(ELEVATION_RADIANS) };

  // Resizing keeps the user's zoom, scaled to the new fit distance.
  const layout = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const nextFit = fitDistance(camera.aspect);
    const current = fit === 0 ? nextFit : camera.position.distanceTo(controls.target) * (nextFit / fit);
    fit = nextFit;
    controls.minDistance = fit * ZOOM_IN_LIMIT;
    controls.maxDistance = fit * ZOOM_OUT_LIMIT;
    camera.position.set(
      controls.target.x + direction.x * current,
      controls.target.y + direction.y * current,
      controls.target.z + direction.z * current,
    );
    camera.updateProjectionMatrix();
    controls.update();
  };

  let pending = false;
  let firstFrameDone = false;
  const requestRender = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      renderer.render(scene, camera);
      if (!firstFrameDone) {
        firstFrameDone = true;
        performance.mark('board-ready');
      }
    });
  };

  controls.addEventListener('change', requestRender);
  window.addEventListener('resize', () => {
    layout();
    requestRender();
  });
  layout();
  requestRender();

  return { renderer, scene, camera, controls };
}
