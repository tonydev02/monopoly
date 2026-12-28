// Colours from monopoly/artifact:game-design.html section 5.1. The eight city colours are not here:
// they come from GAME_DATA.groups, so the board never copies them by hand.

export const PAPER = '#F4EAD5';
export const INK = '#22304A';
export const LACQUER = '#B5352A';
/** Board frame and the gaps between tiles: a shade darker than the paper, so tiles read as separate. Derived, not in the design. */
export const FRAME = '#DCCBA6';
/** Side walls of the board slab: darker again, so the depth reads from the default camera. Derived, not in the design. */
export const WALL = '#C8B38D';

// Accents and pieces. The design names lacquer red and jade and gives no hex values; these are derived for the pieces.
export const JADE = '#2E8F7B';
export const STRAW = '#E6C97A';
export const WOOD = '#8C5A3C';
export const COFFEE = '#6B3F24';
export const ALUMINIUM = '#B8BEC6';
export const CREAM = '#FFF8E8';
export const IVORY = '#FFFDF6';
export const SEA = '#9ACFD9';
export const LAND = '#E8D3A4';
export const STONE = '#2B2B2B';
export const MOUNTAIN = '#6E8B5A';
/** Pastel walls for the tube houses: each street gets one, chosen by its space number. */
export const TUBE_PASTELS = ['#F6C9B8', '#BFE3D0', '#CFE0F5', '#F5E3A1', '#E3C6E8', '#F3D0D0', '#CDEBE4', '#F0DCB4'] as const;
