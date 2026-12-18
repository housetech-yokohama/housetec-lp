import { properties, PROPERTY_TYPES, STATIONS } from './properties-data.mjs';

export const FAVORITES_KEY = 'housetec:property-favorites:v1';
const SEARCH_KEYS = ['type', 'station', 'maxPrice', 'walk', 'keyword'];
const SORTS = new Set(['recommended', 'price-asc', 'price-desc', 'walk-asc', 'area-desc', 'year-desc']);
const SORT_ALIASES = { priceAsc: 'price-asc', priceDesc: 'price-desc', walk: 'walk-asc', newest: 'year-desc' };
const numberFormat = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 });

/** Return an identifier, never a path, HTML fragment, or arbitrary URL. */
export function safePropertyId(value) {
  return typeof value === 'string' && value.length <= 80 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value)
    ? value : null;
}

export function formatPrice(priceMan) {
  return typeof priceMan === 'number' && Number.isFinite(priceMan) && priceMan > 0
    ? `${numberFormat.format(priceMan)}万円` : '価格未設定';
}

function isoDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? value : null;
}

export function tokyoDay(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const value = (type) => parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}

/** Preview data can never pass this gate. Dates use the publishing office's ISO calendar day. */
export function isPublishable(item, today = tokyoDay()) {
  const validToday = isoDay(today);
  const validThrough = isoDay(item?.validThrough);
  return Boolean(item && item.sample === false && item.status === 'published'
    && safePropertyId(item.id) && typeof item.priceMan === 'number'
    && Number.isFinite(item.priceMan) && item.priceMan > 0
    && validToday && validThrough && validThrough >= validToday);
}

function displayable(item, today) {
  return Boolean(item && safePropertyId(item.id)
    && ((item.sample === true && item.status === 'preview') || isPublishable(item, today)));
}

function readValue(input, key) {
  try {
    const value = input instanceof URLSearchParams ? input.get(key) : input?.[key];
    return typeof value === 'string' ? value : '';
  } catch { return ''; }
}

function positiveNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  return typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim()) && Number(value) > 0
    && Number.isFinite(Number(value)) ? Number(value) : null;
}

function cleanText(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').slice(0, 160) : '';
}

/** Invalid and unknown query values are ignored; query data is never used as markup. */
export function normalizeFilters(input = {}) {
  const type = readValue(input, 'type');
  const station = readValue(input, 'station');
  const maxPrice = input instanceof URLSearchParams ? input.get('maxPrice') : input?.maxPrice;
  const walk = input instanceof URLSearchParams ? input.get('walk') : input?.walk;
  const favorites = input?.favorites instanceof Set ? [...input.favorites] : input?.favorites;
  return {
    type: Object.hasOwn(PROPERTY_TYPES, type) ? type : '',
    station: Object.hasOwn(STATIONS, station) ? station : '',
    maxPrice: positiveNumber(maxPrice),
    walk: positiveNumber(walk),
    keyword: cleanText(readValue(input, 'keyword')),
    favoritesOnly: input?.favoritesOnly === true || readValue(input, 'favorites') === '1',
    favorites: Array.isArray(favorites) ? favorites.filter(safePropertyId) : [],
    today: isoDay(readValue(input, 'today')) || tokyoDay(),
  };
}

export function selectProperties(items, filters = {}) {
  const selected = normalizeFilters(filters);
  const favorites = new Set(selected.favorites);
  const terms = selected.keyword.toLocaleLowerCase('ja').split(' ').filter(Boolean);
  return (Array.isArray(items) ? items : []).filter((item) => {
    if (!displayable(item, selected.today)) return false;
    if (selected.type && item.type !== selected.type) return false;
    if (selected.station && item.station !== selected.station) return false;
    if (selected.maxPrice && !(item.priceMan <= selected.maxPrice)) return false;
    if (selected.walk && !(item.walkMinutes <= selected.walk)) return false;
    if (selected.favoritesOnly && !favorites.has(item.id)) return false;
    const searchable = [item.title, item.stationLabel, PROPERTY_TYPES[item.type], item.layout,
      item.address, item.comment, ...(Array.isArray(item.tags) ? item.tags : [])]
      .filter((value) => typeof value === 'string').join(' ').normalize('NFKC').toLocaleLowerCase('ja');
    return terms.every((term) => searchable.includes(term));
  });
}

