// Run: node --test tests/guide-share.test.cjs
// Browser APIs are mocked. These tests send no messages and make no network requests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'guide-share.js'), 'utf8');
const origin = 'https://housetec-lp.vercel.app';
const pages = [
  ['/kanagawa-baikyaku.html', '神奈川区の不動産売却ガイド｜ハウステック'],
  ['/souzoku-baikyaku.html', '神奈川区の相続した家の売却ガイド｜ハウステック'],
  ['/oguchi-souzoku-jirei.html', '大口の相続戸建て売却事例｜ハウステック'],
  ['/rokkakubashi-souzoku-jirei.html', '六角橋の相続戸建て売却事例｜ハウステック'],
  ['/nakatehara-baikyaku-jirei.html', '仲手原の不動産売却事例｜ハウステック']
];

function setup({pathname = pages[0][0], navigator: suppliedNavigator = {}, rootMissing = false, missing = []} = {}) {
  const copied = [], shared = [], canShareCalls = [];
  const elements = {};
  for (const selector of ['url', 'copy', 'native-share', 'line-share', 'line-help', 'status']) {
    elements[selector] = {
      hidden: true, disabled: false, value: 'https://example.invalid/private?email=secret@example.com',
      textContent: '', href: '', focused: 0, selected: 0, handlers: {},
      focus() { this.focused += 1; },
      select() { this.selected += 1; },
      addEventListener(name, handler) { this.handlers[name] = handler; }
    };
  }
  const aliases = {
    '[data-guide-share-url]': 'url', '[data-guide-copy]': 'copy',
    '[data-guide-native-share]': 'native-share', '[data-guide-line-share]': 'line-share',
    '[data-guide-line-help]': 'line-help', '[data-guide-share-status]': 'status'
  };
  const root = {querySelector: selector => missing.includes(aliases[selector]) ? null : elements[aliases[selector]]};
  const navigator = {
    userAgent: 'Mozilla/5.0 (iPhone)', platform: 'iPhone', maxTouchPoints: 1,
    clipboard: {writeText: async value => copied.push(value)},
    share: async data => shared.push({...data}),
    canShare: data => { canShareCalls.push({...data}); return true; },
    ...suppliedNavigator
  };
  const window = {location: {
    pathname, search: '?email=secret@example.com&utm_source=private', hash: '#private-person',
    href: 'https://untrusted.invalid' + pathname + '?email=secret@example.com#private-person'
  }};
  const document = {querySelector: selector => selector === '[data-guide-share]' && !rootMissing ? root : null};
  vm.runInNewContext(code, {window, document, navigator});
  const click = async name => {
    assert.equal(typeof elements[name].handlers.click, 'function', name + ' click handler must exist');
    await elements[name].handlers.click();
  };
  return {elements, copied, shared, canShareCalls, click};
}

for (const [pathname, title] of pages) {
  test(pathname + ': copy, native share and LINE use only the approved public URL and title', async () => {
    const s = setup({pathname}), expectedUrl = origin + pathname;
    assert.equal(s.elements.url.value, expectedUrl);
    assert.equal(s.elements.copy.hidden, false);
    assert.equal(s.elements['native-share'].hidden, false);
    await s.click('copy');
    assert.match(s.elements.status.textContent, /コピーしました/);
    await s.click('native-share');
    assert.deepEqual(s.copied, [expectedUrl]);
    assert.deepEqual(s.shared, [{title, url: expectedUrl}]);
    assert.deepEqual(s.canShareCalls, [{title, url: expectedUrl}]);
    const line = new URL(s.elements['line-share'].href);
    assert.equal(line.origin + line.pathname, 'https://line.me/R/share');
    assert.equal(line.searchParams.get('text'), title + '\n' + expectedUrl);
    assert.equal(line.searchParams.size, 1);
    assert.equal(s.elements['line-share'].hidden, false);
    assert.equal(s.elements['line-help'].hidden, false);
    assert.ok(!JSON.stringify([s.copied, s.shared, line.href]).includes('secret'));
    assert.equal(s.elements.status.textContent, '');
    assert.equal(s.elements.copy.disabled, false);
    assert.equal(s.elements['native-share'].disabled, false);
  });
}

test('unknown or lookalike paths cannot expose sharing for arbitrary URLs', () => {
  for (const pathname of ['/', '/unknown.html', '/Contact.dc.html', '/kanagawa-baikyaku.html/private', '/KANAGAWA-baikyaku.html']) {
    const s = setup({pathname});
    assert.equal(s.elements.copy.hidden, true, pathname);
    assert.equal(s.elements['native-share'].hidden, true, pathname);
    assert.equal(s.elements['line-share'].hidden, true, pathname);
    assert.equal(s.elements.copy.handlers.click, undefined, pathname);
    assert.equal(s.elements['native-share'].handlers.click, undefined, pathname);
    assert.equal(s.copied.length, 0);
    assert.equal(s.shared.length, 0);
  }
});

