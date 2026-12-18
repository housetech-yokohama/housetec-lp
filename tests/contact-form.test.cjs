// Run: node --test tests/contact-form.test.cjs
// Unit tests only: fetch is mocked; no data is sent to Formspree.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'Contact.dc.html'), 'utf8');
const script = html.match(/<script type="text\/x-dc" data-dc-script>([\s\S]*?)<\/script>/)[1];
const validForm = () => ({ name: '社内テスト', phone: '', email: 'qa@example.com', message: '【社内動作テスト】', honeypot: '' });
const event = () => ({ preventDefault() {} });
function setup(fetchImpl, options = {}) {
  const calls = [], timers = new Map(), pending = [];
  let timerId = 0;
  class DCLogic {
    setState(update) {
      const apply = () => { this.state = { ...this.state, ...(typeof update === 'function' ? update(this.state) : update) }; };
      if (options.batched) pending.push(apply); else apply();
    }
  }
  const ctx = vm.createContext({ DCLogic, AbortController, URLSearchParams, window: { location: { search: options.search || '' } },
    fetch: (...args) => { calls.push(args); return fetchImpl(...args); },
    setTimeout: (callback, delay) => { const id = ++timerId; timers.set(id, { callback, delay }); return id; },
    clearTimeout: id => timers.delete(id),
  });
  vm.runInContext(script + '\nglobalThis.TestComponent = Component;', ctx);
  const component = new ctx.TestComponent();
  const initialMessage = component.state.form.message;
  if (!options.keepInitial) component.state.form = validForm();
  return { component, initialMessage, calls, timers, flush() { while (pending.length) pending.shift()(); } };
}
const success = async () => ({ ok: true, json: async () => ({ ok: true, next: '/thanks' }) });

test('sends the complete enquiry to the dedicated endpoint; phone stays optional', async () => {
  const { component: c, calls, timers } = setup(success);
  c.state.form.name = '  社内テスト  ';
  await c.handleSubmit(event());
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'https://formspree.io/f/xnppendv');
  const request = calls[0][1], payload = JSON.parse(request.body);
  assert.equal(request.method, 'POST');
  assert.equal(request.headers.Accept, 'application/json');
  assert.equal(payload.inquiry_type, '無料相談');
  assert.equal(payload._subject, '【ホームページ】無料相談のお問い合わせ');
  assert.equal(payload.name, '社内テスト');
  assert.equal(payload.phone, '');
  assert.equal(payload.email, 'qa@example.com');
  assert.equal(payload.message, '【社内動作テスト】');
  assert.equal(payload._gotcha, '');
  assert.ok(!Number.isNaN(Date.parse(payload.submitted_at)));
  assert.equal(c.state.submitted, true);
  assert.equal(c.state.submitFailed, false);
  assert.equal(c.state.form.email, '');
  assert.equal(c.state.submitting, false);
  assert.equal(timers.size, 0);
});

test('waits for the actual response and prevents concurrent duplicate submissions', async () => {
  let resolve;
  const { component: c, calls } = setup(() => new Promise(r => { resolve = r; }));
  const first = c.handleSubmit(event());
  assert.equal(c.state.submitted, false);
  assert.equal(c.state.submitting, true);
  await c.handleSubmit(event());
  assert.equal(calls.length, 1);
  resolve(await success());
  await first;
  assert.equal(c.state.submitted, true);
  await c.handleSubmit(event());
  assert.equal(calls.length, 1);
});

test('synchronous guard works even before React flushes batched state', async () => {
  let resolve;
  const { component: c, calls, flush } = setup(() => new Promise(r => { resolve = r; }), { batched: true });
  const first = c.handleSubmit(event());
  assert.equal(c.state.submitting, false);
  await c.handleSubmit(event());
  assert.equal(calls.length, 1);
  resolve(await success());
  await first;
  flush();
  assert.equal(c.state.submitted, true);
});

