'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseAmount, calculateComparison, formatManYen } = require('../seller-proceeds.js');

test('万円の小数を丸めずに円へ変換する', () => {
  assert.deepEqual(parseAmount('0.0001'), { ok: true, yen: 1 });
  assert.deepEqual(parseAmount('1.2345'), { ok: true, yen: 12345 });
  assert.deepEqual(parseAmount('0.1'), { ok: true, yen: 1000 });
  assert.deepEqual(parseAmount('123456.7891'), { ok: true, yen: 1234567891 });
});

test('日本語入力の全角数字と正しい3桁カンマを受け付ける', () => {
  assert.deepEqual(parseAmount('　３，０００．１２３４　'), { ok: true, yen: 30001234 });
  assert.deepEqual(parseAmount('1,000,000'), { ok: true, yen: 10000000000 });
  assert.deepEqual(parseAmount('00010.20'), { ok: true, yen: 102000 });
});

test('未確認の空欄をゼロとして扱わない', () => {
  for (const input of ['', '  ', null, undefined]) {
    assert.deepEqual(parseAmount(input), { ok: false, code: 'empty' });
  }
  const result = calculateComparison({ loan: '', priceA: '3000', costA: '100' });
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].field, 'loan');
  assert.equal(result.errors[0].code, 'empty');
});

test('負数・指数・円未満の精度・不正なカンマを拒否する', () => {
  for (const input of ['-1', '+1', '1e3', 'Infinity', 'NaN', '1.00001', '1,00', '10,00', '1000,000', ',100', '1,000,', '1 000', '1,000.1,2', '1万円']) {
    assert.equal(parseAmount(input).ok, false, input);
  }
});

test('上限を小数まで確認し、返済額・費用の明示的な0を許す', () => {
  assert.deepEqual(parseAmount('1000000.0000'), { ok: true, yen: 10000000000 });
  assert.deepEqual(parseAmount('1000000.0001'), { ok: false, code: 'range' });
  assert.deepEqual(parseAmount('999999999999999999999999'), { ok: false, code: 'range' });
  assert.deepEqual(parseAmount('0'), { ok: true, yen: 0 });
  assert.deepEqual(parseAmount('0', { positive: true }), { ok: false, code: 'positive' });
});

test('案Aだけでも試算でき、残債と費用を両方差し引く', () => {
  const result = calculateComparison({ loan: '1500', priceA: '3000', costA: '130', priceB: '', costB: '' });
  assert.equal(result.ok, true);
  assert.equal(result.plans.length, 1);
  assert.equal(result.plans[0].differenceYen, 13700000);
  assert.equal(result.comparisonYen, null);
});

test('売却価格が高くても、費用を含めた差額が小さくなる比較を扱う', () => {
  const result = calculateComparison({ loan: '1500', priceA: '3000', costA: '130', priceB: '3300', costB: '500' });
  assert.equal(result.ok, true);
  assert.equal(result.plans[0].differenceYen, 13700000);
  assert.equal(result.plans[1].differenceYen, 13000000);
  assert.equal(result.comparisonYen, -700000);
});

test('案Bを一部だけ入力した場合は、未入力の金額をゼロに置き換えない', () => {
  const result = calculateComparison({ loan: '0', priceA: '3000', costA: '100', priceB: '3200', costB: '' });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors.map(e => [e.field, e.code]), [['costB', 'empty']]);
  const reverse = calculateComparison({ loan: '0', priceA: '3000', costA: '100', priceB: '', costB: '0' });
  assert.equal(reverse.ok, false);
  assert.deepEqual(reverse.errors.map(e => [e.field, e.code]), [['priceB', 'empty']]);
});

test('費用がなくても売却価格0は試算対象にしない', () => {
  const result = calculateComparison({ loan: '0', priceA: '0', costA: '0' });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors.map(e => [e.field, e.code]), [['priceA', 'positive']]);
});

test('不足額と1円単位の比較を正確に計算する', () => {
  const result = calculateComparison({ loan: '2500', priceA: '2400', costA: '100.0001', priceB: '2400.0001', costB: '100.0001' });
  assert.equal(result.ok, true);
  assert.equal(result.plans[0].differenceYen, -2000001);
  assert.equal(result.plans[1].differenceYen, -2000000);
  assert.equal(result.comparisonYen, 1);
});

test('空白だけの案Bは省略でき、差額0を不足として扱わない', () => {
  const result = calculateComparison({ loan: '2900', priceA: '3000', costA: '100', priceB: '　', costB: ' ' });
  assert.equal(result.ok, true);
  assert.equal(result.plans.length, 1);
  assert.equal(result.plans[0].differenceYen, 0);
  assert.equal(result.comparisonYen, null);
});

test('各入力が上限に近くても、比較を整数の円で維持する', () => {
  const result = calculateComparison({ loan: '1000000', priceA: '0.0001', costA: '1000000', priceB: '1000000', costB: '0' });
  assert.equal(result.ok, true);
  assert.equal(result.plans[0].differenceYen, -19999999999);
  assert.equal(result.plans[1].differenceYen, 0);
  assert.equal(result.comparisonYen, 19999999999);
});

test('万円表示で1円単位・桁区切り・負号を失わない', () => {
  assert.equal(formatManYen(1), '0.0001万円');
  assert.equal(formatManYen(12345678), '1,234.5678万円');
  assert.equal(formatManYen(-2000001), '-200.0001万円');
  assert.equal(formatManYen(0), '0万円');
  assert.equal(formatManYen(12000000), '1,200万円');
  assert.throws(() => formatManYen(0.1), TypeError);
});
