import test from 'node:test';
import assert from 'node:assert/strict';
import { properties } from '../properties-data.mjs';
import {
  FAVORITES_KEY, selectProperties, sortProperties, formatPrice, safePropertyId,
  getFavorites, writeFavorites, getProperty, buildContactUrl, isPublishable, normalizeFilters, tokyoDay,
} from '../catalog.mjs';

const ids = (items) => items.map((item) => item.id);
const [house, apartment, oguchi, land] = properties;
const today = '2026-10-27';
const live = (overrides = {}) => ({
  ...house, id: 'verified-live-property', sample: false, status: 'published',
  validThrough: '2026-10-28', ...overrides,
});

test('publication dates follow the Japan calendar at the UTC day boundary', () => {
  assert.equal(tokyoDay(new Date('2026-12-18T16:00:00Z')), '2026-12-19');
  assert.equal(tokyoDay(new Date('2026-12-18T14:59:59Z')), '2026-12-18');
});

function memoryStorage(value = null) {
  let stored = value;
  return {
    getItem(key) { assert.equal(key, FAVORITES_KEY); return stored; },
    setItem(key, next) { assert.equal(key, FAVORITES_KEY); stored = next; },
    read() { return stored; },
  };
}

test('every fixture is explicitly fictional preview data', () => {
  assert.equal(properties.length, 4);
  assert.deepEqual(ids(properties), [
    'sample-hakuraku-house', 'sample-hakuraku-apartment', 'sample-oguchi-house', 'sample-higashihakuraku-land',
  ]);
  for (const item of properties) {
    assert.equal(item.sample, true);
    assert.equal(item.status, 'preview');
    assert.match(item.title, /掲載イメージ/);
    assert.equal(item.address, '横浜市神奈川区（表示サンプル）');
    assert.equal(item.tags.length, 2);
    assert.equal(isPublishable(item, today), false);
  }
});

test('filters combine type, station, price, walk, and normalized keyword', () => {
  assert.deepEqual(ids(selectProperties(properties, {
    type: 'house', station: 'hakuraku', maxPrice: '5000', walk: '10', keyword: '白楽 ３ＬＤＫ',
  })), [house.id]);
  assert.deepEqual(ids(selectProperties(properties, {
    station: 'hakuraku', maxPrice: 4000, walk: 7,
  })), [apartment.id]);
  assert.deepEqual(ids(selectProperties(properties, { type: 'land' })), [land.id]);
  assert.equal(selectProperties(properties, { type: 'house', maxPrice: '3000' }).length, 0);
  assert.equal(selectProperties(properties, { keyword: '存在しない条件' }).length, 0);
});

test('favorites filtering handles sets and arrays without mutating source records', () => {
  const favorites = new Set([land.id, house.id]);
  assert.deepEqual(ids(selectProperties(properties, { favoritesOnly: true, favorites })), [house.id, land.id]);
  assert.deepEqual(ids(selectProperties(properties, { favoritesOnly: true, favorites: [oguchi.id] })), [oguchi.id]);
  assert.equal(selectProperties(properties, { favoritesOnly: true }).length, 0);
  assert.equal(favorites.size, 2);
  assert.equal(properties.length, 4);
});

test('all available sorts have useful order and leave the source order intact', () => {
  const before = ids(properties);
  assert.deepEqual(ids(sortProperties(properties, 'price-asc')), [apartment.id, land.id, oguchi.id, house.id]);
  assert.deepEqual(ids(sortProperties(properties, 'price-desc')), [house.id, oguchi.id, land.id, apartment.id]);
  assert.deepEqual(ids(sortProperties(properties, 'walk-asc')), [apartment.id, house.id, land.id, oguchi.id]);
  assert.deepEqual(ids(sortProperties(properties, 'area-desc')), [land.id, oguchi.id, house.id, apartment.id]);
  assert.deepEqual(ids(sortProperties(properties, 'year-desc')), [house.id, oguchi.id, apartment.id, land.id]);
  assert.deepEqual(ids(sortProperties(properties, 'not-a-sort')), before);
  assert.deepEqual(ids(properties), before);
  assert.notEqual(sortProperties(properties), properties);
});

test('malformed query values are ignored safely and never evaluated', () => {
  const params = new URLSearchParams('type=%3Cscript%3E&station=unknown&maxPrice=-1&walk=NaN&keyword=%E0%A4%A');
  const normalized = normalizeFilters(params);
  assert.equal(normalized.type, '');
  assert.equal(normalized.station, '');
  assert.equal(normalized.maxPrice, null);
  assert.equal(normalized.walk, null);
  assert.equal(typeof normalized.keyword, 'string');
  assert.doesNotThrow(() => selectProperties(properties, params));
  assert.equal(selectProperties(properties, { maxPrice: 'Infinity', walk: '1e3' }).length, 4);
  assert.equal(selectProperties(properties, { type: ['house'], keyword: { toString() { throw new Error('no'); } } }).length, 4);
  assert.equal(selectProperties(null, {}).length, 0);
  assert.equal(selectProperties(properties, null).length, 4);
});

