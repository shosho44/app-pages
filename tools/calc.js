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

  /** 定額法の償却率（耐用年数省令 別表第八。2〜100年の全行が「1÷年数を小数第3位に切り上げ」と一致することを確認済み） */
  function straightRate(life) {
    if (!(life >= 2 && life <= 100) || life !== Math.floor(life)) return NaN;
    return Math.ceil(1000 / life) / 1000;
  }

  /** 少額減価償却資産の特例の上限（未満）。2026年4月1日以後の取得は40万円、それより前は30万円 */
  function specialLimit(year, month) {
    return year > 2026 || (year === 2026 && month >= 4) ? 400000 : 300000;
  }

  /**
   * 取得価額から、選べる経費の入れ方を返す。
   * full: その年に全額／lump: 一括償却（3年均等）／special: 少額減価償却資産の特例（青色のみ）／normal: 通常の減価償却
   */
  function assetOptions(cost, year, month, blue) {
    var limit = specialLimit(year, month);
    if (!(cost > 0)) return { limit: limit, options: [] };
    if (cost < 100000) return { limit: limit, options: ['full'] };
    var options = [];
    if (blue && cost < limit) options.push('special');
    if (cost < 200000) options.push('lump');
    options.push('normal');
    return { limit: limit, options: options };
  }

  /**
   * 定額法の償却の表。使い始めた年は月割り（使い始めた月から12月まで）。最後は1円を残す。
   * 各年の償却費は1円未満切り捨て。ratio は仕事で使う割合(%)で、経費は償却費×割合（1円未満切り捨て）
   */
  function depreciation(cost, life, year, month, ratio) {
    var rate = straightRate(life);
    if (!(cost > 1) || !(rate > 0) || !(month >= 1 && month <= 12)) return [];
    // 償却率は千分率の整数で掛ける（0.143 のような小数を掛けると、誤差で1円少なくなる年数がある）
    var permille = Math.round(rate * 1000);
    var book = cost, rows = [], y = year;
    while (book > 1 && rows.length < 120) {
      var months = rows.length === 0 ? 13 - month : 12;
      var amount = Math.min(Math.floor((cost * permille * months) / 12000), book - 1);
      if (amount <= 0) break;
      book -= amount;
      rows.push({ year: y, months: months, amount: amount, expense: Math.floor((amount * ratio) / 100), book: book });
      y += 1;
    }
    return rows;
  }

  /** 一括償却（3年均等）。端数は最後の年に寄せる */
  function lumpSum(cost, year, ratio) {
    var third = Math.floor(cost / 3);
    return [third, third, cost - third * 2].map(function (amount, i) {
      return { year: year + i, months: 12, amount: amount, expense: Math.floor((amount * ratio) / 100), book: cost - third * Math.min(i + 1, 2) - (i === 2 ? cost - third * 2 : 0) };
    });
  }

  /**
   * 会社員の副業の利益にかかる税金の目安。本業の給料に上乗せされる分として、利益 × 税率で計算する。
   * rate は、本業の給料にかかっている所得税の税率（5・10・20・23・33・40・45）。
   * 所得税は復興特別所得税（2.1%）込み。住民税は所得割の 10%。どちらも1円未満切り捨て
   */
  function sideTax(profit, rate) {
    var p = Math.max(0, Math.floor(profit));
    var incomeTax = Math.floor((p * rate * 1021) / 100000);
    var residentTax = Math.floor(p / 10);
    return { profit: p, over: p > 200000, incomeTax: incomeTax, residentTax: residentTax, total: incomeTax + residentTax, left: p - incomeTax - residentTax };
  }

  /** 消費税の特例で納める割合（%）。個人事業者。2割特例は2026年分まで、3割特例は2027・2028年分。使えない年は null */
  function vatSpecialRatio(year) {
    if (year >= 2024 && year <= 2026) return 20;
    if (year === 2027 || year === 2028) return 30;
    return null;
  }

  /**
   * 消費税の納める額の目安。売上はすべて税込・税率10%として計算する。
   * ratio は、売上にかかる消費税のうち納める割合（%）。簡易課税は 100 − みなし仕入率
   * 課税標準額は千円未満切り捨て、国税（7.8%）と地方消費税（国税の22/78）は百円未満切り捨て
   */
  function vat(sales, ratio) {
    if (!(sales >= 0) || !(ratio >= 0 && ratio <= 100)) return null;
    var base = Math.floor((Math.floor(sales) * 100) / 110 / 1000) * 1000;
    var salesTax = Math.floor((base * 78) / 1000);
    var national = Math.floor((salesTax * ratio) / 100 / 100) * 100;
    var local = Math.floor((national * 22) / 78 / 100) * 100;
    return { base: base, salesTax: salesTax, ratio: ratio, national: national, local: local, total: national + local };
  }

  return { sideTax: sideTax, vatSpecialRatio: vatSpecialRatio, vat: vat, straightRate: straightRate, specialLimit: specialLimit, assetOptions: assetOptions, depreciation: depreciation, lumpSum: lumpSum, ratioOf: ratioOf, anbun: anbun, parseAmount: parseAmount, yen: yen, withholding: withholding, fromNet: fromNet, netFromGross: netFromGross, fromPayable: fromPayable, invoiceTax: invoiceTax };
});