function normalizeSort(sort) {
  const candidate = SORT_ALIASES[sort] || sort;
  return SORTS.has(candidate) ? candidate : 'recommended';
}

export function sortProperties(items, sort = 'recommended') {
  const copy = Array.isArray(items) ? [...items] : [];
  const comparators = {
    'price-asc': (a, b) => a.priceMan - b.priceMan,
    'price-desc': (a, b) => b.priceMan - a.priceMan,
    'walk-asc': (a, b) => a.walkMinutes - b.walkMinutes,
    'area-desc': (a, b) => (b.type === 'land' ? b.landArea : b.buildingArea) - (a.type === 'land' ? a.landArea : a.buildingArea),
    'year-desc': (a, b) => (b.builtYear || 0) - (a.builtYear || 0),
  };
  const compare = comparators[normalizeSort(sort)];
  return compare ? copy.sort(compare) : copy;
}

function cleanIds(ids) {
  return [...new Set((Array.isArray(ids) ? ids : []).filter(safePropertyId))].slice(0, 100);
}

export function getFavorites(storage) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return [];
    const raw = storage.getItem(FAVORITES_KEY);
    if (!raw || raw.length > 12000) return [];
    const parsed = JSON.parse(raw);
    return cleanIds(parsed);
  } catch { return []; }
}

/** Store identifiers only. Inquiry form values are never persisted. */
export function writeFavorites(storage, ids) {
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    storage.setItem(FAVORITES_KEY, JSON.stringify(cleanIds(ids)));
    return true;
  } catch { return false; }
}

export function getProperty(items, id) {
  const safeId = safePropertyId(id);
  if (!safeId || !Array.isArray(items)) return null;
  return items.find((item) => item.id === safeId && displayable(item)) || null;
}

