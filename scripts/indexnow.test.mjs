import test from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, ENDPOINT, publicURL, sitemapURLs, pageInfo, fingerprint, changedPages, waitForPublication, notify } from './indexnow.mjs';

const key = '0123456789abcdef0123456789abcdef';
function html(text = '相続した家の売却', extra = '') {
  return '<html><head><title>売却ガイド</title><link rel="canonical" href="' + ORIGIN + '/kanagawa-baikyaku.html">' + extra + '</head><body><h1>' + text + '</h1><a href="/Contact.dc.html">相談</a></body></html>';
}
const allowed = new Set([ORIGIN + '/kanagawa-baikyaku.html']);

test('only this production host and clean canonical page URLs are eligible', () => {
  assert.equal(publicURL(ORIGIN + '/kanagawa-baikyaku.html'), ORIGIN + '/kanagawa-baikyaku.html');
  for (const url of ['https://evil.example/guide.html', ORIGIN + '/guide.html?email=private', ORIGIN + '/guide.html#part', ORIGIN + '/key.txt', 'http://housetec-lp.vercel.app/guide.html']) assert.equal(publicURL(url), null);
  assert.deepEqual([...sitemapURLs('<urlset><loc>' + ORIGIN + '/kanagawa-baikyaku.html</loc><loc>https://evil.example/a.html</loc></urlset>')], [...allowed]);
});

test('verification files, unlisted pages, aliases and noindex pages are not submitted', () => {
  assert.equal(pageInfo('key.txt', html(), allowed), null);
  assert.equal(pageInfo('copy.html', html(), allowed), null);
  assert.equal(pageInfo('kanagawa-baikyaku.html', html(), new Set()), null);
  assert.equal(pageInfo('kanagawa-baikyaku.html', html('家', '<meta name="robots" content="noindex,follow">'), allowed), null);
});

test('cosmetic or script changes are ignored but substantive text and link changes are selected', () => {
  const original = html();
  assert.equal(fingerprint(original), fingerprint(original.replace('</head>', '<style>body{color:blue}</style></head>').replace('</body>', '<script>test()</script></body>')));
  assert.notEqual(fingerprint(original), fingerprint(html('売却と引き渡しの予定')));
  assert.notEqual(fingerprint(original), fingerprint(original.replace('/Contact.dc.html', '/Assessment.dc.html')));
  assert.equal(changedPages(['kanagawa-baikyaku.html'], () => original, () => original, allowed).length, 0);
  assert.equal(changedPages(['kanagawa-baikyaku.html'], () => original, () => html('新しい説明'), allowed).length, 1);
  assert.equal(changedPages(['kanagawa-baikyaku.html'], () => null, () => html(), allowed).length, 1);
  assert.equal(changedPages(['kanagawa-baikyaku.html'], () => original, () => null, allowed).length, 0);
});

test('notification waits until both ownership file and new public content are ready', async () => {
  let keyReads = 0;
  let pauses = 0;
  const page = { url: [...allowed][0], fingerprint: fingerprint(html('新しい説明')) };
  await waitForPublication([page], key, async (url) => {
    if (url.endsWith('.txt')) return { status: 200, text: async () => (++keyReads === 1 ? 'not-ready' : key) };
    return { status: 200, text: async () => (keyReads === 1 ? html('旧説明') : html('新しい説明')) };
  }, async () => { pauses++; });
  assert.equal(pauses, 1);
});

test('a never-published revision fails without pretending the update is ready', async () => {
  await assert.rejects(waitForPublication([{ url: [...allowed][0], fingerprint: fingerprint(html('未公開')) }], key,
    async (url) => ({ status: 200, text: async () => url.endsWith('.txt') ? key : html('旧説明') }), async () => {}),
    /no IndexNow request was sent/);
});

test('one POST contains only selected canonical URLs; 202 is distinguished from indexing', async () => {
  let calls = 0;
  const pages = [{ url: [...allowed][0], fingerprint: fingerprint(html()) }];
  assert.equal(await notify(pages, key, async (url, options) => {
    calls++;
    assert.equal(url, ENDPOINT);
    assert.equal(options.method, 'POST');
    const payload = JSON.parse(options.body);
    assert.deepEqual(payload.urlList, [...allowed]);
    assert.equal(payload.keyLocation, ORIGIN + '/' + key + '.txt');
    return { status: 202 };
  }), 202);
  assert.equal(calls, 1);
});

test('throttling or rejected requests fail and are not automatically retried', async () => {
  let calls = 0;
  await assert.rejects(notify([{ url: [...allowed][0] }], key, async () => { calls++; return { status: 429 }; }), /HTTP 429/);
  assert.equal(calls, 1);
});

test('robots-only and canonical-only corrections are meaningful publishing changes', () => {
  const indexed = html('同じ本文', '<meta name="robots" content="index,follow">');
  const blocked = html('同じ本文', '<meta name="robots" content="noindex,follow">');
  const wrongCanonical = indexed.replace('/kanagawa-baikyaku.html', '/wrong.html');
  assert.notEqual(fingerprint(indexed), fingerprint(blocked));
  assert.notEqual(fingerprint(indexed), fingerprint(wrongCanonical));
  assert.equal(changedPages(['kanagawa-baikyaku.html'], () => blocked, () => indexed, allowed).length, 1);
  assert.equal(changedPages(['kanagawa-baikyaku.html'], () => wrongCanonical, () => indexed, allowed).length, 1);
});

test('an old noindex page is not mistaken for the indexable published revision', async () => {
  const current = html('同じ本文', '<meta name="robots" content="index,follow">');
  const old = html('同じ本文', '<meta name="robots" content="noindex,follow">');
  await assert.rejects(waitForPublication([{ url: [...allowed][0], fingerprint: fingerprint(current) }], key,
    async (url) => ({ status: 200, text: async () => url.endsWith('.txt') ? key : old }), async () => {}),
    /no IndexNow request was sent/);
});

test('structured and homepage component data changes are detected, date-only refreshes are ignored', () => {
  const structured = (author, date) => html().replace('</head>', '<script type="application/ld+json">' + JSON.stringify({ author, dateModified: date }) + '</script></head>');
  assert.notEqual(fingerprint(structured('営業部', '2026-11-29')), fingerprint(structured('担当者', '2026-11-29')));
  assert.equal(fingerprint(structured('営業部', '2026-11-29')), fingerprint(structured('営業部', '2026-11-30')));
  assert.notEqual(fingerprint(html().replace('</body>', '<script type="text/x-dc">const copy = "旧案内";</script></body>')), fingerprint(html().replace('</body>', '<script type="text/x-dc">const copy = "新案内";</script></body>')));
});
