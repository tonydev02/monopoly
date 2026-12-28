import { createStage } from './render/index.ts';
import { mountUi } from './ui/index.ts';

const ui = document.querySelector<HTMLElement>('#ui');
const canvas = document.querySelector<HTMLCanvasElement>('#stage');
if (!ui || !canvas) throw new Error('index.html is missing #ui or #stage');

// HTML first, so there is something to read while the scene builds.
mountUi(ui);
createStage(canvas);