for (const [field, value] of [['name', '  '], ['email', 'invalid'], ['message', '  ']]) {
  test(`invalid ${field} does not make a request`, async () => {
    const { component: c, calls } = setup(success);
    c.state.form[field] = value;
    await c.handleSubmit(event());
    assert.equal(calls.length, 0);
    assert.equal(c.state.submitted, false);
    assert.equal(c.state.submitFailed, true);
  });
}

for (const status of [400, 403, 404, 422, 429, 500]) {
  test(`HTTP ${status} preserves the form and does not show success`, async () => {
    const { component: c, calls, timers } = setup(async () => ({ ok: false, status }));
    const before = JSON.stringify(c.state.form);
    await c.handleSubmit(event());
    assert.equal(calls.length, 1);
    assert.equal(c.state.submitted, false);
    assert.equal(c.state.submitFailed, true);
    assert.equal(c.state.submitting, false);
    assert.equal(JSON.stringify(c.state.form), before);
    assert.equal(timers.size, 0);
  });
}

for (const result of [{ ok: false }, { next: '/captcha' }, { ok: true, errors: [{ message: 'bad request' }] }, null]) {
  test(`non-success JSON is not accepted: ${JSON.stringify(result)}`, async () => {
    const { component: c } = setup(async () => ({ ok: true, json: async () => result }));
    await c.handleSubmit(event());
    assert.equal(c.state.submitted, false);
    assert.equal(c.state.submitFailed, true);
    assert.equal(c.state.form.message, '【社内動作テスト】');
  });
}

test('unexpected HTML/malformed JSON does not become success', async () => {
  const { component: c } = setup(async () => ({ ok: true, json: async () => { throw new SyntaxError('Not JSON'); } }));
  await c.handleSubmit(event());
  assert.equal(c.state.submitted, false);
  assert.equal(c.state.submitFailed, true);
});

test('network failure allows an explicit retry and does not lose input', async () => {
  let attempt = 0;
  const { component: c, calls } = setup(async () => {
    if (++attempt === 1) throw new TypeError('Network error');
    return success();
  });
  await c.handleSubmit(event());
  assert.equal(c.state.submitFailed, true);
  assert.equal(c.state.form.email, 'qa@example.com');
  assert.equal(c.submitInFlight, false);
  await c.handleSubmit(event());
  assert.equal(calls.length, 2);
  assert.equal(c.state.submitted, true);
  assert.equal(c.state.submitFailed, false);
});

test('timeout releases the form without automatically resending', async () => {
  const { component: c, calls, timers } = setup((_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
  }));
  const sending = c.handleSubmit(event());
  const timer = [...timers.values()][0];
  assert.equal(timer.delay, 20000);
  timer.callback();
  await sending;
  assert.equal(calls.length, 1);
  assert.equal(c.state.submitted, false);
  assert.equal(c.state.submitting, false);
  assert.match(c.state.errorMessage, /送信完了を確認できませんでした/);
  assert.equal(c.state.form.email, 'qa@example.com');
  assert.equal(timers.size, 0);
});

test('honeypot is rejected without sending or fake success', async () => {
  const { component: c, calls } = setup(success);
  c.state.form.honeypot = 'spam';
  await c.handleSubmit(event());
  assert.equal(calls.length, 0);
  assert.equal(c.state.submitted, false);
  assert.equal(c.state.submitFailed, true);
});

test('markup exposes an error and phone fallback; stale home links and PII logging are removed', () => {
  assert.match(html, /role="alert"/);
  assert.match(html, /href="tel:0454303383"/);
  assert.match(html, /href="\/"[^>]*>トップページへ戻る/);
  assert.doesNotMatch(html, /Housetec LP\.dc\.html/);
  assert.doesNotMatch(script, /console\.(log|error|debug)/);
  const phoneInput = html.match(/<input[^>]+id="contact-phone"[^>]*>/)[0];
  assert.doesNotMatch(phoneInput, /required/);
  assert.match(phoneInput, /disabled="\{\{ submitting \}\}"/);
  for (const field of ['name', 'phone', 'email', 'message']) {
    assert.match(html, new RegExp('htmlFor="contact-' + field + '"'));
  }
});

