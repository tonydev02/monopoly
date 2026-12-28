// The name panel: what a tapped or looked-up space offers. Phone users read the board through this, since the labels on
// the tiles are too small there. It is not modal: the board and the actions stay usable while it is open.
import type { GameState } from '../rules/index.ts';
import type { GameData } from '../rules/game-data.ts';
import { el } from './dom.ts';
import { spaceInfo } from './describe.ts';
import { t } from './i18n.ts';

export function nameplate(
  data: GameData,
  state: GameState,
  index: number,
  seatLabel: (seat: number) => string,
  onClose: () => void,
): HTMLElement | null {
  const info = spaceInfo(data, state, index, seatLabel);
  if (!info) return null;
  return el(
    'section',
    { className: 'nameplate', attrs: { 'aria-labelledby': 'nameplate-title', 'data-space': index } },
    el(
      'header',
      { className: 'nameplate-head' },
      el(
        'div',
        {},
        el('p', { className: 'kicker', text: info.kicker }),
        el('h2', { className: 'nameplate-title', text: info.title, attrs: { id: 'nameplate-title' } }),
      ),
      el('button', {
        className: 'dialog-close',
        text: '×',
        attrs: { type: 'button', 'aria-label': t('tileClose'), 'data-focus-key': 'nameplate-close' },
        on: { click: onClose },
      }),
    ),
    el(
      'dl',
      { className: 'facts' },
      ...info.rows.map((row) =>
        el('div', { className: 'fact' }, el('dt', { text: row.label }), row.value ? el('dd', { className: 'num', text: row.value }) : null),
      ),
    ),
    ...info.notes.map((note) => el('p', { className: 'hint', text: note })),
  );
}
