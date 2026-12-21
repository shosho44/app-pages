// 公開ページを実ブラウザで開いて、計算ツールの動作を確かめる
// 使い方: node tests/pages.e2e.mjs [スクリーンショットの保存先]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';

const { chromium } = createRequire(new URL('../../sakutto-invoice/package.json', import.meta.url))('playwright-core');
const ROOT = new URL('../', import.meta.url).pathname;
const OUT = process.argv[2];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.xml': 'application/xml' };

// 公開先と同じ置き場所で配信する（独自ドメインに移したら、空にする。scripts/pages-domain.mjs が書き換える）
const PREFIX = '';
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith(PREFIX + '/')) return res.writeHead(404).end();
  path = join(ROOT, path.slice(PREFIX.length + 1));
  try {
    if ((await stat(path)).isDirectory()) path = join(path, 'index.html');
    res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' }).end(await readFile(path));
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(0);
const base = `http://localhost:${server.address().port}${PREFIX}`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP' })).newPage();
// 訪問数の計測（Cloudflare）は、試験では取りに行かない。試験の訪問を数に入れないためと、localhost からの送信が CORS で断られて、エラーとして出るため（2026-12-21）
await page.route(/cloudflareinsights\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' })); // 中身の無い返事を返す（止めるだけだと、読み込みの失敗がエラーとして出る）
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
const text = (id) => page.locator(`#${id}`).innerText();
const eq = async (id, want) => {
  const got = await text(id);
  if (got !== want) throw new Error(`#${id}: ${got} （期待: ${want}）`);
};
const shot = (name) => (OUT ? page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true }) : null);
const step = (m) => console.log('✓', m);

// 一覧
await page.goto(`${base}/tools/`);
await page.getByText('請求書と経費に使える無料ツール').first().waitFor();
await page.getByText('App Store で近日公開').waitFor();
await shot('tools-index');
step('一覧ページとアプリの案内が出る');

// 源泉徴収
await page.getByRole('link', { name: /源泉徴収税の計算ツール/ }).click();
await eq('rWh', '-¥10,210');
await eq('rPay', '¥99,790');
if (OUT) await page.screenshot({ path: join(OUT, 'top-gensen.png') });
step('源泉徴収: 税抜10万円 → 源泉 10,210円・手取り 99,790円');
await page.getByRole('button', { name: '税込の金額' }).click();
await eq('rWh', '-¥11,231');
step('源泉徴収: 税込を対象にすると 11,231円');
await page.getByRole('button', { name: '税抜の報酬額' }).click();
await page.locator('#amount').fill('1,500,000');
await page.getByRole('button', { name: 'なし' }).click();
await eq('rWh', '-¥204,200');
step('源泉徴収: 150万円 → 204,200円（100万円超の式）');
await page.getByRole('button', { name: '10%', exact: true }).click();
await page.getByRole('button', { name: '手取りから逆算' }).click();
await page.locator('#amount').fill('99790');
await eq('rNet', '¥100,000');
if (await page.locator('#kindField').isVisible()) throw new Error('逆算のときは税抜・税込の選択を隠す');
step('源泉徴収: 手取り 99,790円 → 報酬 10万円（逆算）');
await page.locator('#amount').fill('100009');
await page.locator('#warn:not([hidden])').waitFor();
if (!(await text('warn')).includes('ちょうど')) throw new Error('端数の注意が出ない');
await page.locator('#amount').fill('あいう');
await eq('rPay', '—');
await page.locator('#amount').fill('100000');
await page.getByRole('button', { name: '報酬額から計算' }).click();
await shot('tools-gensen');
step('源泉徴収: 端数の注意と、不正な入力の扱い');

