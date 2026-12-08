// 税額の計算（ブラウザと Node のテストの両方から使う）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TaxCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ROUND = { floor: Math.floor, round: Math.round, ceil: Math.ceil };

  /** 全角数字・カンマ・円記号まじりの入力を数値に。不正なら NaN */
  function parseAmount(input) {
    var s = String(input == null ? '' : input)
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); })
      .replace(/[．]/g, '.')
      .replace(/[,，¥￥円\s]/g, '');
    if (s === '' || !/^\d+(\.\d+)?$/.test(s)) return NaN;
    return Number(s);
  }

  function yen(n) {
    return '¥' + Math.round(n).toLocaleString('ja-JP');
  }

  /** 報酬・料金等の源泉徴収税額（所得税＋復興特別所得税）。1円未満切り捨て */
  function withholding(base) {
    if (!(base > 0)) return 0;
    if (base <= 1000000) return Math.floor((base * 1021) / 10000);
    return Math.floor(((base - 1000000) * 2042) / 10000) + 102100;
  }

  /**
   * 報酬額から、消費税・源泉徴収税額・手取りを計算する
   * @param net 税抜の報酬額
   * @param rate 消費税率（10 / 8 / 0）
   * @param whOnGross true なら税込額を源泉徴収の対象にする
   */
  function fromNet(net, rate, whOnGross) {
    var tax = Math.floor((net * rate) / 100);
    var gross = net + tax;
    var wh = withholding(whOnGross ? gross : net);
    return { net: net, tax: tax, gross: gross, withholding: wh, payable: gross - wh };
  }

  /** 税込の金額から税抜を求める（消費税は切り捨て） */
  function netFromGross(gross, rate) {
    return gross - Math.floor((gross * rate) / (100 + rate));
  }

  /**
   * 手取り（差引支払額）から、必要な税抜の報酬額を逆算する。
   * ちょうどになる額が無いときは、手取りが目標以上になる最小の額を返す（exact=false）
   */
  function fromPayable(target, rate, whOnGross) {
    var lo = 0;
    var hi = Math.max(1, Math.ceil(target * 2));
    while (fromNet(hi, rate, whOnGross).payable < target) hi *= 2;
    while (lo < hi) {
      var mid = Math.floor((lo + hi) / 2);
      if (fromNet(mid, rate, whOnGross).payable >= target) hi = mid;
      else lo = mid + 1;
    }
    var r = fromNet(lo, rate, whOnGross);
    r.exact = r.payable === target;
    return r;
  }

  /**
   * インボイスの消費税額。税率ごとに合計してから端数処理を1回だけ行う。
   * @param lines [{ amount, rate }]
   * @param inclusive true なら金額は税込
   * @param rounding 'floor' | 'round' | 'ceil'
   * 戻り値の perLineTax は「行ごとに端数処理した場合」の参考値（インボイスの税額としては認められない方法）
   */
  function invoiceTax(lines, inclusive, rounding) {
    var f = ROUND[rounding] || Math.floor;
    var taxOf = function (amount, rate) {
      return inclusive ? f((amount * rate) / (100 + rate)) : f((amount * rate) / 100);
    };
    var byRate = {};
    var perLineTax = 0;
    lines.forEach(function (l) {
      if (!(l.amount > 0)) return;
      byRate[l.rate] = (byRate[l.rate] || 0) + l.amount;
      perLineTax += taxOf(l.amount, l.rate);
    });
    var rows = Object.keys(byRate)
      .map(Number)
      .sort(function (a, b) { return b - a; })
      .map(function (rate) {
        var sum = byRate[rate];
        var tax = taxOf(sum, rate);
        return { rate: rate, net: inclusive ? sum - tax : sum, tax: tax, gross: inclusive ? sum : sum + tax };
      });
    var total = rows.reduce(function (a, r) { return { net: a.net + r.net, tax: a.tax + r.tax, gross: a.gross + r.gross }; }, { net: 0, tax: 0, gross: 0 });
    return { rows: rows, total: total, perLineTax: perLineTax };
  }

  /** 家事按分の割合（%・整数）。part ÷ whole を四捨五入。計算できなければ NaN、100% を超えたら 100 */
  function ratioOf(part, whole) {
    if (!(whole > 0) || !(part >= 0)) return NaN;
    return Math.min(100, Math.round((part / whole) * 100));
  }

  /** 家事按分。items: [{ monthly: 月額, ratio: 仕事で使う割合(%) }]。仕事の分は1円未満切り捨て */
  function anbun(items) {
    var rows = items.map(function (it) {
      var ok = it.monthly > 0 && it.ratio >= 0 && it.ratio <= 100;
      var annual = ok ? Math.floor(it.monthly) * 12 : 0;
      var business = ok ? Math.floor((annual * it.ratio) / 100) : 0;
      return { ok: ok, annual: annual, business: business, personal: annual - business, monthlyBusiness: ok ? Math.floor((Math.floor(it.monthly) * it.ratio) / 100) : 0 };
    });
    var total = rows.reduce(function (a, r) { return { annual: a.annual + r.annual, business: a.business + r.business, personal: a.personal + r.personal }; }, { annual: 0, business: 0, personal: 0 });
    return { rows: rows, total: total };
  }

  return { ratioOf: ratioOf, anbun: anbun, parseAmount: parseAmount, yen: yen, withholding: withholding, fromNet: fromNet, netFromGross: netFromGross, fromPayable: fromPayable, invoiceTax: invoiceTax };
});
