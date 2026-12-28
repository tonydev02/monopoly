// Every space, number and card of the game, from monopoly/artifact:game-design.html
// (sections 2 and 3). The rules module reads these values and holds no numbers of its own.
// Money is whole triệu đồng ("tr"). validate-game-data.ts checks this file's shape.

export type GroupId =
  | 'can-tho'
  | 'sai-gon'
  | 'da-lat'
  | 'nha-trang'
  | 'hoi-an'
  | 'da-nang'
  | 'hue'
  | 'ha-noi';

export interface Group {
  readonly id: GroupId;
  readonly city: string;
  readonly colourName: string;
  /** Hex colour, e.g. "#6FAE4E". */
  readonly colour: string;
}

export type CornerKind = 'start' | 'traffic-jam' | 'rest-stop' | 'mountain-pass';
export type FeeKind = 'toll' | 'property-tax';
export type DeckId = 'li-xi' | 'chuyen-pho';

/** Rent by build level: [empty lot, quán, 2 floors, 4 floors, hotel]. */
export type RentLevels = readonly [number, number, number, number, number];

export interface CornerSpace {
  readonly kind: 'corner';
  readonly name: string;
  readonly corner: CornerKind;
}

export interface StreetSpace {
  readonly kind: 'street';
  readonly name: string;
  readonly group: GroupId;
  readonly price: number;
  readonly rent: RentLevels;
  /** Rent on an empty lot when the owner holds the whole city. */
  readonly wholeCityRent: number;
  /** Cost of the level 1 stall (quán). */
  readonly stallCost: number;
  /** Cost of each floor: levels 2, 3 and 4. */
  readonly floorCost: number;
  readonly mortgage: number;
  readonly redeem: number;
}

export interface StationSpace {
  readonly kind: 'station';
  readonly name: string;
  readonly price: number;
  readonly mortgage: number;
  readonly redeem: number;
}

export interface MarketSpace {
  readonly kind: 'market';
  readonly name: string;
  readonly price: number;
  readonly mortgage: number;
  readonly redeem: number;
}

export interface FeeSpace {
  readonly kind: 'fee';
  readonly name: string;
  readonly fee: FeeKind;
}

export interface DeckSpace {
  readonly kind: 'deck';
  readonly name: string;
  readonly deck: DeckId;
}

export type Space = CornerSpace | StreetSpace | StationSpace | MarketSpace | FeeSpace | DeckSpace;

export type KeepBenefit = 'halfNextBuild' | 'cancelRentOwed' | 'cancelRoadDelay';

export type CardEffect =
  | { readonly kind: 'collect'; readonly amount: number }
  | { readonly kind: 'collectFromOthers'; readonly amount: number }
  | { readonly kind: 'pay'; readonly amount: number }
  | { readonly kind: 'payPerBuildLevel'; readonly amount: number; readonly max: number }
  | { readonly kind: 'moveTo'; readonly space: number; readonly collectSalary: boolean }
  | { readonly kind: 'moveToNextStation'; readonly collectSalary: boolean }
  | { readonly kind: 'moveToChosenSpace'; readonly collectSalary: boolean }
  | { readonly kind: 'collectPerProperty'; readonly amount: number }
  | {
      readonly kind: 'everyPlayerPaysPerBuildLevel';
      readonly amount: number;
      readonly groups: readonly GroupId[];
    }
  | {
      readonly kind: 'everyPlayerPaysPerStreetAtLevel';
      readonly level: number;
      readonly amount: number;
    }
  | { readonly kind: 'sellOneLevel' }
  | { readonly kind: 'keep'; readonly benefit: KeepBenefit };

export interface Card {
  readonly name: string;
  readonly effect: CardEffect;
}

export interface MarketRentRule {
  /** Share of the visitor's cash, in percent. */
  readonly percent: number;
  readonly min: number;
  readonly max: number;
}

