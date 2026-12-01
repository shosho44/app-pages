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

// GitHub Pages と同じく /app-pages/ 配下で配信する
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith('/app-pages/')) return res.writeHead(404).end();
  path = join(ROOT, path.slice('/app-pages/'.length));
  try {
    if ((await stat(path)).isDirectory()) path = join(path, 'index.html');
    res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' }).end(await readFile(path));
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(0);
const base = `http://localhost:${server.address().port}/app-pages`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP' })).newPage();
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
await page.getByText('請求書づくりに使える無料ツール').first().waitFor();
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