// インボイスの消費税
await page.goto(`${base}/tools/invoice-tax/`);
await eq('total', '¥1,516'); // 10%: 980+98 ／ 8%: 406+32
await page.locator('#diff:not([hidden])').waitFor();
if (!(await text('diff')).includes('¥129')) throw new Error('行ごとの端数処理との差が出ない');
step('消費税: 初期表示の合計と、行ごとの端数処理との差');
await page.getByRole('button', { name: '税込で入力' }).click();
await page.locator('.line input').nth(0).fill('11000');
await page.locator('.line input').nth(1).fill('1080');
await page.locator('.line .del').nth(2).click();
await page.getByText('¥10,000').waitFor();
await eq('total', '¥12,080');
await page.getByRole('button', { name: '＋ 行を追加' }).click();
if ((await page.locator('.line').count()) !== 3) throw new Error('行を追加できない');
await shot('tools-invoice-tax');
step('消費税: 税込入力・行の追加と削除');

// 書き方
await page.goto(`${base}/tools/seikyusho-kakikata/`);
await page.getByText('インボイスに必要な6つの記載事項').waitFor();
await shot('tools-kakikata');
for (const href of ['../invoice-tax/', '../gensen/', '../']) {
  const res = await page.request.get(new URL(href, page.url()).href);
  if (!res.ok()) throw new Error(`リンク切れ: ${href}`);
}
step('書き方ページと内部リンク');

// 家事按分
await page.goto(`${base}/tools/kaji-anbun/`);
await eq('tAll', '¥1,128,000');
await eq('tBiz', '¥299,040'); // 家賃 240,000 ＋ 電気 23,040 ＋ 通信 36,000
await eq('tPriv', '¥828,960');
if (!(await text('memo')).includes('10㎡ ÷ 家全体 40㎡ ＝ 25%')) throw new Error('根拠のメモが出ない');
await page.getByText('毎月の按分を、記録するだけで自動に。').waitFor();
step('家事按分: 初期表示の合計・根拠のメモ・帳簿アプリの案内');
await page.locator('#monthly0').fill('100,000');
await eq('tBiz', '¥359,040');
if (!(await page.locator('#monthly0').evaluate((e) => e === document.activeElement))) throw new Error('入力中にカーソルが外れる');
await page.locator('#a0').fill('50');
if (!(await text('out0')).includes('全体以下')) throw new Error('全体を超えたときの案内が出ない');
await page.locator('#a0').fill('10');
await page.getByRole('button', { name: '＋ 費用を追加' }).click();
await page.locator('.exp').nth(3).getByLabel('費用の名前').fill('車');
await page.locator('#monthly3').fill('15000');
await page.locator('.exp').nth(3).getByRole('button', { name: '走行距離' }).click();
await page.locator('#a3').fill('300');
await page.locator('#b3').fill('1000');
await eq('tBiz', '¥413,040');
await page.locator('.exp').nth(3).getByRole('button', { name: '削除' }).click();
await eq('tBiz', '¥359,040');
await shot('tools-kaji-anbun');
step('家事按分: 金額の変更・費用の追加と削除・走行距離');