export interface GameData {
  /** The game ends after this round if more than one player is left. */
  readonly roundCap: number;
  readonly startingCash: number;
  readonly salary: number;
  readonly tetRounds: readonly number[];
  readonly tetBonus: number;
  /** Multiplier on street and station rent in a Tết round. Markets are not multiplied. */
  readonly tetRentMultiplier: number;
  readonly tollFee: number;
  readonly propertyTax: {
    readonly perProperty: number;
    readonly perBuildLevel: number;
    readonly max: number;
  };
  /** Xe ôm: paid to leave Kẹt Xe. */
  readonly trafficJamReleaseFee: number;
  /** Paid to take the Hải Vân tunnel. */
  readonly passTunnelFee: number;
  readonly auction: {
    /** Lowest first bid, in percent of the price. */
    readonly openingBidPercent: number;
    readonly minimumRaise: number;
  };
  /** Percent of a build level's cost returned when it is sold. */
  readonly sellBackPercent: number;
  readonly tradeProposalsPerTurn: number;
  readonly extraRollsOnDoubles: number;
  /** Station rent for 1, 2, 3 and 4 unmortgaged stations owned. */
  readonly stationRentByOwned: readonly [number, number, number, number];
  readonly marketRent: {
    readonly oneOwned: MarketRentRule;
    readonly bothOwned: MarketRentRule;
  };
  readonly groups: readonly Group[];
  /** The board in order, clockwise from Khởi Hành (index 0) to the last space (index 35). */
  readonly spaces: readonly Space[];
  readonly decks: Readonly<Record<DeckId, readonly Card[]>>;
}

