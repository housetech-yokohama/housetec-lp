/**
 * UI fixtures only. These records are fictional and are never active inventory.
 * Replace through a reviewed publishing workflow before offering real properties.
 */
export const PROPERTY_TYPES = Object.freeze({
  house: '戸建て',
  apartment: 'マンション',
  land: '土地',
});

export const STATIONS = Object.freeze({
  hakuraku: '白楽',
  oguchi: '大口',
  higashihakuraku: '東白楽',
});

const shared = {
  sample: true,
  status: 'preview',
  address: '横浜市神奈川区（表示サンプル）',
  imageAlt: '物件写真が入る位置を示す画面確認用イラスト',
  floorplan: '/properties/assets/floorplan.svg',
};

export const properties = Object.freeze([
  {
    ...shared,
    id: 'sample-hakuraku-house',
    title: '白楽の戸建て｜掲載イメージ',
    priceMan: 4980,
    type: 'house',
    station: 'hakuraku',
    stationLabel: '白楽',
    walkMinutes: 9,
    layout: '3LDK',
    buildingArea: 92.4,
    landArea: 105.8,
    builtYear: 2014,
    image: '/properties/assets/house.svg',
    tags: ['戸建ての掲載例', '間取りを比較'],
    comment: '駅からの道のりも、一緒に確認しましょう。',
  },
  {
    ...shared,
    id: 'sample-hakuraku-apartment',
    title: '白楽のマンション｜掲載イメージ',
    priceMan: 3480,
    type: 'apartment',
    station: 'hakuraku',
    stationLabel: '白楽',
    walkMinutes: 7,
    layout: '2LDK',
    buildingArea: 61.2,
    landArea: null,
    builtYear: 2003,
    image: '/properties/assets/apartment.svg',
    tags: ['マンションの掲載例', '管理情報を確認'],
    comment: '毎日の暮らし方から、住まいを考えましょう。',
  },
  {
    ...shared,
    id: 'sample-oguchi-house',
    title: '大口の戸建て｜掲載イメージ',
    priceMan: 4280,
    type: 'house',
    station: 'oguchi',
    stationLabel: '大口',
    walkMinutes: 12,
    layout: '4LDK',
    buildingArea: 101.5,
    landArea: 110.3,
    builtYear: 2009,
    image: '/properties/assets/house.svg',
    tags: ['戸建ての掲載例', '広さを比較'],
    comment: '広さの数字だけでなく、使い方も一緒に。',
  },
  {
    ...shared,
    id: 'sample-higashihakuraku-land',
    title: '東白楽の土地｜掲載イメージ',
    priceMan: 3680,
    type: 'land',
    station: 'higashihakuraku',
    stationLabel: '東白楽',
    walkMinutes: 11,
    layout: '—',
    buildingArea: null,
    landArea: 120.6,
    builtYear: null,
    image: '/properties/assets/land.svg',
    floorplan: '/properties/assets/land-plan.svg',
    tags: ['土地の掲載例', '建築条件を確認'],
    comment: '建てたい家のイメージから、お話しください。',
  },
].map((property) => Object.freeze({ ...property, tags: Object.freeze(property.tags) })));

export default properties;
