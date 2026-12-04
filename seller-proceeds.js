(function () {
  'use strict';

  var MAX_MAN_YEN = 1000000;
  var FIELD_SPECS = [
    { key: 'loan', id: 'proceeds-loan', label: '住宅ローンなどの返済額', positive: false },
    { key: 'priceA', id: 'proceeds-price-a', label: '案Aの売却価格', positive: true },
    { key: 'costA', id: 'proceeds-cost-a', label: '案Aの支出の合計', positive: false },
    { key: 'priceB', id: 'proceeds-price-b', label: '案Bの売却価格', positive: true },
    { key: 'costB', id: 'proceeds-cost-b', label: '案Bの支出の合計', positive: false }
  ];

  function normalizeAmount(raw) {
    return String(raw == null ? '' : raw).normalize('NFKC').trim();
  }

  // Values are entered in 万円. Parse the decimal as integer yen rather than
  // multiplying a binary floating-point value, so 0.0001万円 remains exactly 1円.
  function parseAmount(raw, options) {
    var settings = options || {};
    var text = normalizeAmount(raw);
    if (text === '') return { ok: false, code: 'empty' };
    var valid = /^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d{1,4})?$/.test(text);
    if (!valid) return { ok: false, code: 'format' };
    var parts = text.replace(/,/g, '').split('.');
    var whole = Number(parts[0]);
    if (!Number.isFinite(whole) || whole > MAX_MAN_YEN) {
      return { ok: false, code: 'range' };
    }
    var fraction = Number(((parts[1] || '') + '0000').slice(0, 4));
    var yen = whole * 10000 + fraction;
    if (yen > MAX_MAN_YEN * 10000) return { ok: false, code: 'range' };
    if (settings.positive && yen === 0) return { ok: false, code: 'positive' };
    return { ok: true, yen: yen };
  }

  function amountError(spec, code) {
    if (code === 'empty') return spec.label + 'が未入力です。' + (spec.positive ? '金額を入力してください。' : 'ないことを確認できている項目は0と入力できます。');
    if (code === 'positive') return spec.label + 'は0より大きい金額で入力してください。';
    if (code === 'range') return spec.label + 'は1,000,000万円以下で入力してください。';
    return spec.label + 'は数字で入力してください。小数は4桁まで、カンマは3桁区切りで使えます。';
  }

  function calculateComparison(values) {
    var raw = values || {};
    var includeB = normalizeAmount(raw.priceB) !== '' || normalizeAmount(raw.costB) !== '';
    var selected = includeB ? FIELD_SPECS : FIELD_SPECS.slice(0, 3);
    var parsed = {};
    var errors = [];
    selected.forEach(function (spec) {
      var result = parseAmount(raw[spec.key], { positive: spec.positive });
      if (result.ok) parsed[spec.key] = result.yen;
      else errors.push({ field: spec.key, id: spec.id, code: result.code, message: amountError(spec, result.code) });
    });
    if (errors.length) return { ok: false, errors: errors };
    var plans = [{ label: '案A', priceYen: parsed.priceA, costYen: parsed.costA,
      differenceYen: parsed.priceA - parsed.loan - parsed.costA }];
    if (includeB) plans.push({ label: '案B', priceYen: parsed.priceB, costYen: parsed.costB,
      differenceYen: parsed.priceB - parsed.loan - parsed.costB });
    return { ok: true, loanYen: parsed.loan, plans: plans,
      comparisonYen: includeB ? plans[1].differenceYen - plans[0].differenceYen : null };
  }

  function formatManYen(yen) {
    if (!Number.isSafeInteger(yen)) throw new TypeError('An integer yen amount is required.');
    var absolute = Math.abs(yen);
    var whole = Math.floor(absolute / 10000);
    var fraction = String(absolute % 10000).padStart(4, '0').replace(/0+$/, '');
    return (yen < 0 ? '-' : '') + whole.toLocaleString('ja-JP') + (fraction ? '.' + fraction : '') + '万円';
  }

  function addText(doc, parent, tag, text, className) {
    var node = doc.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    parent.appendChild(node);
    return node;
  }

  function renderResult(doc, target, data) {
    target.replaceChildren();
    addText(doc, target, 'h3', '譲渡所得税・住民税を差し引く前の差額', 'proceeds-result-title');
    var grid = doc.createElement('div');
    grid.className = 'proceeds-result-grid';
    target.appendChild(grid);
    data.plans.forEach(function (plan) {
      var card = doc.createElement('div');
      card.className = 'proceeds-result-card';
      card.dataset.state = plan.differenceYen < 0 ? 'shortfall' : (plan.differenceYen > 0 ? 'surplus' : 'even');
      grid.appendChild(card);
      addText(doc, card, 'h4', plan.label);
      var amount = doc.createElement('p');
      amount.className = 'proceeds-result-amount';
      card.appendChild(amount);
      addText(doc, amount, 'span', plan.differenceYen < 0 ? '入力条件での不足' : '残る差額');
      addText(doc, amount, 'span', formatManYen(Math.abs(plan.differenceYen)), 'proceeds-result-value');
      var details = doc.createElement('dl');
      details.className = 'proceeds-result-details';
      card.appendChild(details);
      [['売却価格', plan.priceYen], ['返済額', data.loanYen], ['支出の合計（税込）', plan.costYen]].forEach(function (row) {
        addText(doc, details, 'dt', row[0]);
        addText(doc, details, 'dd', formatManYen(row[1]));
      });
      if (plan.differenceYen < 0) {
        addText(doc, card, 'p', '入力した条件では、売却代金だけで返済額と支出をまかなえない計算です。必要な資金や進め方を、借入先などに確認してください。', 'proceeds-result-note');
      }
    });
    if (data.comparisonYen !== null) {
      var comparison = data.comparisonYen === 0
        ? '案Aと案Bの差額は同じです（入力した条件での比較）。'
        : '案Bの差額は、案Aより' + formatManYen(Math.abs(data.comparisonYen)) + (data.comparisonYen > 0 ? '多くなります' : '少なくなります') + '（入力した条件での比較）。';
      addText(doc, target, 'p', comparison, 'proceeds-result-comparison');
    }
    addText(doc, target, 'p', 'この差額は実際の手取り額や、税務上の譲渡所得を示すものではありません。価格や支出、返済額は見込みであり、成約条件や税額によって変わります。', 'proceeds-result-note');
    target.hidden = false;
  }

  function mountCalculator(root) {
    if (!root || root.getAttribute('data-proceeds-ready') === 'true') return false;
    var doc = root.ownerDocument;
    var fields = {};
    FIELD_SPECS.forEach(function (spec) { fields[spec.key] = root.querySelector('#' + spec.id); });
    var calculate = root.querySelector('[data-proceeds-calculate]');
    var reset = root.querySelector('[data-proceeds-reset]');
    var result = root.querySelector('[data-proceeds-result]');
    var error = root.querySelector('[data-proceeds-error]');
    if (!calculate || !reset || !result || !error || FIELD_SPECS.some(function (spec) { return !fields[spec.key]; })) return false;
    root.setAttribute('data-proceeds-ready', 'true');

    function clearOutput() {
      result.replaceChildren();
      result.hidden = true;
      error.replaceChildren();
      error.hidden = true;
      FIELD_SPECS.forEach(function (spec) { fields[spec.key].removeAttribute('aria-invalid'); });
    }

    FIELD_SPECS.forEach(function (spec) { fields[spec.key].addEventListener('input', clearOutput); });
    calculate.addEventListener('click', function (event) {
      event.preventDefault();
      clearOutput();
      var values = {};
      FIELD_SPECS.forEach(function (spec) { values[spec.key] = fields[spec.key].value; });
      var data = calculateComparison(values);
      if (!data.ok) {
        addText(doc, error, 'p', '入力した金額を確認してください。分からない項目は0にせず、空欄のままご相談ください。');
        var list = doc.createElement('ul');
        error.appendChild(list);
        data.errors.forEach(function (item) {
          addText(doc, list, 'li', item.message);
          fields[item.field].setAttribute('aria-invalid', 'true');
        });
        error.hidden = false;
        fields[data.errors[0].field].focus();
        return;
      }
      renderResult(doc, result, data);
    });
    reset.addEventListener('click', function (event) {
      event.preventDefault();
      FIELD_SPECS.forEach(function (spec) { fields[spec.key].value = ''; });
      clearOutput();
      fields.loan.focus();
    });
    root.hidden = false;
    return true;
  }

  function init(doc) {
    doc.querySelectorAll('[data-seller-proceeds]').forEach(mountCalculator);
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { MAX_MAN_YEN: MAX_MAN_YEN, parseAmount: parseAmount,
      calculateComparison: calculateComparison, formatManYen: formatManYen, mountCalculator: mountCalculator, init: init };
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(document); });
    else init(document);
  }
}());
