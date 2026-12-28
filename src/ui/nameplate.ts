// The property card: what a space offers. The tile lookup and a tap on the board open it over the board (the name
// panel, not modal); a buy decision shows the same card in the action bar, so the board is never covered for it.
// The card shows the city's colour, how much of the city is owned and by whom, the rent at each level with the level
// in force marked, the price, and the mortgage value. Words and numbers come from describe.ts.
import type { GameState } from '../rules/index.ts';
import type { GameData } from '../rules/game-data.ts';
import { el, type Child } from './dom.ts';
import { spaceInfo } from './describe.ts';
import { format, t } from './i18n.ts';

export interface CardOptions {
  /** The id prefix of the card's title, so two cards on screen do not share an id. */
  readonly idPrefix: string;
  /** Adds a close button when given. */
  readonly onClose?: () => void;
}

export function propertyCard(
  data: GameData,
  state: GameState,
  index: number,
  seatLabel: (seat: number) => string,
  options: CardOptions,
): HTMLElement | null {
  const info = spaceInfo(data, state, index, seatLabel);
  if (!info) return null;
  const titleId = `${options.idPrefix}-title`;
  const head: Child[] = [
    el(
      'div',
      {},
      info.kicker
        ? el('p', { className: 'kicker', style: info.colour ? { '--city': info.colour } : {} }, info.colour ? el('span', { className: 'city-mark', attrs: { 'aria-hidden': true } }) : null, info.kicker)
        : null,
      el('h2', { className: 'nameplate-title', text: info.title, attrs: { id: titleId } }),
    ),
  ];
  if (options.onClose) {
    head.push(
      el('button', {
        className: 'dialog-close',
        text: '×',
        attrs: { type: 'button', 'aria-label': t('tileClose'), 'data-focus-key': `${options.idPrefix}-close` },
        on: { click: options.onClose },
      }),
    );
  }
  return el(
    'section',
    { className: 'nameplate', attrs: { 'aria-labelledby': titleId, 'data-space': index } },
    el('header', { className: 'nameplate-head' }, ...head),
    info.group
      ? el('p', { className: 'group-line' }, el('span', { text: format(t('tileGroupOwned'), { owned: info.group.owned, total: info.group.total }) }), info.group.owners ? el('span', { className: 'group-owners', text: ` · ${info.group.owners}` }) : null)
      : null,
    info.rents.length > 0
      ? el(
          'ol',
          { className: 'rent-levels', attrs: { 'aria-label': t('tileRentHeading') } },
          ...info.rents.map((rent) =>
            el(
              'li',
              { className: 'rent-level', attrs: { 'data-current': rent.current } },
              el('span', { text: rent.label }),
              el('b', { className: 'num', text: rent.value }),
            ),
          ),
        )
      : null,
    el(
      'dl',
      { className: 'facts' },
      ...info.rows.map((row) => el('div', { className: 'fact' }, el('dt', { text: row.label }), row.value ? el('dd', { className: 'num', text: row.value }) : null)),
    ),
    ...info.notes.map((note) => el('p', { className: 'hint', text: note })),
  );
}
