import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const C = createRequire(import.meta.url)('../tools/calc.js');

test('源泉徴収: 国税庁 No.2795 の例（150万円 → 204,200円）', () => {
  assert.equal(C.withholding(1500000), 204200);
});
test('源泉徴収: 国税庁 No.6929 の例（110,000円 → 11,231円 ／ 100,000円 → 10,210円）', () => {
  assert.equal(C.withholding(110000), 11231);
  assert.equal(C.withholding(100000), 10210);
});
test('源泉徴収: 100万円ちょうどは 102,100円、0円以下は 0円', () => {
  assert.equal(C.withholding(1000000), 102100);
  assert.equal(C.withholding(1000001), 102100);
  assert.equal(C.withholding(0), 0);
});
test('報酬額から: 税抜10万円・10%・税抜を源泉の対象', () => {
  assert.deepEqual(C.fromNet(100000, 10, false), { net: 100000, tax: 10000, gross: 110000, withholding: 10210, payable: 99790 });
});
test('報酬額から: 税込額を源泉の対象にすると 11,231円', () => {
  assert.equal(C.fromNet(100000, 10, true).withholding, 11231);
});
test('税込から税抜へ', () => {
  assert.equal(C.netFromGross(110000, 10), 100000);
  assert.equal(C.netFromGross(108000, 8), 100000);
});
test('手取りから逆算: 99,790円 → 税抜10万円', () => {
  const r = C.fromPayable(99790, 10, false);
  assert.equal(r.net, 100000);
  assert.equal(r.exact, true);
});
test('手取りから逆算: 100万円をまたいでも、手取りが目標以上になる最小の額を返す', () => {
  for (const target of [50000, 123456, 1000000, 1500000, 3000000]) {
    for (const [rate, onGross] of [[10, false], [10, true], [0, false]]) {
      const r = C.fromPayable(target, rate, onGross);
      assert.ok(r.payable >= target);
      assert.ok(C.fromNet(r.net - 1, rate, onGross).payable < target);
    }
  }
});
test('インボイス: 端数処理は税率ごとに1回（行ごとではない）', () => {
  const r = C.invoiceTax([{ amount: 15, rate: 10 }, { amount: 15, rate: 10 }, { amount: 15, rate: 10 }], false, 'floor');
  assert.equal(r.total.tax, 4); // floor(45 × 10%) = 4
  assert.equal(r.perLineTax, 3); // floor(1.5) × 3 = 3
});
test('インボイス: 10%と8%の混在・税込入力', () => {
  const r = C.invoiceTax([{ amount: 11000, rate: 10 }, { amount: 1080, rate: 8 }, { amount: 500, rate: 0 }], true, 'floor');
  assert.deepEqual(r.rows.map((x) => [x.rate, x.net, x.tax]), [[10, 10000, 1000], [8, 1000, 80], [0, 500, 0]]);
  assert.deepEqual(r.total, { net: 11500, tax: 1080, gross: 12580 });
});
test('入力のゆらぎ', () => {
  assert.equal(C.parseAmount('１００，０００円'), 100000);
  assert.equal(C.parseAmount('¥1,234'), 1234);
  assert.ok(Number.isNaN(C.parseAmount('abc')));
  assert.ok(Number.isNaN(C.parseAmount('')));
});