test('fixed consultation topics arrive as editable message text without sending', () => {
  for (const topic of ['inheritance', 'relocation', 'sale_review', 'comparison', 'occupied_sale', 'demolition_comparison', 'purchase']) {
    const s = setup(success, { search: '?topic=' + topic, keepInitial: true });
    assert.ok(s.component.state.form.message.length > 10);
    assert.equal(s.component.state.form.name, '');
    assert.equal(s.component.state.form.email, '');
    assert.equal(s.calls.length, 0);
    s.component.renderVals().onMessage({ target: { value: '自分の言葉で相談します' } });
    assert.equal(s.component.state.form.message, '自分の言葉で相談します');
  }
});
test('unknown, duplicate or arbitrary URL text never becomes the enquiry message', () => {
  for (const search of ['?topic=private@example.com', '?topic=__proto__', '?topic=inheritance&topic=relocation', '?topic=purchase&topic=purchase', '?message=private@example.com', '?topic=%3Cscript%3E']) {
    const s = setup(success, { search, keepInitial: true });
    assert.equal(s.component.state.form.message, '');
    assert.equal(s.calls.length, 0);
  }
});
test('purchase link and button give the same editable, optional prompts without auto-requesting an agent', async () => {
  const direct = setup(success, { search: '?topic=purchase&message=private@example.com&agent=tamura', keepInitial: true });
  const s = setup(success, { keepInitial: true });
  assert.match(html, /onClick="{{ choosePurchase }}">中古戸建ての購入/);
  assert.match(html, /href="\/tamura\.html"[^>]*>[^<]*田村太一/);
  assert.match(html, /href="\/buy\.html"/);
  assert.ok(s.component.renderVals().isGeneral);
  s.component.renderVals().choosePurchase();
  for (const src of [direct, s]) {
    const vals = src.component.renderVals();
    assert.ok(vals.isPurchase);
    assert.equal(vals.isGeneral, false);
    assert.equal(vals.requestTamura, false);
    assert.equal(vals.form.message, direct.initialMessage);
    assert.doesNotMatch(vals.form.message, /田村|private@example.com/);
    for (const word of ['購入','希望エリア','諸費用','修繕費','予算','入居希望時期','気になること','URL']) {
      assert.ok(vals.form.message.includes(word), word);
    }
    assert.match(vals.messageHelp, /未定の項目は空欄/);
    assert.equal(src.calls.length, 0);
  }
  const v = direct.component.renderVals();
  v.onName({ target: { value: '社内テスト' } });
  v.onEmail({ target: { value: 'qa@example.com' } });
  await v.handleSubmit(event());
  assert.equal(direct.calls.length, 1);
  assert.equal(JSON.parse(direct.calls[0][1].body).message, direct.initialMessage);
});
test('agent request is explicit, never duplicates an edited message on retry and uses the existing endpoint', async () => {
  let attempt = 0;
  const s = setup(() => ++attempt === 1 ? { ok: false } : success(), { search: '?topic=purchase' });
  const vals = s.component.renderVals();
  const message = '物件の候補はまだありません。';
  vals.onMessage({ target: { value: message } });
  vals.onRequestTamura({ target: { checked: true } });
  assert.equal(s.calls.length, 0);
  await vals.handleSubmit(event());
  assert.ok(s.component.state.submitFailed);
  assert.equal(s.component.state.form.message, message);
  assert.ok(s.component.renderVals().requestTamura);
  await vals.handleSubmit(event());
  assert.ok(s.component.state.submitted);
  assert.equal(s.calls.length, 2);
  for (const [url, req] of s.calls) {
    assert.equal(url, 'https://formspree.io/f/xnppendv');
    const payload = JSON.parse(req.body);
    assert.equal(payload.message, '担当は田村太一さんを希望します。\n' + message);
    assert.equal(payload.inquiry_type, '無料相談');
    assert.equal(payload.phone, '');
  }
});
test('switching out of purchase clears the optional request and protects a visitor’s edits', async () => {
  const s = setup(success, { search: '?topic=purchase' });
  const vals = s.component.renderVals();
  const message = '売却も考えています。';
  vals.onMessage({ target: { value: message } });
  vals.onRequestTamura({ target: { checked: true } });
  vals.chooseInheritance();
  assert.ok(s.component.renderVals().isGeneral);
  assert.equal(s.component.renderVals().requestTamura, false);
  vals.choosePurchase();
  assert.equal(s.component.renderVals().requestTamura, false);
  assert.equal(s.component.state.form.message, message);
  assert.match(s.component.state.starterNotice, /入力済み/);
  await vals.handleSubmit(event());
  assert.equal(JSON.parse(s.calls[0][1].body).message, message);
});
test('a starter preserves other fields and never overwrites a visitor-edited message', () => {
  const s = setup(success, { keepInitial: true });
  s.component.state.form.name = '相談者';
  s.component.state.form.email = 'qa@example.com';
  s.component.chooseStarter('inheritance');
  const first = s.component.state.form.message;
  assert.ok(first.length > 10);
  s.component.chooseStarter('relocation');
  assert.notEqual(s.component.state.form.message, first);
  s.component.renderVals().onMessage({ target: { value: '私が入力した相談文' } });
  s.component.chooseStarter('sale_review');
  assert.equal(s.component.state.form.message, '私が入力した相談文');
  assert.equal(s.component.state.form.name, '相談者');
  assert.equal(s.component.state.form.email, 'qa@example.com');
  assert.match(s.component.state.starterNotice, /入力済み/);
  assert.equal(s.calls.length, 0);
});
test('starter buttons cannot alter a sending enquiry', () => {
  const s = setup(success);
  const before = JSON.stringify(s.component.state.form);
  s.component.submitInFlight = true;
  s.component.chooseStarter('inheritance');
  assert.equal(JSON.stringify(s.component.state.form), before);
  assert.equal(s.calls.length, 0);
});
test('the editable starter is sent only with the visitor-confirmed form submission', async () => {
  const s = setup(success, { search: '?topic=sale_review', keepInitial: true });
  s.component.state.form.name = '社内テスト';
  s.component.state.form.email = 'qa@example.com';
  const expected = s.component.state.form.message;
  await s.component.handleSubmit(event());
  assert.equal(s.calls.length, 1);
  assert.equal(JSON.parse(s.calls[0][1].body).message, expected);
});

