// 全ページ共通: アプリの案内とフッターを差し込む
(function () {
  'use strict';
  // App Store で公開されたら、ここにアプリのURLを入れる（空の間は「近日公開」と表示する）
  var APP_STORE_URL = '';
  var SUPPORT_URL = '/app-pages/sakutto-invoice/';

  var cta = document.getElementById('cta');
  if (cta) {
    cta.className = 'cta';
    cta.innerHTML =
      '<h2>請求書づくりを、スマホでサクッと。</h2>' +
      '<p>iPhoneアプリ「サクッと請求書」なら、このページの計算を自動で行い、インボイス対応の請求書・見積書・領収書をPDFにできます。アカウント登録は不要。毎月3通まで無料です。</p>' +
      (APP_STORE_URL
        ? '<a class="button" href="' + APP_STORE_URL + '">App Store で見る</a>'
        : '<a class="button" href="' + SUPPORT_URL + '">アプリの紹介を見る</a><span class="soon">App Store で近日公開</span>');
  }

  var foot = document.getElementById('foot');
  if (foot) {
    foot.className = 'site';
    foot.innerHTML =
      '<p>このページの計算結果と説明は、一般的な取り扱いに基づく参考情報です。個別の事情によって結論が変わることがあります。最終的な金額や判断は、国税庁の情報、税務署、または税理士にご確認ください。</p>' +
      '<p><a href="/app-pages/tools/">計算ツール一覧</a> ・ <a href="' + SUPPORT_URL + '">サクッと請求書</a> ・ <a href="' + SUPPORT_URL + 'privacy.html">プライバシーポリシー</a></p>';
  }
})();