test('prices have a consistent Japanese format and invalid numbers cannot appear as prices', () => {
  assert.equal(formatPrice(4980), '4,980万円');
  assert.equal(formatPrice(3480.5), '3,480.5万円');
  for (const value of [0, -1, null, undefined, '4980', Number.NaN, Infinity]) {
    assert.equal(formatPrice(value), '価格未設定');
  }
});

test('property lookup validates identifiers and returns a controlled missing result', () => {
  assert.equal(safePropertyId(house.id), house.id);
  assert.equal(getProperty(properties, house.id), house);
  for (const value of ['../../secrets', '<img src=x>', '//other.example', '%2F', ' sample-house ', '', null, undefined, 'x'.repeat(81)]) {
    assert.equal(safePropertyId(value), null);
    assert.equal(getProperty(properties, value), null);
  }
  assert.equal(getProperty(properties, 'sample-does-not-exist'), null);
  assert.equal(getProperty([], house.id), null);
});

test('favorites persistence deduplicates safe identifiers and stores no additional values', () => {
  const storage = memoryStorage();
  assert.equal(writeFavorites(storage, [house.id, apartment.id, house.id, '../../bad', null, { email: 'unused' }]), true);
  assert.deepEqual(JSON.parse(storage.read()), [house.id, apartment.id]);
  assert.deepEqual(getFavorites(storage), [house.id, apartment.id]);
  assert.equal(writeFavorites(storage, []), true);
  assert.deepEqual(getFavorites(storage), []);
});

test('corrupt, blocked, and unavailable storage never break browsing', () => {
  for (const value of ['{broken', '{}', 'null', '42', '"text"', 'x'.repeat(12001)]) {
    assert.deepEqual(getFavorites(memoryStorage(value)), []);
  }
  assert.deepEqual(getFavorites(memoryStorage(JSON.stringify([house.id, house.id, '../bad', 12]))), [house.id]);
  const blocked = {
    getItem() { throw new Error('storage blocked'); },
    setItem() { throw new Error('storage blocked'); },
  };
  assert.deepEqual(getFavorites(blocked), []);
  assert.equal(writeFavorites(blocked, [house.id]), false);
  assert.deepEqual(getFavorites(null), []);
  assert.equal(writeFavorites(undefined, [house.id]), false);
  const manyIds = Array.from({ length: 150 }, (_, index) => `sample-${index}`);
  const storage = memoryStorage();
  writeFavorites(storage, manyIds);
  assert.equal(getFavorites(storage).length, 100);
});

test('contact URLs have a fixed local path and a bounded, encoded query', () => {
  const visit = buildContactUrl(house.id, 'visit');
  const parsed = new URL(visit, 'https://preview.example');
  assert.equal(parsed.origin, 'https://preview.example');
  assert.equal(parsed.pathname, '/properties/contact.html');
  assert.equal(parsed.searchParams.get('id'), house.id);
  assert.equal(parsed.searchParams.get('intent'), 'visit');
  assert.deepEqual([...parsed.searchParams.keys()], ['id', 'intent']);
  const injected = new URL(buildContactUrl(house.id, 'visit&next=https://evil.example'), 'https://preview.example');
  assert.equal(injected.searchParams.get('intent'), 'details');
  assert.equal(injected.searchParams.has('next'), false);
  for (const invalid of ['https://evil.example', '../../x', 'sample-house&next=bad', 'sample-house%26next=bad']) {
    assert.equal(buildContactUrl(invalid, 'visit'), '/properties/contact.html');
  }
});

test('publication requires an explicit real published record, safe id, price, and current valid date', () => {
  assert.equal(isPublishable(live(), today), true);
  assert.equal(isPublishable(live({ validThrough: today }), today), true);
  for (const overrides of [
    { sample: true }, { sample: undefined }, { status: 'preview' }, { status: 'draft' },
    { id: '../bad' }, { priceMan: 0 }, { priceMan: -2 }, { priceMan: '4980' }, { priceMan: NaN },
    { validThrough: '2026-10-26' }, { validThrough: '2026-02-30' }, { validThrough: '2026-1-01' },
    { validThrough: '2026-10-28T00:00:00Z' }, { validThrough: null },
  ]) assert.equal(isPublishable(live(overrides), today), false);
  assert.equal(isPublishable(live(), 'not-a-date'), false);
  assert.equal(isPublishable(live(), '2026-02-30'), false);
  assert.equal(isPublishable(null, today), false);
  assert.equal(isPublishable({ ...house, status: 'published', validThrough: '2099-12-31' }, today), false);
});

test('expired and draft inventory is hidden while explicitly marked previews remain browsable', () => {
  const available = live();
  const expired = live({ id: 'expired-property', validThrough: '2026-10-26' });
  const draft = live({ id: 'draft-property', status: 'draft' });
  assert.deepEqual(ids(selectProperties([house, available, expired, draft], { today })), [house.id, available.id]);
  const permanentlyExpired = live({ id: 'old-property', validThrough: '2000-01-01' });
  assert.equal(getProperty([permanentlyExpired], permanentlyExpired.id), null);
});
