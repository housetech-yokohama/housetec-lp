// Run with node --test tests/buy-pages.test.cjs. No browser or network required.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, statSync} = require('node:fs');
const {join} = require('node:path');
const {inflateSync} = require('node:zlib');

const disk = name => join(__dirname, '..', name);
const read = name => readFileSync(disk(name), 'utf8');
const home = read('index.html');
const contact = read('Contact.dc.html');
const mapXML = read('sitemap.xml');
const mapHTML = read('sitemap.html');
const pages = [
  ['tamura.html', 'ProfilePage', 'tamura-share.png', ['tamura_buy']],
  ['buy.html', 'WebPage', 'buy-share.png', ['buyer_hero', 'buyer_bottom']],
  ['bukkonishi-garage.html', 'BlogPosting', 'garage-share.png', ['garage_guide']]
];

// These static templates use quoted attributes. Ignore their order and line breaks.
function tags(html, name) {
  return [...html.matchAll(new RegExp('<' + name + '\\b[^>]*>', 'gi'))].map(([tag]) =>
    Object.fromEntries([...tag.matchAll(/\s([:\w-]+)\s*=\s*(["'])(.*?)\2/gs)]
      .map(([, key, , val]) => [key.toLowerCase(), val.replaceAll('&amp;', '&')])));
}
function graph(html) {
  const block = html.match(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
  assert.ok(block, 'missing JSON-LD');
  const data = JSON.parse(block[1]);
  assert.equal(data['@context'], 'https://schema.org');
  const nodes = data['@graph'];
  assert.equal(new Set(nodes.map(n => n['@id'])).size, nodes.length, 'duplicate JSON-LD IDs');
  return type => {
    const found = nodes.filter(n => n['@type'] === type);
    assert.equal(found.length, 1, 'expected one ' + type);
    return found[0];
  };
}
function hasLink(html, href) {
  assert.ok(tags(html, 'a').some(a => a.href === href), 'missing link to ' + href);
}
const company = graph(home)('RealEstateAgent');
const profile = graph(read('tamura.html'))('Person');

for (const [file, type, image, positions] of pages) {
  const html = read(file);
  const meta = Object.fromEntries(tags(html, 'meta').map(t => [t.property || t.name, t.content]));
  const pageURL = new URL(file, company.url).href;

  test(file + ': a single public canonical, HTML and XML sitemaps, IndexNow eligibility', async () => {
    const {sitemapURLs, pageInfo} = await import('../scripts/indexnow.mjs');
    assert.equal(pageInfo(file, html, sitemapURLs(mapXML))?.url, pageURL);
    const canonicals = tags(html, 'link').filter(a => a.rel === 'canonical');
    assert.deepEqual(canonicals.map(a => a.href), [pageURL]);
    assert.equal(meta['og:url'], pageURL);
    assert.match(meta.robots, /\bindex\b/);
    assert.doesNotMatch(meta.robots, /\b(?:noindex|nofollow|nosnippet)\b/i);
    const entries = [...mapXML.matchAll(/<url>([\s\S]*?)<\/url>/g)]
      .filter(([, body]) => body.includes('<loc>' + pageURL + '</loc>'));
    assert.equal(entries.length, 1);
    const modified = entries[0][1].match(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/)?.[1];
    assert.ok(modified, 'lastmod missing');
    const {dateModified} = graph(html)(type);
    if (dateModified) assert.equal(modified, dateModified.slice(0, 10));
    hasLink(mapHTML, '/' + file);
  });

  test(file + ': page, author, company, and breadcrumb identify the same people and URLs', () => {
    const node = graph(html);
    const main = node(type), person = node('Person'), business = node('RealEstateAgent');
    assert.equal(main.url, pageURL);
    assert.equal(main.name, html.match(/<title>([^<]+)<\/title>/)[1]);
    assert.equal(main.description, meta.description);
    assert.equal(main.publisher['@id'], company['@id']);
    for (const key of ['@id', 'url', 'name', 'address', 'telephone']) assert.deepEqual(business[key], company[key], key);
    assert.equal(person.name, '田村太一');
    assert.equal(person.hasCredential.name, '宅地建物取引士');
    assert.equal(person.url, company.url + 'tamura.html');
    assert.equal(person.worksFor['@id'], business['@id']);
    assert.equal(person['@id'], profile['@id']);
    assert.equal(person.image, profile.image);
    assert.equal(person.jobTitle, profile.jobTitle);
    assert.equal((type === 'ProfilePage' ? main.mainEntity : main.author)['@id'], person['@id']);
    const webPage = type === 'BlogPosting' ? node('WebPage') : main;
    const crumbs = node('BreadcrumbList');
    assert.equal(webPage.breadcrumb['@id'], crumbs['@id']);
    const expected = type === 'BlogPosting' ? [company.url, company.url + 'buy.html', pageURL] : [company.url, pageURL];
    assert.deepEqual(crumbs.itemListElement.map(item => item.item), expected);
    assert.deepEqual(crumbs.itemListElement.map(item => item.position), expected.map((_, i) => i + 1));
    assert.equal(tags(html, 'h1').length, 1);
  });

  test(file + ': social card is a nonblank 1200×630 PNG', () => {
    assert.equal(meta['og:image'], company.url + 'assets/' + image);
    assert.ok(meta['og:image:alt'].trim());
    const png = readFileSync(disk('assets/' + image));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    assert.deepEqual([meta['og:image:width'], meta['og:image:height']], ['1200', '630']);
    // A failed screenshot can still be a valid 1200×630 white PNG. Check the
    // filtered scanlines for variation, independent of compression and metadata.
    const data = [];
    for (let pos = 8; pos + 12 <= png.length;) {
      const size = png.readUInt32BE(pos);
      if (png.toString('ascii', pos + 4, pos + 8) === 'IDAT') data.push(png.subarray(pos + 8, pos + 8 + size));
      pos += size + 12;
    }
    const scanlines = inflateSync(Buffer.concat(data), {maxOutputLength: 8 * 1024 * 1024});
    assert.ok(new Set(scanlines).size > 16, image + ' appears blank; inspect the rendered card');
  });

  test(file + ': all local links, anchors, styles, scripts and images resolve', () => {
    assert.ok(tags(html, 'link').some(t => t.rel === 'stylesheet' && t.href === '/buy.css'));
    if (file === 'buy.html') assert.ok(tags(html, 'script').some(t => t.src === '/buy.js'));
    const resources = [...tags(html, 'a'), ...tags(html, 'link'), ...tags(html, 'img'), ...tags(html, 'script')];
    for (const tag of resources) {
      const ref = tag.src ?? tag.href;
      if (ref === undefined) continue; // inline JSON-LD
      assert.ok(ref.trim() && ref !== '#');
      const url = new URL(ref, pageURL);
      assert.ok(['tel:', 'https:'].includes(url.protocol), ref);
      if (url.origin !== new URL(pageURL).origin) continue;
      const target = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname);
      const stat = statSync(disk(target));
      assert.ok(stat.isFile() && stat.size > 0, ref);
      if (url.hash) {
        const id = decodeURIComponent(url.hash.slice(1));
        assert.equal([...read(target).matchAll(/\sid=["']([^"']+)["']/g)].filter(m => m[1] === id).length, 1, ref);
      }
    }
    for (const path of ['/tamura.html', '/buy.html', '/kanagawa-baikyaku.html', '/privacy.html', 'tel:0454303383']) hasLink(html, path);
  });

  test(file + ': purchase links pass only the supported topic, without preselecting an agent', () => {
    const links = tags(html, 'a').filter(a => new URL(a.href, pageURL).pathname === '/Contact.dc.html');
    assert.deepEqual(links.map(a => a['data-consultation-location']).sort(), [...positions].sort());
    for (const link of links) assert.equal(link.href, '/Contact.dc.html?topic=purchase');
  });
}

test('purchase topic matches the contact form and agent selection remains optional', () => {
  assert.match(contact, /\bpurchase:\s*['"][^'"]*購入/);
  assert.match(contact, /chooseStarter\(['"]purchase['"]\)/);
  assert.match(contact, /<input[^>]*type="checkbox"[^>]*>\s*田村太一を指名する（任意）/);
  hasLink(contact, '/tamura.html');
});

test('desktop, mobile, footer and seller guide expose the new consultation routes', () => {
  const header = home.match(/<header\b[^>]*>[\s\S]*?<\/header>/)[0];
  const mobile = home.match(/<nav\b[^>]*id="mobile-menu"[^>]*>[\s\S]*?<\/nav>/)[0];
  const footer = home.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/)[0];
  for (const block of [header, mobile, footer]) hasLink(block, '/buy.html');
  for (const block of [mobile, footer, read('kanagawa-baikyaku.html')]) hasLink(block, '/tamura.html');
  for (const file of ['tamura.html', 'buy.html']) hasLink(read(file), '/bukkonishi-garage.html');
});

test('the two public worksheet links open the same local PDF, without lead capture', () => {
  const worksheet = '/assets/buy-comparison.pdf';
  for (const file of ['buy.html', 'bukkonishi-garage.html']) hasLink(read(file), worksheet);
  const pdf = readFileSync(disk(worksheet));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.match(pdf.subarray(-1024).toString(), /%%EOF\s*$/);
});

test('garage article credits the author and links to both source videos in the visible page', () => {
  const html = read('bukkonishi-garage.html');
  const node = graph(html), page = node('WebPage'), article = node('BlogPosting');
  assert.equal(page.mainEntity['@id'], article['@id']);
  assert.equal(article.mainEntityOfPage['@id'], page['@id']);
  assert.equal(article.headline, html.match(/<h1>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]+>/g, '').trim());
  assert.ok(tags(html, 'time').some(t => t.datetime === article.datePublished.slice(0, 10)));
  assert.ok(tags(html, 'a').some(a => a.rel === 'author' && a.href === '/tamura.html'));
  assert.ok(tags(html, 'img').some(img => new URL(img.src, company.url).href === article.image && img.alt));
  const videos = article.citation.filter(url => /^https:\/\/www\.youtube\.com\/shorts\/[\w-]{11}$/.test(url));
  assert.ok(new Set(videos).size >= 2);
  for (const video of videos) hasLink(html, video);
});
