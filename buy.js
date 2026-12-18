/* Unit: whole 万円. Keep all budget figures local to this page. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const fields = ['total', 'fees', 'repairs', 'other'].map(byId);
  const answer = byId('answer');
  const money = value => value.toLocaleString('ja-JP') + '万円';
  function invalidate() {
    answer.textContent = '';
    fields.forEach(field => field.removeAttribute('aria-invalid'));
  }
  function readAmount(field) {
    const raw = field.value.trim().replace(/[０-９，]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
    if (!/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(raw)) return NaN;
    return Number(raw.replace(/,/g, ''));
  }
  function compute() {
    invalidate();
    const values = fields.map(readAmount);
    const bad = values.findIndex((value, i) => !Number.isSafeInteger(value) || value > 99999999 || (i === 0 && value === 0));
    if (bad !== -1) {
      const field = fields[bad];
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      answer.textContent = !field.value.trim()
        ? '未確認の金額があります。4項目がそろってから試算してください。'
        : '万円単位で8桁までの整数を入力してください。総予算は1以上、各費用は0以上です。';
      return;
    }
    const [total, fees, repairs, other] = values;
    const remaining = total - fees - repairs - other;
    answer.textContent = remaining < 0
      ? '物件以外の費用だけで総予算を' + money(-remaining) + '超えています。'
      : '物件に使える予算は ' + money(remaining) + ' です。';
  }
  fields.forEach(field => {
    field.addEventListener('input', invalidate);
    field.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) compute();
    });
  });
  byId('compute').addEventListener('click', compute);
  byId('clear').addEventListener('click', () => {
    fields.forEach(field => { field.value = ''; });
    invalidate();
    fields[0].focus();
  });
  byId('calculator').hidden = false;
})();
