import { readFileSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const ORIGIN = 'https://housetec-lp.vercel.app';
export const ENDPOINT = 'https://api.indexnow.org/indexnow';

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([:\w-]+)\s*=\s*["']([^"']*)["']/g)]
    .map((match) => [match[1].toLowerCase(), match[2]]));
}

export function publicURL(value) {
  try {
    const url = new URL(value);
    return url.origin === ORIGIN && !url.username && !url.password && !url.search && !url.hash &&
      (url.pathname === '/' || url.pathname.endsWith('.html')) ? url.href : null;
  } catch { return null; }
}

export function sitemapURLs(xml) {
  return new Set([...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)]
    .map((match) => publicURL(match[1].trim())).filter(Boolean));
}

export function pageInfo(path, html, allowed) {
  if (!html || !path.endsWith('.html')) return null;
  const tags = [...html.matchAll(/<(?:link|meta)\b[^>]*>/gi)].map((match) => attributes(match[0]));
  if (tags.some((tag) => /^(robots|bingbot)$/i.test(tag.name || '') && /\bnoindex\b/i.test(tag.content || ''))) return null;
  const canonical = tags.find((tag) => (tag.rel || '').toLowerCase().split(/\s+/).includes('canonical'))?.href;
  const url = publicURL(canonical);
  const expected = ORIGIN + (path === 'index.html' ? '/' : '/' + path.split('/').map(encodeURIComponent).join('/'));
  if (!url || url !== expected || !allowed.has(url)) return null;
  return { url, html };
}

// Compare reader-visible text, descriptions, links and image alternatives.
// Ignore cosmetic CSS and ordinary JavaScript; include structured and component data.
export function fingerprint(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  const body = clean.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || clean;
  const text = body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const title = clean.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() || '';
  const tags = [...clean.matchAll(/<(?:link|meta)\b[^>]*>/gi)].map((match) => attributes(match[0]));
  const descriptions = tags.filter((tag) => tag.name === 'description' || tag.property === 'og:description').map((tag) => tag.content);
  const canonical = tags.filter((tag) => (tag.rel || '').toLowerCase().split(/\s+/).includes('canonical')).map((tag) => tag.href);
  const directives = tags.filter((tag) => /^(robots|bingbot)$/i.test(tag.name || ''))
    .map((tag) => [tag.name.toLowerCase(), (tag.content || '').toLowerCase().split(/[,\s]+/).filter(Boolean).sort()]);
  const dataScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].flatMap((match) => {
    const type = attributes(match[1]).type?.toLowerCase();
    if (type === 'application/ld+json') {
      try { return [JSON.stringify(JSON.parse(match[2]), (key, value) => key === 'dateModified' ? undefined : value)]; }
      catch { return [match[2].trim()]; }
    }
    return type === 'text/x-dc' ? [match[2].replace(/\s+/g, ' ').trim()] : [];
  });
  const links = [...body.matchAll(/<a\b[^>]*>/gi)].map((match) => attributes(match[0]).href || '');
  const alternatives = [...body.matchAll(/<img\b[^>]*>/gi)].map((match) => attributes(match[0]).alt || '');
  return createHash('sha256').update(JSON.stringify({ text, title, descriptions, canonical, directives, dataScripts, links, alternatives })).digest('hex');
}

export function changedPages(paths, readBefore, readAfter, allowed) {
  const selected = new Map();
  for (const path of paths) {
    const current = pageInfo(path, readAfter(path), allowed);
    if (!current) continue;
    const previous = readBefore(path);
    if (previous !== null && fingerprint(previous) === fingerprint(current.html)) continue;
    selected.set(current.url, { url: current.url, fingerprint: fingerprint(current.html) });
  }
  return [...selected.values()];
}

function gitFile(ref, path) {
  try { return execFileSync('git', ['show', ref + ':' + path], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch { return null; }
}

async function response(url) {
  return fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(12000),
    headers: { 'User-Agent': 'Housetec-IndexNow/1.0' }
  });
}

export async function waitForPublication(pages, key, fetchPage = response, pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
  const keyURL = ORIGIN + '/' + key + '.txt';
  for (let attempt = 0; attempt < 24; attempt++) {
    try {
      const keyResponse = await fetchPage(keyURL);
      const keyReady = keyResponse.status === 200 && (await keyResponse.text()).trim() === key;
      let pagesReady = keyReady;
      for (const page of pages) {
        const live = await fetchPage(page.url);
        if (live.status !== 200 || fingerprint(await live.text()) !== page.fingerprint) pagesReady = false;
      }
      if (pagesReady) return;
    } catch (error) {
      console.log('Publication check pending: ' + error.message);
    }
    if (attempt < 23) await pause(5000);
  }
  throw new Error('Published content did not match this commit; no IndexNow request was sent. Check for a failed or superseding deployment.');
}

export async function notify(pages, key, send = fetch) {
  const payload = { host: new URL(ORIGIN).host, key, keyLocation: ORIGIN + '/' + key + '.txt', urlList: pages.map((page) => page.url) };
  const result = await send(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000)
  });
  if (![200, 202].includes(result.status)) throw new Error('IndexNow HTTP ' + result.status + '; not retrying this notification automatically.');
  return result.status;
}

async function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (process.env.GITHUB_EVENT_NAME !== 'push' || process.env.GITHUB_REF !== 'refs/heads/main') throw new Error('Only main-branch pushes may submit URLs.');
  if (!/^[a-f0-9]{40}$/.test(event.before || '') || /^0+$/.test(event.before)) throw new Error('A valid previous commit is required; refusing to backfill old URLs.');
  const current = process.env.GITHUB_SHA;
  if (!/^[a-f0-9]{40}$/.test(current || '')) throw new Error('Invalid commit.');
  const keyFile = process.env.INDEXNOW_KEY_FILE || '';
  if (!/^[a-f0-9]{32}\.txt$/.test(keyFile)) throw new Error('Invalid key filename.');
  const key = readFileSync(keyFile, 'utf8').trim();
  if (keyFile !== key + '.txt') throw new Error('Key filename and contents differ.');
  const paths = execFileSync('git', ['diff', '--name-only', '--diff-filter=AM', '--no-renames', '-z', event.before, current], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const allowed = sitemapURLs(readFileSync('sitemap.xml', 'utf8'));
  const pages = changedPages(paths, (path) => gitFile(event.before, path), (path) => gitFile(current, path), allowed);
  if (!pages.length) {
    console.log('No added or meaningfully updated canonical HTML pages; no URLs submitted.');
    return;
  }
  await waitForPublication(pages, key);
  const status = await notify(pages, key);
  const state = status === 202 ? 'received; key validation pending' : 'received';
  const summary = 'IndexNow: ' + pages.length + ' URL(s) ' + state + ' (HTTP ' + status + '). This is not indexing confirmation.\n' + pages.map((page) => page.url).join('\n');
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