// 減価償却
await page.goto(`${base}/tools/genka-shokyaku/`);
await page.locator('#year').selectOption('2026');
await page.locator('#month').selectOption('5');
if (!(await text('verdict')).includes('全額を経費にできます')) throw new Error('25万円・青色・2026年5月は特例で全額');
if ((await page.locator('.opt').count()) !== 2) throw new Error('特例と通常の2つが出るはず');
await page.getByRole('button', { name: '白色申告' }).click();
if (!(await text('options')).includes('¥41,666')) throw new Error('白色: 25万円×0.250×8か月/12 = 41,666円');
if (!(await text('warn')).includes('青色申告なら')) throw new Error('青色なら全額にできる案内が出ない');
step('減価償却: 25万円のパソコン。青色は特例で全額、白色は月割りで 41,666円');
await page.getByRole('button', { name: '青色申告' }).click();
await page.locator('#cost').fill('350,000');
if ((await page.locator('.opt').count()) !== 2) throw new Error('2026年5月の35万円は特例の対象');
await page.locator('#month').selectOption('3');
if ((await page.locator('.opt').count()) !== 1) throw new Error('2026年3月の35万円は特例の対象外');
if (!(await text('warn')).includes('30万円未満')) throw new Error('取得時期の案内が出ない');
step('減価償却: 35万円は、2026年4月以後だけ特例の対象');
await page.locator('#cost').fill('450000');
await page.locator('#month').selectOption('7');
await page.locator('#ratio').fill('80');
if ((await page.locator('#sched tr').count()) !== 5) throw new Error('45万円・4年・7月からは5年にまたがる');
if (!(await page.locator('#sched tr').first().innerText()).includes('¥45,000')) throw new Error('最初の年の経費は 56,250円 × 80% = 45,000円');
if (!(await page.locator('#sched tr').last().innerText()).includes('¥1')) throw new Error('最後に1円を残す');
await page.locator('#asset').selectOption({ label: '耐用年数を自分で入力する' });
await page.locator('#life').fill('1');
if (!(await text('verdict')).includes('2〜100')) throw new Error('耐用年数の入力の案内が出ない');
await page.locator('#life').fill('10');
await page.locator('#cost').fill('80000');
if (!(await text('verdict')).includes('全額を経費にできます')) throw new Error('10万円未満は全額');
await page.locator('#cost').fill('450000');
await shot('tools-genka-shokyaku');
step('減価償却: 月割り・仕事の割合・1円を残す・耐用年数の入力・10万円未満');

// 請求書・領収書の作成
await page.goto(`${base}/tools/seikyusho-sakusei/`);
await page.getByRole('button', { name: '印刷・PDFに保存' }).click();
if (!(await text('warn')).includes('宛先')) throw new Error('足りない項目の案内が出ない');
await page.locator('#to').fill('株式会社サンプル');
await page.locator('#from').fill('山田デザイン事務所');
await page.locator('#reg').fill('T123');
if (!(await text('regHint')).includes('3 桁')) throw new Error('登録番号の桁数の案内が出ない');
await page.locator('#reg').fill('T1234567890123');
await page.getByLabel('品目 1').fill('ロゴデザイン');
await page.getByLabel('単価 1').fill('100,000');
if (!(await page.getByLabel('単価 1').evaluate((e) => e === document.activeElement))) throw new Error('入力中にカーソルが外れる');
await page.getByRole('button', { name: '＋ 行を追加' }).click();
await page.getByLabel('品目 2').fill('お茶');
await page.getByLabel('数量 2').fill('3');
await page.getByLabel('単価 2').fill('333');
await page.getByLabel('税率 2').selectOption('8');
let sheet = await text('sheet');
for (const want of ['請 求 書'.replace(/ /g, ''), '株式会社サンプル 御中', '登録番号: T1234567890123', '10%対象 ¥100,000 の消費税', '¥10,000', '8%対象 ¥999 の消費税', '¥79', '¥111,078', 'お茶 ※', '※ は軽減税率（8%）の対象']) {
  if (!sheet.includes(want)) throw new Error(`請求書に「${want}」が無い:\n${sheet}`);
}
step('請求書の作成: 登録番号・税率ごとの消費税（10%と8%）・合計');
await page.locator('#wh').check();
sheet = await text('sheet');
if (!sheet.includes('−¥10,311') || !sheet.includes('¥100,767')) throw new Error(`源泉徴収（100,999円 × 10.21% = 10,311円）と差引が違う:\n${sheet}`);
step('請求書の作成: 源泉徴収と差引ご請求額');
await page.getByRole('button', { name: '領収書', exact: true }).click();
sheet = await text('sheet');
if (!sheet.includes('正に領収いたしました') || sheet.includes('源泉徴収税額')) throw new Error('領収書に切り替わらない');
if (await page.locator('#bank').isVisible()) throw new Error('領収書では振込先を隠す');
await shot('tools-seikyusho-sakusei');
await page.getByText('毎月の請求書は、アプリなら1タップ。').waitFor();
step('請求書の作成: 領収書への切り替えと、アプリの案内');
await page.getByRole('button', { name: '納品書', exact: true }).click();
if (!(await text('sheet')).includes('納品いたします')) throw new Error('納品書に切り替わらない');
step('請求書の作成: 納品書');

