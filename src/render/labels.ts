// Paints every space name, with its Vietnamese diacritics, onto one canvas at run time.
// No font file: the stack below uses fonts already on the machine. Each name is shrunk until it fits its cell.

import type { Space } from '../rules/game-data.ts';
import { INK, LACQUER, PAPER } from './palette.ts';
import { SHEET_CELL_PX, SHEET_CELLS, SHEET_PX, WHITE_PATCH } from './layout.ts';

export const FONT_STACK =
  '"Segoe UI", "Helvetica Neue", Arial, "Noto Sans", "DejaVu Sans", "Liberation Sans", system-ui, sans-serif';

/** The text box inside a cell, as a fraction of the cell: the rest is margin, where the group strip sits. */
const TEXT_BOX = 0.66;
const MAX_LINES = 4;
const LARGEST_FONT_PX = 56;
const SMALLEST_FONT_PX = 18;
const LINE_HEIGHT = 1.2;

/** Greedy word wrap. A single word wider than the box is kept whole; the caller then tries a smaller size. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface Fit {
  readonly fontPx: number;
  readonly lines: string[];
}

/** The largest font size at which the name fits the text box in at most MAX_LINES lines. */
function fitName(ctx: CanvasRenderingContext2D, name: string, box: number): Fit {
  for (let fontPx = LARGEST_FONT_PX; fontPx >= SMALLEST_FONT_PX; fontPx -= 2) {
    ctx.font = `600 ${fontPx}px ${FONT_STACK}`;
    const lines = wrap(ctx, name, box);
    const height = lines.length * fontPx * LINE_HEIGHT;
    if (lines.length <= MAX_LINES && height <= box) return { fontPx, lines };
  }
  throw new Error(`"${name}" does not fit its label at ${SMALLEST_FONT_PX}px`);
}

/**
 * Returns the label sheet: cell i holds the name of space i, and the white patch is left white.
 * Needs a browser (uses a canvas); the board geometry does not.
 */
export function paintLabelSheet(spaces: readonly Space[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET_PX;
  canvas.height = SHEET_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available for the label sheet');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, SHEET_PX, SHEET_PX);

  const box = SHEET_CELL_PX * TEXT_BOX;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  spaces.forEach((space, index) => {
    const col = index % SHEET_CELLS;
    const row = Math.floor(index / SHEET_CELLS);
    const x = col * SHEET_CELL_PX;
    const y = row * SHEET_CELL_PX;
    ctx.fillStyle = PAPER;
    ctx.fillRect(x, y, SHEET_CELL_PX, SHEET_CELL_PX);

    const fit = fitName(ctx, space.name, box);
    ctx.fillStyle = space.kind === 'corner' ? LACQUER : INK;
    const cx = x + SHEET_CELL_PX / 2;
    const cy = y + SHEET_CELL_PX / 2;
    const step = fit.fontPx * LINE_HEIGHT;
    const first = cy - ((fit.lines.length - 1) * step) / 2;
    fit.lines.forEach((line, n) => ctx.fillText(line, cx, first + n * step));
  });

  // The patch the strips sample: white, so the vertex colour shows through unchanged.
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(WHITE_PATCH.x0, WHITE_PATCH.y0, WHITE_PATCH.x1 - WHITE_PATCH.x0, WHITE_PATCH.y1 - WHITE_PATCH.y0);
  return canvas;
}
