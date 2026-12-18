const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const js = read('buy.js');
const html = read('buy.html');

function load(values = ['3,000','200','300','100']) {
  const elements = {};
  let focus;
  for (const [, id] of html.matchAll(/\sid="([\w-]+)"/g)) {
    const handlers = {};
    const attributes = new Map();
    elements[id] = {
      id, value:'', textContent:'', hidden: true,
      addEventListener: (key, handler) => {handlers[key]=handler;},
      emit: (key, event = {}) => handlers[key](event),
      setAttribute: (key, value) => attributes.set(key,value),
      removeAttribute: key => attributes.delete(key),
      invalid: () => attributes.get('aria-invalid') === 'true',
      focus: () => {focus = id;}
    };
  }
  vm.runInNewContext(js, {document:{getElementById: id => elements[id]}});
  const fields = ['total','fees','repairs','other'].map(id=>elements[id]);
  fields.forEach((field, i) => { field.value = values[i]; });
  return { ...elements, fields, focus:()=>focus };
}
test('buyer estimate is client-side and has a non-interactive fallback', () => {
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|housetecAnalytics|[sS]torage|innerHTML|sendBeacon|location\./);
  assert.match(html, /id="calculator"[^>]* hidden/);
  assert.match(html, /<noscript>[\s\S]*総予算/);
  assert.equal(load().calculator.hidden, false);
});
for(const [values, expected] of [
  [undefined,'物件に使える予算は 2,400万円 です。'],
  [[' ３，０００ ','２００','３００','１００'],'物件に使える予算は 2,400万円 です。'],
  [['1','0','0','0'],'物件に使える予算は 1万円 です。'],
  [['150','50','100','0'],'物件に使える予算は 0万円 です。'],
  [['100','90','110','10'],'物件以外の費用だけで総予算を110万円超えています。']
]) test('budget format and math ' + JSON.stringify(values), () => {
  const page = load(values);
  page.compute.emit('click');
  assert.equal(page.answer.textContent,expected);
});
test('missing fields, non-integers, malformed commas and zero total cannot become an estimate', () => {
  for (const val of ['', '  ', '0', '100000000','３,０','+2','-100','3.3','１e８','123万','Infinity']) {
    const p = load();
    const field = val === '0' ? p.total : p.repairs;
    field.value = val;
    p.compute.emit('click');
    assert.ok(field.invalid(),val);
    assert.equal(p.focus(),field.id);
    assert.match(p.answer.textContent,val.trim() ? /整数/ : /未確認/);
    field.emit('input');
    assert.equal(field.invalid(),false);
    assert.equal(p.answer.textContent,'');
  }
});
test('IME, changing an amount and clearing the form never leave a stale estimate', () => {
  const page = load();
  page.other.emit('keydown',{key:'Enter',isComposing:true});
  assert.equal(page.answer.textContent,'');
  page.other.emit('keydown',{key:'Enter',isComposing:false});
  assert.match(page.answer.textContent,/2,400/);
  page.other.value='200';
  page.other.emit('input');
  assert.equal(page.answer.textContent,'');
  page.compute.emit('click');
  assert.match(page.answer.textContent,/2,300/);
  page.clear.emit('click');
  assert.ok(page.fields.every(f=>f.value===''));
  assert.equal(page.answer.textContent,'');
  assert.equal(page.focus(),'total');
});