test('missing share section or required controls leaves the page inactive without throwing', () => {
  assert.doesNotThrow(() => setup({rootMissing: true}));
  for (const selector of ['url', 'copy', 'native-share', 'status']) {
    const s = setup({missing: [selector]});
    assert.equal(s.elements.copy.handlers.click, undefined);
    assert.equal(s.elements['native-share'].handlers.click, undefined);
  }
});

for (const [label, clipboard] of [
  ['unavailable', undefined],
  ['writeText unavailable', {}],
  ['permission rejected', {writeText: async () => {throw new Error('NotAllowedError');}}]
]) {
  test('clipboard ' + label + ' selects the fixed URL for manual copying and restores the button', async () => {
    const s = setup({navigator: {clipboard}});
    await s.click('copy');
    assert.equal(s.elements.url.value, origin + pages[0][0]);
    assert.equal(s.elements.url.focused, 1);
    assert.equal(s.elements.url.selected, 1);
    assert.match(s.elements.status.textContent, /URLを選択しました/);
    assert.equal(s.elements.copy.disabled, false);
  });
}

test('copy and share controls are disabled only while their operations are pending', async () => {
  let finishCopy, finishShare;
  const s = setup({navigator: {
    clipboard: {writeText: () => new Promise(resolve => {finishCopy = resolve;})},
    share: () => new Promise(resolve => {finishShare = resolve;})
  }});
  const copying = s.click('copy');
  assert.equal(s.elements.copy.disabled, true);
  finishCopy(); await copying;
  assert.equal(s.elements.copy.disabled, false);
  const sharing = s.click('native-share');
  assert.equal(s.elements['native-share'].disabled, true);
  finishShare(); await sharing;
  assert.equal(s.elements['native-share'].disabled, false);
});

test('native share cancellation clears old status without presenting an error', async () => {
  const s = setup({navigator: {share: async () => {throw {name: 'AbortError'};}}});
  s.elements.status.textContent = 'old status';
  await s.click('native-share');
  assert.equal(s.elements.status.textContent, '');
  assert.equal(s.elements['native-share'].disabled, false);
});

test('native share failure offers copying and restores the control', async () => {
  const s = setup({navigator: {share: async () => {throw new Error('Failed');}}});
  await s.click('native-share');
  assert.match(s.elements.status.textContent, /共有画面を開けませんでした。URLをコピー/);
  assert.equal(s.elements['native-share'].disabled, false);
});

for (const [label, navigator] of [
  ['missing share API', {share: undefined}],
  ['canShare rejects the fixed data', {canShare: () => false}],
  ['canShare throws', {canShare: () => {throw new Error('Unsupported');}}]
]) {
  test(label + ': native sharing stays hidden while copying remains available', () => {
    const s = setup({navigator});
    assert.equal(s.elements['native-share'].hidden, true);
    assert.equal(s.elements['native-share'].handlers.click, undefined);
    assert.equal(s.elements.copy.hidden, false);
  });
}

test('native sharing remains available when share exists but canShare does not', async () => {
  const s = setup({navigator: {canShare: undefined}});
  assert.equal(s.elements['native-share'].hidden, false);
  await s.click('native-share');
  assert.equal(s.shared.length, 1);
});

for (const [label, navigator, visible] of [
  ['iPhone', {userAgent: 'Mozilla/5.0 (iPhone)', platform: 'iPhone', maxTouchPoints: 1}, true],
  ['Android', {userAgent: 'Mozilla/5.0 (Linux; Android 16)', platform: 'Linux', maxTouchPoints: 1}, true],
  ['iPad desktop user-agent', {userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5}, true],
  ['desktop Mac', {userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0}, false],
  ['desktop Windows', {userAgent: 'Mozilla/5.0 (Windows NT 10.0)', platform: 'Win32', maxTouchPoints: 0}, false]
]) {
  test('LINE link is mobile-only: ' + label, () => {
    const s = setup({navigator});
    assert.equal(s.elements['line-share'].hidden, !visible);
    assert.equal(s.elements['line-help'].hidden, !visible);
    if (!visible) assert.equal(s.elements['line-share'].href, '');
  });
}

test('optional LINE controls can be absent without breaking copy or native sharing', async () => {
  const s = setup({missing: ['line-share', 'line-help']});
  await s.click('copy'); await s.click('native-share');
  assert.equal(s.copied.length, 1);
  assert.equal(s.shared.length, 1);
});
