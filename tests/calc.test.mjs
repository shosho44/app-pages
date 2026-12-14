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

test('家事按分: 割合は四捨五入した整数（10㎡ ÷ 40㎡ = 25%、40時間 ÷ 168時間 = 24%）', () => {
  assert.equal(C.ratioOf(10, 40), 25);
  assert.equal(C.ratioOf(40, 168), 24);
  assert.equal(C.ratioOf(50, 40), 100);
  assert.ok(Number.isNaN(C.ratioOf(10, 0)));
  assert.ok(Number.isNaN(C.ratioOf(NaN, 40)));
});
test('家事按分: 月額×12か月に割合を掛け、仕事の分は1円未満切り捨て。合計は足し算と一致する', () => {
  const r = C.anbun([{ monthly: 80000, ratio: 25 }, { monthly: 8000, ratio: 24 }, { monthly: 6000, ratio: 50 }, { monthly: 0, ratio: 50 }, { monthly: 3333, ratio: 33 }]);
  assert.deepEqual(r.rows.map((x) => x.business), [240000, 23040, 36000, 0, 13198]);
  assert.equal(r.rows[3].ok, false);
  assert.equal(r.rows[4].monthlyBusiness, 1099);
  assert.equal(r.total.annual, 960000 + 96000 + 72000 + 39996);
  assert.equal(r.total.business + r.total.personal, r.total.annual);
});

test('減価償却: 定額法の償却率（耐用年数省令 別表第八）', () => {
  const want = { 2: 0.5, 3: 0.334, 4: 0.25, 5: 0.2, 6: 0.167, 7: 0.143, 8: 0.125, 9: 0.112, 10: 0.1, 15: 0.067, 20: 0.05, 22: 0.046 };
  for (const [life, rate] of Object.entries(want)) assert.equal(C.straightRate(Number(life)), rate);
  assert.ok(Number.isNaN(C.straightRate(1)));
  assert.ok(Number.isNaN(C.straightRate(4.5)));
});
test('減価償却: 国税庁 No.2106 の例（100万円・10年 → 9年目まで10万円、10年目は 99,999円で1円残す）', () => {
  const rows = C.depreciation(1000000, 10, 2026, 1, 100);
  assert.equal(rows.length, 10);
  assert.deepEqual(rows.slice(0, 9).map((r) => r.amount), Array(9).fill(100000));
  assert.equal(rows[9].amount, 99999);
  assert.equal(rows[9].book, 1);
});
test('減価償却: 年の途中からは月割り。足りない分は次の年に回り、合計は取得価額−1円', () => {
  // パソコン 45万円・4年・7月から（6か月）・仕事で80%
  const rows = C.depreciation(450000, 4, 2026, 7, 80);
  assert.deepEqual(rows.map((r) => r.amount), [56250, 112500, 112500, 112500, 56249]);
  assert.deepEqual(rows.map((r) => r.months), [6, 12, 12, 12, 12]);
  assert.equal(rows[0].expense, 45000);
  assert.equal(rows.reduce((a, r) => a + r.amount, 0), 449999);
  assert.deepEqual(C.depreciation(0, 4, 2026, 1, 100), []);
});
test('減価償却: 少額の特例は 2026年4月から40万円未満、それより前は30万円未満。青色だけ', () => {
  assert.equal(C.specialLimit(2026, 3), 300000);
  assert.equal(C.specialLimit(2026, 4), 400000);
  assert.deepEqual(C.assetOptions(99999, 2026, 5, false).options, ['full']);
  assert.deepEqual(C.assetOptions(100000, 2026, 5, false).options, ['lump', 'normal']);
  assert.deepEqual(C.assetOptions(150000, 2026, 5, true).options, ['special', 'lump', 'normal']);
  assert.deepEqual(C.assetOptions(350000, 2026, 5, true).options, ['special', 'normal']);
  assert.deepEqual(C.assetOptions(350000, 2026, 3, true).options, ['normal']);
  assert.deepEqual(C.assetOptions(350000, 2026, 5, false).options, ['normal']);
  assert.deepEqual(C.assetOptions(400000, 2026, 5, true).options, ['normal']);
});
test('減価償却: 一括償却は3年で3分の1ずつ。端数は最後の年', () => {
  const rows = C.lumpSum(150000, 2026, 50);
  assert.deepEqual(rows.map((r) => r.amount), [50000, 50000, 50000]);
  assert.deepEqual(C.lumpSum(100000, 2026, 100).map((r) => r.amount), [33333, 33333, 33334]);
  assert.deepEqual(rows.map((r) => r.book), [100000, 50000, 0]);
  assert.equal(rows[0].expense, 25000);
});

test('減価償却: 耐用年数7年でも1円落ちない（100,000円 × 0.143 = 14,300円）', () => {
  assert.equal(C.depreciation(100000, 7, 2026, 1, 100)[0].amount, 14300);
  assert.equal(C.depreciation(1234000, 14, 2026, 1, 100)[0].amount, Math.floor((1234000 * 72) / 1000));
});

test('副業の税金: 利益30万円・税率20% → 所得税61,260円・住民税30,000円（帳簿アプリの計算と同じ）', () => {
  assert.deepEqual(C.sideTax(300000, 20), { profit: 300000, over: true, incomeTax: 61260, residentTax: 30000, total: 91260, left: 208740 });
  assert.equal(C.sideTax(333333, 5).incomeTax, 17016);
});
test('副業の税金: 20万円ちょうどは「超える」に入らない。赤字は 0', () => {
  assert.equal(C.sideTax(200000, 10).over, false);
  assert.equal(C.sideTax(200001, 10).over, true);
  assert.equal(C.sideTax(-50000, 20).total, 0);
});
test('消費税の特例の割合: 2026年分まで2割、2027・2028年分は3割、2029年分からは無い', () => {
  assert.equal(C.vatSpecialRatio(2026), 20);
  assert.equal(C.vatSpecialRatio(2027), 30);
  assert.equal(C.vatSpecialRatio(2028), 30);
  assert.equal(C.vatSpecialRatio(2029), null);
});
test('消費税: 税込550万円 → 2割特例10万円・3割特例15万円・簡易課税（第五種）25万円', () => {
  assert.equal(C.vat(5500000, 20).total, 100000);
  assert.equal(C.vat(5500000, 30).total, 150000);
  assert.equal(C.vat(5500000, 50).total, 250000);
  assert.deepEqual(C.vat(5500000, 30), { base: 5000000, salesTax: 390000, ratio: 30, national: 117000, local: 33000, total: 150000 });
});