export function buildContactUrl(id, intent = 'details') {
  const safeId = safePropertyId(id);
  if (!safeId) return '/properties/contact.html';
  const query = new URLSearchParams({ id: safeId, intent: intent === 'visit' ? 'visit' : 'details' });
  return `/properties/contact.html?${query.toString()}`;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function link(text, href, className) {
  const node = element('a', className, text);
  node.href = href;
  return node;
}

function image(src, alt, className) {
  const node = element('img', className);
  node.src = src;
  node.alt = alt;
  node.decoding = 'async';
  return node;
}

function storageAvailable() {
  try { return window.localStorage; } catch { return null; }
}

function queryParams() {
  try { return new URLSearchParams(window.location.search); } catch { return new URLSearchParams(); }
}

function area(value) { return typeof value === 'number' ? `${numberFormat.format(value)}㎡` : '—'; }

function appendSpec(list, label, value) {
  const row = element('div', 'spec-item');
  row.append(element('dt', '', label), element('dd', '', value));
  list.append(row);
}

function filtersToParams(filters, sort = 'recommended', favoritesOnly = false) {
  const params = new URLSearchParams();
  for (const key of SEARCH_KEYS) if (filters[key]) params.set(key, String(filters[key]));
  if (normalizeSort(sort) !== 'recommended') params.set('sort', normalizeSort(sort));
  if (favoritesOnly) params.set('favorites', '1');
  return params;
}

function detailUrl(id, filters) {
  const query = new URLSearchParams(filters);
  query.set('id', id);
  return `/properties/detail.html?${query.toString()}`;
}

function makeCard(item, favoriteIds, toggleFavorite, filters) {
  const card = element('article', 'property-card');
  const visual = element('div', 'card-visual');
  const photoLink = link('', detailUrl(item.id, filters), 'card-photo');
  photoLink.setAttribute('aria-label', `${item.title}の詳細を見る`);
  const photo = image(item.image, item.imageAlt);
  photo.loading = 'lazy';
  photo.width = 800;
  photo.height = 540;
  photoLink.append(photo);
  const badge = element('span', 'sample-badge card-badge', '掲載イメージ');
  const save = element('button', 'card-save', favoriteIds.has(item.id) ? '♥' : '♡');
  save.type = 'button';
  save.dataset.propertyId = item.id;
  save.setAttribute('aria-pressed', String(favoriteIds.has(item.id)));
  save.setAttribute('aria-label', `${item.title}をお気に入り${favoriteIds.has(item.id) ? 'から削除' : 'に追加'}`);
  save.addEventListener('click', () => toggleFavorite(item.id));
  visual.append(photoLink, badge, save);
  const body = element('div', 'card-body');
  body.append(element('p', 'card-type', PROPERTY_TYPES[item.type]));
  const heading = element('h3');
  heading.append(link(item.title, detailUrl(item.id, filters), 'card-title'));
  body.append(heading, element('p', 'card-price', formatPrice(item.priceMan)),
    element('p', 'card-station', `${item.stationLabel}駅 徒歩${item.walkMinutes}分（表示例）`));
  const specs = element('dl', 'card-specs');
  if (item.type !== 'land') appendSpec(specs, '間取り', item.layout);
  appendSpec(specs, item.type === 'land' ? '土地面積' : '建物・専有面積', area(item.type === 'land' ? item.landArea : item.buildingArea));
  if (item.type === 'house') appendSpec(specs, '土地面積', area(item.landArea));
  if (item.builtYear) appendSpec(specs, '築年月', `${item.builtYear}年（例）`);
  const tags = element('div', 'card-tags');
  for (const tag of item.tags) tags.append(element('span', 'property-tag', tag));
  body.append(specs, tags, element('p', 'card-comment', item.comment),
    link('掲載イメージの詳細を見る →', detailUrl(item.id, filters), 'card-detail'));
  card.append(visual, body);
  return card;
}

function initListing() {
  const form = document.getElementById('property-search');
  const grid = document.getElementById('property-grid');
  if (!form || !grid) return;
  const sortControl = document.getElementById('sort');
  const favoritesButton = document.getElementById('favorites-only');
  const storage = storageAvailable();
  let favoriteIds = new Set(getFavorites(storage).filter((id) => properties.some((item) => item.id === id)));
  const initial = queryParams();
  const initialFilters = normalizeFilters(initial);
  for (const key of SEARCH_KEYS) {
    const control = form.elements.namedItem(key);
    if (control) control.value = initialFilters[key] ?? '';
  }
  if (sortControl) sortControl.value = normalizeSort(initial.get('sort'));
  let favoritesOnly = initial.get('favorites') === '1';
  let currentFilters = initialFilters;

  const update = () => {
    const raw = Object.fromEntries(SEARCH_KEYS.map((key) => [key, form.elements.namedItem(key)?.value || '']));
    currentFilters = normalizeFilters({ ...raw, favoritesOnly, favorites: favoriteIds });
    const sort = normalizeSort(sortControl?.value);
    const params = filtersToParams(currentFilters, sort, favoritesOnly);
    const selected = sortProperties(selectProperties(properties, currentFilters), sort);
    grid.replaceChildren(...selected.map((item) => makeCard(item, favoriteIds, toggleFavorite, params)));
    const count = document.getElementById('results-count');
    if (count) count.textContent = String(selected.length);
    const favoriteCount = document.getElementById('favorite-count');
    if (favoriteCount) favoriteCount.textContent = String(favoriteIds.size);
    favoritesButton?.setAttribute('aria-pressed', String(favoritesOnly));
    const noResults = document.getElementById('no-results');
    if (noResults) noResults.hidden = selected.length !== 0;
    renderChips(currentFilters);
    try {
      const currentUrl = new URL(window.location.href);
      currentUrl.search = params.toString();
      window.history.replaceState(null, '', currentUrl);
    } catch { /* A restricted preview still supports every local interaction. */ }
  };

  const toggleFavorite = (id) => {
    const restoreFocus = document.activeElement?.dataset?.propertyId === id;
    if (favoriteIds.has(id)) favoriteIds.delete(id); else favoriteIds.add(id);
    writeFavorites(storage, [...favoriteIds]);
    update();
    if (restoreFocus) {
      const buttons = [...grid.querySelectorAll('.card-save')];
      const target = buttons.find((button) => button.dataset.propertyId === id) || buttons[0] || favoritesButton;
      target?.focus({ preventScroll: true });
    }
  };

  const reset = () => {
    for (const key of SEARCH_KEYS) {
      const control = form.elements.namedItem(key);
      if (control) control.value = '';
    }
    favoritesOnly = false;
    update();
  };

  const renderChips = (filters) => {
    const container = document.getElementById('active-filters');
    if (!container) return;
    const labels = {
      type: PROPERTY_TYPES[filters.type], station: filters.station ? `${STATIONS[filters.station]}駅` : '',
      maxPrice: filters.maxPrice ? `${formatPrice(filters.maxPrice)}まで` : '',
      walk: filters.walk ? `駅徒歩${filters.walk}分以内` : '', keyword: filters.keyword,
      favoritesOnly: favoritesOnly ? 'お気に入りのみ' : '',
    };
    const chips = Object.entries(labels).filter(([, value]) => value).map(([key, value]) => {
      const chip = element('button', 'filter-chip', `${value} ×`);
      chip.type = 'button';
      chip.setAttribute('aria-label', `「${value}」の条件を解除`);
      chip.addEventListener('click', () => {
        if (key === 'favoritesOnly') favoritesOnly = false;
        else { const control = form.elements.namedItem(key); if (control) control.value = ''; }
        update();
      });
      return chip;
    });
    container.replaceChildren(...chips);
    container.hidden = chips.length === 0;
  };

  form.addEventListener('submit', (event) => { event.preventDefault(); update(); });
  form.addEventListener('change', update);
  form.elements.namedItem('keyword')?.addEventListener('input', update);
  sortControl?.addEventListener('change', update);
  document.getElementById('clear-filters')?.addEventListener('click', reset);
  document.getElementById('empty-reset')?.addEventListener('click', reset);
  favoritesButton?.addEventListener('click', () => { favoritesOnly = !favoritesOnly; update(); });
  window.addEventListener('storage', (event) => {
    if (event.key === FAVORITES_KEY || event.key === null) {
      favoriteIds = new Set(getFavorites(storage).filter((id) => properties.some((item) => item.id === id)));
      update();
    }
  });
  update();
}

function makeSection(id, title) {
  const section = element('section', 'detail-section');
  section.id = id;
  section.append(element('h2', '', title));
  return section;
}

function showMissing(contentId) {
  const content = document.getElementById(contentId);
  if (content) content.hidden = true;
  const missing = document.getElementById('missing-property');
  if (missing) missing.hidden = false;
}

function initDetail() {
  const container = document.getElementById('detail-content');
  if (!container) return;
  const params = queryParams();
  const item = getProperty(properties, params.get('id'));
  if (!item) { showMissing('detail-content'); return; }
  const backParams = filtersToParams(normalizeFilters(params), params.get('sort'), params.get('favorites') === '1');
  container.replaceChildren();
  container.append(link('← 条件を引き継いで一覧へ戻る', `/properties/${backParams.size ? `?${backParams}` : ''}`, 'back-link'));
  const heading = element('header', 'detail-heading');
  heading.append(element('p', 'detail-kicker', `${PROPERTY_TYPES[item.type]} · 掲載イメージ`),
    element('h1', 'detail-title', item.title),
    element('p', 'detail-subtitle', 'このページは画面確認用の架空データです。実際に販売している物件ではありません。'));
  const meta = element('p', 'detail-meta');
  meta.append(element('span', '', `${item.stationLabel}駅 徒歩${item.walkMinutes}分（表示例）`),
    element('span', '', item.address));
  heading.append(element('p', 'detail-price', formatPrice(item.priceMan)), meta);
  container.append(heading);
  const nav = element('nav', 'section-nav');
  nav.setAttribute('aria-label', '物件情報内のメニュー');
  for (const [id, label] of [['photos', '写真・間取り'], ['point', '担当者メモ'], ['overview', '物件概要'], ['consult', 'ご相談']]) {
    nav.append(link(label, `#${id}`));
  }
  container.append(nav);

  const layout = element('div', 'detail-layout');
  const main = element('div', 'detail-main');
  const photos = makeSection('photos', '写真・間取りの掲載イメージ');
  const figure = element('figure', 'detail-gallery');
  const mainImage = image(item.image, item.imageAlt, 'gallery-main');
  mainImage.width = 1000; mainImage.height = 650;
  const caption = element('figcaption', 'gallery-caption', '画面確認用イラスト。実際の販売物件ではありません。');
  figure.append(mainImage, caption);
  const thumbs = element('div', 'gallery-thumbs');
  thumbs.setAttribute('aria-label', '表示するイラストを選ぶ');
  const choices = [
    [item.image, item.imageAlt, '外観イメージ'],
    [item.floorplan, item.type === 'land' ? '区画図の掲載位置を示す画面確認用イラスト' : '間取り図の掲載位置を示す画面確認用イラスト', item.type === 'land' ? '区画イメージ' : '間取りイメージ'],
  ];
  choices.forEach(([src, alt, label], index) => {
    const thumb = element('button', 'gallery-thumb');
    thumb.type = 'button';
    thumb.setAttribute('aria-label', `${label}を表示`);
    thumb.setAttribute('aria-pressed', String(index === 0));
    thumb.append(image(src, '', ''), element('span', '', label));
    thumb.addEventListener('click', () => {
      mainImage.src = src; mainImage.alt = alt;
      for (const button of thumbs.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button === thumb));
    });
    thumbs.append(thumb);
  });
  photos.append(figure, thumbs);
  main.append(photos);

  const points = makeSection('point', '担当者の現地メモ（記入例）');
  points.append(element('p', 'section-lead', '実際の取材内容は掲載していません。本掲載では、現地で確かめたことを具体的にお伝えします。'));
  const pointGrid = element('div', 'point-grid');
  for (const [title, text] of [
    ['駅までの道のり', '坂道や夜の明るさはどうでしょうか。普段の時間帯に歩いて確認しましょう。'],
    ['暮らしの動線', '買い物先や通学先まで、いつもの移動手段で無理なく通えるでしょうか。'],
    ['住まいの使い方', '家具の置き方や日差しの入り方は、ご希望の暮らしに合うでしょうか。'],
  ]) {
    const point = element('article', 'point-card');
    point.append(element('h3', '', title), element('p', '', text));
    pointGrid.append(point);
  }
  points.append(pointGrid);
  main.append(points);

  const overview = makeSection('overview', '物件概要の表示例');
  overview.append(element('p', 'section-lead', '以下の数値はすべて架空の表示サンプルです。未確定の情報を事実として掲載しません。'));
  const definition = element('dl', 'property-overview');
  const rows = [
    ['物件番号', item.id], ['種別', PROPERTY_TYPES[item.type]], ['所在地', item.address],
    ['価格', `${formatPrice(item.priceMan)}（表示例）`],
    ['交通', `${item.stationLabel}駅 徒歩${item.walkMinutes}分（表示例）`],
    ['間取り', item.layout === '—' ? '—' : `${item.layout}（表示例）`],
    ['建物・専有面積', item.buildingArea === null ? '—' : `${area(item.buildingArea)}（表示例）`],
    ['土地面積', item.landArea === null ? '—' : `${area(item.landArea)}（表示例）`],
    ['築年月', item.builtYear ? `${item.builtYear}年（表示例・月は未設定）` : '—'],
    ['構造・階数', '本掲載時に確認して記載'], ['権利・法令上の制限', '本掲載時に確認して記載'],
    ['管理費・修繕積立金', item.type === 'apartment' ? '本掲載時に確認して記載' : '—'],
    ['現況・引渡時期', '本掲載時に確認して記載'], ['取引態様', '本掲載時に確認して記載'],
    ['情報更新日・次回更新予定日', '画面確認用のため未設定'],
  ];
  for (const [label, value] of rows) {
    const row = element('div', 'overview-row');
    row.append(element('dt', '', label), element('dd', '', value));
    definition.append(row);
  }
  overview.append(definition);
  main.append(overview);

  const consult = makeSection('consult', '気になることを、ひとつずつ。');
  consult.append(element('p', '', '住まい選びのご希望や、不安に感じることをお聞かせください。このサンプルの相談画面では、入力内容は送信されません。'));
  const actions = element('div', 'contact-actions');
  actions.append(link('見学相談の画面を確認', buildContactUrl(item.id, 'visit'), 'btn btn-primary'),
    link('詳しい情報の相談画面を確認', buildContactUrl(item.id, 'details'), 'btn btn-secondary'));
  consult.append(actions);
  main.append(consult);

  const sidebar = element('aside', 'detail-sidebar');
  const agent = element('div', 'agent-card');
  const portrait = image('https://housetec-lp.vercel.app/assets/tamura-support.svg', '営業部 田村課長のイラスト', 'agent-photo');
  portrait.width = 240; portrait.height = 240;
  agent.append(portrait, element('p', 'detail-kicker', '地域の住まい相談'), element('h2', '', '営業部 田村課長'),
    element('p', '', '条件の整理から、無理のない住まい選びまで。一緒に考えます。'),
    element('p', 'agency-note', 'このページの物件情報と現地メモは、掲載方法を確認するためのサンプルです。'),
    link('相談画面を確認する', buildContactUrl(item.id), 'btn btn-primary'));
  sidebar.append(agent);
  layout.append(main, sidebar);
  container.append(layout);
  const sticky = element('div', 'mobile-property-cta');
  sticky.append(link('電話で会社に相談', 'tel:0454303383', 'btn btn-secondary'),
    link('相談画面を確認', buildContactUrl(item.id), 'btn btn-primary'));
  container.append(sticky);
  document.title = `${item.title} | ハウステック`;
}