for (const [file,location,topic,requiredWords] of [
  ['kanagawa-baikyaku.html','kanagawa_occupied_sale','occupied_sale',['住みながら','内覧','退去']],
  ['souzoku-baikyaku.html','inheritance_demolition','demolition_comparison',['古い建物','解体','費用']]
]) {
  test(location + ': the published button preserves its consultation intent in an editable unsent message', () => {
    const guide=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
    const tag=[...guide.matchAll(/<a\b[^>]*>/g)].map(m=>m[0]).find(t=>t.includes('data-consultation-location="'+location+'"'));
    assert.ok(tag);
    const href=tag.match(/href="([^"]+)"/)[1];
    assert.equal(href,'/Contact.dc.html?topic='+topic);
    const s=setup(success,{search:href.slice(href.indexOf('?')),keepInitial:true});
    for(const word of requiredWords) assert.ok(s.initialMessage.includes(word),word);
    if(topic==='occupied_sale') assert.ok(!s.initialMessage.includes('購入'));
    assert.equal(s.calls.length,0);
    s.component.renderVals().onMessage({target:{value:'自分で書いた相談内容'}});
    s.component.chooseStarter(topic);
    assert.equal(s.component.state.form.message,'自分で書いた相談内容');
    assert.equal(s.calls.length,0);
  });
}
