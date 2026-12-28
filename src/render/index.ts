// 3D scene: the only folder that imports Three.js (apart from its own tests).
// Draws on demand: a frame is drawn when the camera moves, the window resizes, the table changes, or a motion is
// still running. Nothing else asks for frames, so an idle board costs nothing.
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
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GAME_DATA } from '../rules/game-data.ts';
import { buildBoardGeometry } from './board-geometry.ts';
import { paintCalendar, type CalendarText } from './centre.ts';
import { paintLabelSheet } from './labels.ts';
import { centringOffset, fitDistance } from './framing.ts';
import { cellCentre, GRID, SPACE_COUNT, TILE_TOP } from './layout.ts';
import { Motion } from './motion.ts';
import { PAPER } from './palette.ts';
import { Table } from './table.ts';
import { tableSurface } from './surface.ts';
import { TetScene } from './tet.ts';

const FOV_DEGREES = 35;
/** Default view: 40 degrees above the board, from the bottom edge (lower than before, so buildings show their height). */
const ELEVATION_RADIANS = (40 * Math.PI) / 180;
const ZOOM_IN_LIMIT = 0.4;
const ZOOM_OUT_LIMIT = 1.6;
const CALENDAR_PX = { width: 400, height: 240 } as const;
/** The orbit pivot may pan no further than this from the board's middle, so the board cannot be panned away. */
const PAN_LIMIT = GRID * 0.3;

export interface StageOptions {
  /** Under reduced motion every animation ends at once, and the Tết scene is never shown. */
  readonly reducedMotion: boolean;
  /** The calendar's words in the interface language, read each time the calendar is painted. */
  readonly calendarText: () => CalendarText;
}

export interface Stage {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly motion: Motion;
  readonly table: Table;
  /** The Tết scene: lanterns and petals, on in a Tết round (tet.ts). */
  readonly tet: TetScene;
  /** Draws the calendar again, after a change of language. */
  repaint(): void;
  /**
   * The board space whose centre is nearest a client point (CSS pixels), or null when the point is not near any space.
   * Used for taps: the point must be within half a tile's width of the space centre on screen.
   */
  spaceAt(clientX: number, clientY: number): number | null;
}

/** Builds the board, the table and the camera and starts drawing into the canvas. The menu is already on screen by then. */
export function createStage(canvas: HTMLCanvasElement, options: StageOptions): Stage {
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

  // Lights, no real-time shadows (design section 5.2): a sky and ground hemisphere, a warm key from the front right and a
  // cool fill from the back left. The key and the fill make the tops and the upright faces read apart.
  scene.add(new HemisphereLight(0xffffff, 0xd8c7a3, 1.9));
  const key = new DirectionalLight(0xfff1dc, 1.3);
  key.position.set(3, 10, 6);
  const fill = new DirectionalLight(0xc9dde8, 0.4);
  fill.position.set(-7, 6, -5);
  scene.add(key, fill, tableSurface());

  let pending = false;
  let firstFrameDone = false;
  const requestRender = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(frame);
  };

  const motion = new Motion({ reducedMotion: options.reducedMotion, request: requestRender });

  const calendarCanvas = document.createElement('canvas');
  calendarCanvas.width = CALENDAR_PX.width;
  calendarCanvas.height = CALENDAR_PX.height;
  const calendarTexture = new CanvasTexture(calendarCanvas);
  calendarTexture.colorSpace = SRGBColorSpace;
  const tetScene = new TetScene(!options.reducedMotion);
  scene.add(tetScene.group);
  const table = new Table({
    motion,
    request: requestRender,
    calendar: {
      material: new MeshLambertMaterial({ map: calendarTexture }),
      paint(round, tet) {
        paintCalendar(calendarCanvas, round, tet, options.calendarText());
        calendarTexture.needsUpdate = true;
      },
    },
    tet: (on) => tetScene.setOn(on),
    spaces: GAME_DATA.spaces,
    groups: GAME_DATA.groups,
  });
  scene.add(table.group);

  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.1, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0, 0);
  // Panning (two fingers on a phone, right drag with a mouse) moves the pivot; the clamp below keeps the board in view.
  controls.enablePan = true;
  controls.enableDamping = false; // damping would need frames of its own; the scene draws on demand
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
    const nextFit = fitDistance(camera.aspect, FOV_DEGREES, ELEVATION_RADIANS);
    const current = fit === 0 ? nextFit : camera.position.distanceTo(controls.target) * (nextFit / fit);
    fit = nextFit;
    controls.minDistance = fit * ZOOM_IN_LIMIT;
    controls.maxDistance = fit * ZOOM_OUT_LIMIT;
    camera.position.set(
      controls.target.x + direction.x * current,
      controls.target.y + direction.y * current,
      controls.target.z + direction.z * current,
    );
    // Centre the board's box on the canvas; the orbit pivot stays on the board's middle.
    camera.setViewOffset(width, height, 0, centringOffset(current, camera.aspect, FOV_DEGREES, ELEVATION_RADIANS, height), width, height);
    camera.updateProjectionMatrix();
    controls.update();
  };

  function frame(): void {
    pending = false;
    const stillMoving = motion.tick();
    const petalsMoving = tetScene.tick(performance.now());
    renderer.render(scene, camera);
    if (!firstFrameDone) {
      firstFrameDone = true;
      performance.mark('board-ready');
    }
    if (stillMoving || petalsMoving) requestRender();
  }

  controls.addEventListener('change', () => {
    const target = controls.target;
    const x = Math.min(PAN_LIMIT, Math.max(-PAN_LIMIT, target.x));
    const z = Math.min(PAN_LIMIT, Math.max(-PAN_LIMIT, target.z));
    if (x !== target.x || z !== target.z) {
      target.set(x, target.y, z);
      controls.update(); // the clamped pivot is inside the limit, so this does not clamp again
    }
    requestRender();
  });
  // The canvas is sized by CSS (a side column on wide screens, the top of the screen on phones), so it is laid out
  // when its box changes, not when the window does.
  const observer = new ResizeObserver(() => {
    layout();
    requestRender();
  });
  observer.observe(canvas);
  layout();
  requestRender();

  const spaceAt = (clientX: number, clientY: number): number | null => {
    const rect = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    // Half a tile on screen: the board is ten tiles across the shorter side of the canvas.
    const radius = Math.min(rect.width, rect.height) * 0.05;
    const point = new Vector3();
    let best: number | null = null;
    let bestDistance = radius;
    for (let space = 0; space < SPACE_COUNT; space++) {
      const centre = cellCentre(space);
      point.set(centre.x, TILE_TOP, centre.z).project(camera);
      const x = rect.left + ((point.x + 1) / 2) * rect.width;
      const y = rect.top + ((1 - point.y) / 2) * rect.height;
      const distance = Math.hypot(clientX - x, clientY - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = space;
      }
    }
    return best;
  };

  return { renderer, scene, camera, controls, motion, table, tet: tetScene, repaint: () => table.repaint(), spaceAt };
}