function initContact() {
  const form = document.getElementById('property-inquiry');
  const summary = document.getElementById('contact-property-summary');
  if (!form) return;
  const params = queryParams();
  const item = getProperty(properties, params.get('id'));
  const status = document.getElementById('form-status');
  const submit = document.getElementById('inquiry-submit');
  const setStatus = (text) => { if (status) status.textContent = text; };
  // Install before validation and all other setup: this preview must never submit.
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!item) { setStatus('掲載イメージを選び直してください。内容は送信されていません。'); return; }
    const consent = form.elements.namedItem('consent');
    if (consent && !consent.checked) {
      consent.setCustomValidity('確認事項への同意をお願いします。');
    } else consent?.setCustomValidity('');
    if (!form.reportValidity()) return;
    // Even the honeypot path does not make a request or persist personal data.
    setStatus('画面確認が完了しました。このサンプルでは内容は送信されません。');
    if (submit) submit.textContent = 'もう一度、画面を確認する';
  });
  const consent = form.elements.namedItem('consent');
  consent?.addEventListener('change', () => consent.setCustomValidity(''));
  if (!item) {
    if (summary) summary.replaceChildren(element('p', '', '掲載イメージが見つかりません。一覧から選び直してください。'),
      link('物件一覧へ戻る', '/properties/', 'text-link'));
    for (const control of form.elements) control.disabled = true;
    setStatus('対象の掲載イメージが選択されていないため、入力できません。');
    return;
  }
  if (summary) {
    const text = element('div', 'contact-summary-body');
    text.append(element('p', 'detail-kicker', '選択中の掲載イメージ'), element('h2', '', item.title),
      element('p', '', `${formatPrice(item.priceMan)} · ${item.stationLabel}駅 徒歩${item.walkMinutes}分（表示例）`),
      link('掲載イメージの詳細へ戻る', detailUrl(item.id), 'text-link'));
    summary.replaceChildren(image(item.image, item.imageAlt, 'contact-summary-image'), text);
  }
  const intent = form.elements.namedItem('intent');
  if (intent) {
    const value = params.get('intent') === 'visit' ? 'visit' : 'details';
    if (intent instanceof RadioNodeList) intent.value = value;
    else intent.value = value;
  }
  for (const [name, value] of [['propertyId', item.id], ['propertyTitle', item.title]]) {
    const control = form.elements.namedItem(name);
    if (control) { control.value = value; control.readOnly = true; }
  }
  // The static form stays inert if scripts fail or are disabled. Unlock only
  // after the unconditional submit prevention and all context are installed.
  const previewFields = document.getElementById('preview-fields');
  if (previewFields) previewFields.disabled = false;
  if (submit) submit.disabled = false;
}

export function initCatalog() {
  const page = document.body?.dataset.page;
  if (page === 'listing') initListing();
  if (page === 'detail') initDetail();
  if (page === 'contact') initContact();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initCatalog, { once: true });
  else initCatalog();
}
