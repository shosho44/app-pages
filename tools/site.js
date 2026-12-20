// 全ページ共通: アプリの案内とフッターを差し込む
(function () {
  'use strict';
  // App Store で公開されたら、ここにアプリのURLを入れる（空の間は「近日公開」と表示する）
  var APP_STORE_URL = '';
  var SUPPORT_URL = '/sakutto-invoice/';
  var NAME = 'サクッと請求書';
  var HEAD = '請求書づくりを、スマホでサクッと。';
  var BODY = 'iPhoneアプリ「サクッと請求書」なら、このページの計算を自動で行い、インボイス対応の請求書・見積書・領収書をPDFにできます。アカウント登録は不要。毎月3通まで無料です。';
  // 帳簿まわりのページ（<body data-app="chobo">）では、帳簿のアプリを案内する
  if (document.body.getAttribute('data-app') === 'chobo') {
    APP_STORE_URL = '';
    SUPPORT_URL = '/sakutto-chobo/';
    NAME = 'サクッと帳簿';
    HEAD = '毎月の按分を、記録するだけで自動に。';
    BODY = 'iPhoneアプリ「サクッと帳簿」なら、科目ごとに「仕事で使った割合」を一度決めておくだけで、家賃や電気代を記録するたびに仕事の分だけを経費に集計します。確定申告の書類に書き写す画面つき。アカウント登録は不要。毎月30件まで無料です。';
  }
  // ページごとに、案内の見出しと文を変えられる（<body data-cta-head="…" data-cta-body="…">）
  HEAD = document.body.getAttribute('data-cta-head') || HEAD;
  BODY = document.body.getAttribute('data-cta-body') || BODY;

  // どのページから App Store へ進んだかを、App Store Connect の「キャンペーン」で見分ける。
  // CAMPAIGN_PT（プロバイダトークン。App Store Connect のキャンペーンリンクの作成画面に出る pt の値）を入れると、
  // リンクに pt と ct（ページの場所から作る名前。例: tools-gensen）が付く。空のあいだは、何も付けない
  var CAMPAIGN_PT = '';
  if (APP_STORE_URL && CAMPAIGN_PT) {
    var ct = (location.pathname.replace(/^\/+|\/+$/g, '').replace(/[^A-Za-z0-9]+/g, '-') || 'top').slice(0, 40);
    APP_STORE_URL += (APP_STORE_URL.indexOf('?') < 0 ? '?' : '&') + 'pt=' + CAMPAIGN_PT + '&ct=' + ct + '&mt=8';
  }

  var cta = document.getElementById('cta');
  if (cta) {
    cta.className = 'cta';
    cta.innerHTML =
      '<h2>' + HEAD + '</h2>' +
      '<p>' + BODY + '</p>' +
      (APP_STORE_URL
        ? '<a class="button" href="' + APP_STORE_URL + '">App Store で見る</a>'
        : '<a class="button" href="' + SUPPORT_URL + '">アプリの紹介を見る</a><span class="soon">App Store で近日公開</span>');
  }

  var foot = document.getElementById('foot');
  if (foot) {
    foot.className = 'site';
    foot.innerHTML =
      '<p>このページの計算結果と説明は、一般的な取り扱いに基づく参考情報です。個別の事情によって結論が変わることがあります。最終的な金額や判断は、国税庁の情報、税務署、または税理士にご確認ください。</p>' +
      '<p><a href="/tools/">計算ツール一覧</a> ・ <a href="' + SUPPORT_URL + '">' + NAME + '</a> ・ <a href="' + SUPPORT_URL + 'privacy.html">プライバシーポリシー</a></p>';
  }
})();