export const GAME_DATA: GameData = {
  roundCap: 60,
  startingCash: 1500,
  salary: 150,
  tetRounds: [12, 24, 36, 48, 60],
  tetBonus: 95,
  tetRentMultiplier: 1.5,
  tollFee: 50,
  propertyTax: { perProperty: 10, perBuildLevel: 10, max: 250 },
  trafficJamReleaseFee: 50,
  passTunnelFee: 50,
  auction: { openingBidPercent: 50, minimumRaise: 10 },
  sellBackPercent: 50,
  tradeProposalsPerTurn: 3,
  extraRollsOnDoubles: 1,
  stationRentByOwned: [41, 96, 164, 274],
  marketRent: {
    oneOwned: { percent: 5, min: 20, max: 150 },
    bothOwned: { percent: 10, min: 40, max: 300 },
  },

  groups: [
    { id: 'can-tho', city: 'Cần Thơ', colourName: 'Xanh lúa', colour: '#6FAE4E' },
    { id: 'sai-gon', city: 'Sài Gòn', colourName: 'Vàng nắng', colour: '#F0B429' },
    { id: 'da-lat', city: 'Đà Lạt', colourName: 'Hồng mai anh đào', colour: '#E58AAE' },
    { id: 'nha-trang', city: 'Nha Trang', colourName: 'Xanh biển', colour: '#2C93D1' },
    { id: 'hoi-an', city: 'Hội An', colourName: 'Cam đèn lồng', colour: '#E8702A' },
    { id: 'da-nang', city: 'Đà Nẵng', colourName: 'Xanh ngọc', colour: '#17A398' },
    { id: 'hue', city: 'Huế', colourName: 'Tím Huế', colour: '#7B4FA6' },
    { id: 'ha-noi', city: 'Hà Nội', colourName: 'Đỏ son', colour: '#C5302A' },
  ],

  spaces: [
    { kind: 'corner', name: 'Khởi Hành', corner: 'start' },
    {
      kind: 'street',
      name: 'Đường Hai Bà Trưng',
      group: 'can-tho',
      price: 80,
      rent: [7, 27, 82, 165, 254],
      wholeCityRent: 21,
      stallCost: 22,
      floorCost: 44,
      mortgage: 40,
      redeem: 48,
    },
    {
      kind: 'street',
      name: 'Đại lộ Hòa Bình',
      group: 'can-tho',
      price: 100,
      rent: [14, 34, 103, 206, 316],
      wholeCityRent: 21,
      stallCost: 22,
      floorCost: 55,
      mortgage: 50,
      redeem: 60,
    },
    { kind: 'fee', name: 'Trạm Thu Phí', fee: 'toll' },
    {
      kind: 'street',
      name: 'Đường Bùi Viện',
      group: 'sai-gon',
      price: 340,
      rent: [75, 254, 761, 1523, 2329],
      wholeCityRent: 164,
      stallCost: 58,
      floorCost: 122,
      mortgage: 170,
      redeem: 204,
    },
    { kind: 'deck', name: 'Lì Xì', deck: 'li-xi' },
    {
      kind: 'street',
      name: 'Đường Nguyễn Huệ',
      group: 'sai-gon',
      price: 360,
      rent: [90, 269, 806, 1612, 2478],
      wholeCityRent: 179,
      stallCost: 65,
      floorCost: 129,
      mortgage: 180,
      redeem: 216,
    },
    { kind: 'station', name: 'Ga Sài Gòn', price: 200, mortgage: 100, redeem: 120 },
    {
      kind: 'street',
      name: 'Đường Đồng Khởi',
      group: 'sai-gon',
      price: 400,
      rent: [90, 299, 896, 1791, 2747],
      wholeCityRent: 194,
      stallCost: 72,
      floorCost: 144,
      mortgage: 200,
      redeem: 240,
    },
    { kind: 'corner', name: 'Kẹt Xe', corner: 'traffic-jam' },
    {
      kind: 'street',
      name: 'Đường Phan Đình Phùng',
      group: 'da-lat',
      price: 140,
      rent: [10, 36, 109, 217, 331],
      wholeCityRent: 21,
      stallCost: 44,
      floorCost: 77,
      mortgage: 70,
      redeem: 84,
    },
    { kind: 'market', name: 'Chợ Đà Lạt', price: 150, mortgage: 75, redeem: 90 },
    {
      kind: 'street',
      name: 'Đường Trần Quốc Toản',
      group: 'da-lat',
      price: 160,
      rent: [16, 41, 124, 248, 382],
      wholeCityRent: 26,
      stallCost: 44,
      floorCost: 88,
      mortgage: 80,
      redeem: 96,
    },
    { kind: 'deck', name: 'Chuyện Phố', deck: 'chuyen-pho' },
    {
      kind: 'street',
      name: 'Đường Yersin',
      group: 'nha-trang',
      price: 180,
      rent: [19, 56, 167, 334, 514],
      wholeCityRent: 37,
      stallCost: 44,
      floorCost: 98,
      mortgage: 90,
      redeem: 108,
    },
    { kind: 'station', name: 'Ga Nha Trang', price: 200, mortgage: 100, redeem: 120 },
    {
      kind: 'street',
      name: 'Đường Trần Phú',
      group: 'nha-trang',
      price: 200,
      rent: [19, 62, 186, 371, 569],
      wholeCityRent: 37,
      stallCost: 55,
      floorCost: 109,
      mortgage: 100,
      redeem: 120,
    },
    { kind: 'fee', name: 'Thuế Nhà Đất', fee: 'property-tax' },
    { kind: 'corner', name: 'Trạm Dừng Chân', corner: 'rest-stop' },
    {
      kind: 'street',
      name: 'Đường Phan Châu Trinh',
      group: 'hoi-an',
      price: 220,
      rent: [60, 164, 493, 985, 1508],
      wholeCityRent: 104,
      stallCost: 43,
      floorCost: 79,
      mortgage: 110,
      redeem: 132,
    },
    {
      kind: 'street',
      name: 'Đường Nguyễn Thái Học',
      group: 'hoi-an',
      price: 240,
      rent: [60, 179, 537, 1075, 1642],
      wholeCityRent: 119,
      stallCost: 43,
      floorCost: 86,
      mortgage: 120,
      redeem: 144,
    },
    { kind: 'deck', name: 'Lì Xì', deck: 'li-xi' },
    {
      kind: 'street',
      name: 'Đường Bạch Đằng',
      group: 'hoi-an',
      price: 260,
      rent: [60, 194, 582, 1164, 1791],
      wholeCityRent: 119,
      stallCost: 43,
      floorCost: 93,
      mortgage: 130,
      redeem: 156,
    },
    {
      kind: 'street',
      name: 'Đường 2 Tháng 9',
      group: 'da-nang',
      price: 280,
      rent: [60, 209, 627, 1254, 1926],
      wholeCityRent: 134,
      stallCost: 50,
      floorCost: 101,
      mortgage: 140,
      redeem: 168,
    },
    { kind: 'station', name: 'Ga Đà Nẵng', price: 200, mortgage: 100, redeem: 120 },
    {
      kind: 'street',
      name: 'Đường Nguyễn Văn Linh',
      group: 'da-nang',
      price: 300,
      rent: [75, 224, 672, 1344, 2060],
      wholeCityRent: 149,
      stallCost: 58,
      floorCost: 108,
      mortgage: 150,
      redeem: 180,
    },
    {
      kind: 'street',
      name: 'Đường Võ Nguyên Giáp',
      group: 'da-nang',
      price: 320,
      rent: [75, 239, 717, 1433, 2194],
      wholeCityRent: 149,
      stallCost: 58,
      floorCost: 115,
      mortgage: 160,
      redeem: 192,
    },
    { kind: 'corner', name: 'Đèo Hải Vân', corner: 'mountain-pass' },
    {
      kind: 'street',
      name: 'Đường Trần Hưng Đạo',
      group: 'hue',
      price: 110,
      rent: [12, 35, 93, 192, 297],
      wholeCityRent: 23,
      stallCost: 33,
      floorCost: 66,
      mortgage: 55,
      redeem: 66,
    },
    {
      kind: 'street',
      name: 'Đường Lê Lợi',
      group: 'hue',
      price: 130,
      rent: [12, 35, 117, 227, 350],
      wholeCityRent: 23,
      stallCost: 33,
      floorCost: 66,
      mortgage: 65,
      redeem: 78,
    },
    { kind: 'deck', name: 'Chuyện Phố', deck: 'chuyen-pho' },
    { kind: 'station', name: 'Ga Hà Nội', price: 200, mortgage: 100, redeem: 120 },
    {
      kind: 'street',
      name: 'Phố Hàng Ngang',
      group: 'ha-noi',
      price: 420,
      rent: [104, 313, 940, 1881, 2881],
      wholeCityRent: 194,
      stallCost: 72,
      floorCost: 151,
      mortgage: 210,
      redeem: 252,
    },
    { kind: 'market', name: 'Chợ Đồng Xuân', price: 150, mortgage: 75, redeem: 90 },
    {
      kind: 'street',
      name: 'Phố Hàng Đào',
      group: 'ha-noi',
      price: 440,
      rent: [104, 328, 985, 1971, 3016],
      wholeCityRent: 209,
      stallCost: 79,
      floorCost: 158,
      mortgage: 220,
      redeem: 264,
    },
    {
      kind: 'street',
      name: 'Phố Tràng Tiền',
      group: 'ha-noi',
      price: 480,
      rent: [119, 358, 1075, 2150, 3299],
      wholeCityRent: 224,
      stallCost: 86,
      floorCost: 173,
      mortgage: 240,
      redeem: 288,
    },
  ],

  decks: {
    'li-xi': [
      { name: 'Lì xì đầu năm', effect: { kind: 'collect', amount: 50 } },
      { name: 'Trúng xổ số kiến thiết', effect: { kind: 'collect', amount: 150 } },
      { name: 'Kiều hối người thân gửi về', effect: { kind: 'collect', amount: 120 } },
      { name: 'Được mùa cà phê', effect: { kind: 'collect', amount: 100 } },
      { name: 'Hoàn thuế', effect: { kind: 'collect', amount: 60 } },
      { name: 'Sinh nhật', effect: { kind: 'collectFromOthers', amount: 20 } },
      { name: 'Mừng cưới bạn thân', effect: { kind: 'pay', amount: 50 } },
      { name: 'Hỏng xe máy', effect: { kind: 'pay', amount: 40 } },
      { name: 'Học phí cho con', effect: { kind: 'pay', amount: 80 } },
      {
        name: 'Tiền điện mùa nóng',
        effect: { kind: 'payPerBuildLevel', amount: 10, max: 200 },
      },
      { name: 'Thợ quen giảm giá', effect: { kind: 'keep', benefit: 'halfNextBuild' } },
      { name: 'Khách quen', effect: { kind: 'keep', benefit: 'cancelRentOwed' } },
    ],
    'chuyen-pho': [
      {
        name: 'Xe khách đêm',
        effect: { kind: 'moveTo', space: 0, collectSalary: true },
      },
      { name: 'Lên tàu Thống Nhất', effect: { kind: 'moveToNextStation', collectSalary: true } },
      {
        name: 'Festival Huế',
        effect: { kind: 'moveTo', space: 29, collectSalary: true },
      },
      {
        name: 'Mùa hoa Đà Lạt',
        effect: { kind: 'moveTo', space: 12, collectSalary: true },
      },
      { name: 'Vé máy bay giá rẻ', effect: { kind: 'moveToChosenSpace', collectSalary: true } },
      {
        name: 'Giờ tan tầm',
        effect: { kind: 'moveTo', space: 9, collectSalary: false },
      },
      { name: 'Phạt nguội', effect: { kind: 'pay', amount: 60 } },
      { name: 'Sốt đất', effect: { kind: 'collectPerProperty', amount: 20 } },
      {
        name: 'Bão đổ bộ miền Trung',
        effect: {
          kind: 'everyPlayerPaysPerBuildLevel',
          amount: 30,
          groups: ['hoi-an', 'da-nang', 'hue'],
        },
      },
      {
        name: 'Dẹp vỉa hè',
        effect: { kind: 'everyPlayerPaysPerStreetAtLevel', level: 1, amount: 30 },
      },
      { name: 'Giải tỏa mặt bằng', effect: { kind: 'sellOneLevel' } },
      { name: 'Xe ôm quen', effect: { kind: 'keep', benefit: 'cancelRoadDelay' } },
    ],
  },
};