// 調べたこと（レビューの分類）
await page.goto(`${base}/research/chobo-app-reviews/`);
await page.getByRole('heading', { name: '褒められている点' }).waitFor();
await page.getByText('この結果をもとに作った、記録のアプリです。').waitFor();
await shot('research-chobo-app-reviews');
step('レビューの分類のページ');
await page.getByRole('link', { name: '副業・個人事業主の帳簿アプリの選び方' }).click();
await page.getByRole('heading', { name: '確かめる8つの点' }).waitFor();
await shot('research-chobo-app-erabikata');
step('選び方のページ');

// トップ
await page.goto(`${base}/`);
await page.getByRole('heading', { name: 'サクッとアプリ', exact: true }).waitFor();
await page.getByRole('link', { name: /ツールの一覧/ }).click();
await page.getByRole('heading', { name: '請求書と経費に使える無料ツール' }).waitFor();
await shot('top');
step('トップのページ');

// 副業の確定申告の判定と税金
await page.goto(`${base}/tools/fukugyo-zeikin/`);
await eq('rProfit', '¥450,000');
await eq('rIncome', '-¥45,945');
await eq('rResident', '-¥45,000');
await eq('rLeft', '¥359,055');
if (!(await text('verdict')).includes('確定申告が必要です')) throw new Error('20万円を超えたときの判定が出ない');
await page.locator('#cost').fill('450,000');
if (!(await text('verdict')).includes('20万円以下')) throw new Error('20万円以下の判定が出ない');
if (!(await text('verdict')).includes('あと ¥50,000')) throw new Error('20万円までの残りが出ない');
await page.getByRole('button', { name: /680〜1,100万円/ }).click();
await eq('rIncome', '-¥30,630');
await page.locator('#sales').fill('あいう');
await eq('rLeft', '—');
await page.locator('#sales').fill('600000');
await shot('tools-fukugyo-zeikin');
await page.getByText('20万円を超えそうか、いつでも確かめられます。').waitFor();
step('副業の税金: 20万円の判定・税率の切り替え・不正な入力');

// 消費税の特例
await page.goto(`${base}/tools/shohizei-tokurei/`);
await eq('r2', '¥100,000');
await eq('rs', '¥250,000');
if (!(await text('r3')).includes('2027年分から')) throw new Error('2026年分では3割特例が使えない');
await page.getByRole('button', { name: '2027年分' }).click();
await eq('r3', '¥150,000');
if (!(await text('r2')).includes('2026年分で終わり')) throw new Error('2027年分では2割特例が使えない');
if (!(await page.locator('tr.best').innerText()).includes('3割特例')) throw new Error('いちばん少ない方法の印が違う');
await page.locator('#kind').selectOption('90');
await eq('rs', '¥50,000');
if (!(await page.locator('tr.best').innerText()).includes('簡易課税')) throw new Error('卸売では簡易課税がいちばん少ない');
await page.getByRole('button', { name: '2029年分' }).click();
if ((await page.locator('tr.best').count()) !== 0) throw new Error('1つしか無いときは印を付けない');
await page.locator('#sales').fill('12,000,000');
await page.locator('#warn:not([hidden])').waitFor();
await shot('tools-shohizei-tokurei');
step('消費税: 年ごとの特例・事業の種類・いちばん少ない方法');

// サポートページからの導線
await page.goto(`${base}/sakutto-invoice/`);
await page.getByRole('link', { name: '源泉徴収税の計算ツール' }).click();
await page.getByRole('heading', { name: '源泉徴収税の計算ツール' }).waitFor();
step('サポートページからツールへ移動できる');

await browser.close();
server.close();
if (errors.length) {
  console.error('ブラウザのエラー:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('PAGES OK');
