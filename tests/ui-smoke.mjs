// Kiểm thử giao diện web với GitHub API giả lập (không cần token thật, không gọi mạng).
// Chạy: node tests/ui-smoke.mjs [thư-mục-ảnh-chụp]   (cần Playwright + Chromium)
import {createServer} from 'node:http';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shotDir = process.argv[2];

const MIME = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.jpg': 'image/jpeg'};
const server = createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  let file = path.join(ROOT, 'web', p === '/' ? 'index.html' : p);
  if (p.startsWith('/fonts/')) file = path.join(ROOT, 'public', p);
  if (!file.startsWith(ROOT) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, {'Content-Type': MIME[path.extname(file)] || 'application/octet-stream'}).end(readFileSync(file));
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const dispatches = [];
const writes = [];
const run = (id, wf, title, status = 'completed', conclusion = 'success') => ({
  id, run_number: id, path: `.github/workflows/${wf}`, display_title: title, status, conclusion,
  html_url: `https://github.com/o/r/actions/runs/${id}`, created_at: new Date(Date.now() - id * 60000).toISOString(),
});

const browser = await chromium.launch();
const page = await browser.newPage({viewport: {width: 1360, height: 900}});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.route('https://api.github.com/**', async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const p = decodeURIComponent(url.pathname);
  const json = (body, status = 200) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  if (req.headers().authorization !== 'Bearer test-token') return json({message: 'Bad credentials'}, 401);
  if (p === '/repos/o/r') return json({full_name: 'o/r', private: true});
  const m = p.match(/^\/repos\/o\/r\/contents\/(.+)$/);
  if (m) {
    if (req.method() === 'PUT') {
      writes.push({path: m[1], body: JSON.parse(req.postData())});
      return json({content: {sha: 'new'}});
    }
    const f = path.join(ROOT, m[1]);
    if (!existsSync(f)) return json({message: 'Not Found'}, 404);
    return json({content: readFileSync(f).toString('base64'), sha: 'abc'});
  }
  const d = p.match(/^\/repos\/o\/r\/actions\/workflows\/([^/]+)\/dispatches$/);
  if (d) {
    dispatches.push({workflow: d[1], ...JSON.parse(req.postData())});
    return route.fulfill({status: 204});
  }
  if (p.endsWith('/pipeline.yml/runs')) return json({workflow_runs: [run(3, 'pipeline.yml', 'storyboard · bua-com-cho-nguoi-ve-muon')]});
  if (p.endsWith('/render.yml/runs')) return json({workflow_runs: [run(5, 'render.yml', 'Render preview · bua-com-cho-nguoi-ve-muon', 'in_progress', null)]});
  return json({message: `unmocked ${p}`}, 404);
});

const check = (cond, msg) => {
  if (!cond) throw new Error(`✗ ${msg}`);
  console.log(`✓ ${msg}`);
};

try {
  await page.goto(base);
  await page.click('#btn-settings');
  await page.fill('input[name=owner]', 'o');
  await page.fill('input[name=repo]', 'r');
  await page.fill('input[name=token]', 'test-token');
  await page.click('#btn-test');
  await page.waitForSelector('#settings-status:has-text("Kết nối được o/r")');
  check(true, 'Kết nối GitHub (giả lập) thành công');
  await page.click('#btn-save');

  await page.waitForSelector('#video-list li[data-id]');
  const videos = await page.locator('#video-list li[data-id]').count();
  check(videos >= 1, `Danh sách video: ${videos}`);
  check(await page.locator('#activity li').count() >= 2, 'Hiển thị hoạt động workflow');

  await page.click('#video-list li[data-id="bua-com-cho-nguoi-ve-muon"]');
  await page.waitForSelector('#narration');
  const narr = await page.inputValue('#narration');
  check(narr.includes('mâm cơm dọn sẵn'), 'Hiển thị lời đọc tiếng Việt đủ dấu');
  check((await page.locator('tr[data-i]').count()) === 7, 'Storyboard 7 cảnh');
  check((await page.locator('.asset').count()) === 7, 'Thẻ asset cho 7 cảnh');
  check(await page.locator('#btn-preview').isDisabled(), 'Render preview bị khóa khi chưa duyệt GATE 1');
  check(await page.locator('#btn-final').isDisabled(), 'Render final bị khóa khi chưa duyệt GATE 2');
  const presets = JSON.parse(readFileSync(path.join(ROOT, 'web/styles/presets.json'), 'utf8'));
  check((await page.locator('.style-card').count()) === presets.length, `Bảng chọn style: ${presets.length} preset`);
  check(await page.locator('.style-card.sel input[value=cinematic-doc]').count() === 1, 'Style mặc định được chọn sẵn');
  const brokenThumbs = await page.$$eval('.style-card img', (imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).length);
  check(brokenThumbs === 0, 'Ảnh xem trước style tải được');
  check((await page.locator('.catalog li').count()) >= 90, 'Danh mục thư viện Lemo-Opuscar hiển thị');
  if (shotDir) {
    await page.locator('.styles').scrollIntoViewIfNeeded();
    await page.screenshot({path: path.join(shotDir, 'ui-styles.png'), fullPage: false});
  }
  await page.click('.style-card:has(input[value=newsreel])');
  check(await page.locator('.style-card.sel input[value=newsreel]').count() === 1, 'Chọn style newsreel');
  await page.click('#btn-save-sb');
  await page.waitForTimeout(400);
  const sbWrite = writes.find((w) => w.path.endsWith('.storyboard.json'));
  check(sbWrite && JSON.parse(Buffer.from(sbWrite.body.content, 'base64').toString('utf8')).style === 'newsreel', 'Lưu style vào storyboard.json');
  if (shotDir) await page.screenshot({path: path.join(shotDir, 'ui-detail.png'), fullPage: false});

  // Sửa lời đọc → commit file + gọi workflow storyboard
  await page.fill('#narration', narr.replace('mâm cơm dọn sẵn', 'mâm cơm đã dọn sẵn'));
  await page.click('#btn-save-narr');
  await page.waitForTimeout(500);
  check(writes.some((w) => w.path.endsWith('bua-com-cho-nguoi-ve-muon.narration.md')), 'Lưu lời đọc qua Contents API');
  const saved = writes.find((w) => w.path.endsWith('.narration.md'));
  check(Buffer.from(saved.body.content, 'base64').toString('utf8').includes('mâm cơm đã dọn sẵn'), 'Nội dung UTF-8 được mã hóa đúng');
  check(dispatches.some((d) => d.workflow === 'pipeline.yml' && d.inputs.action === 'storyboard'), 'Gọi pipeline: storyboard');

  // Duyệt GATE 1 qua hộp xác nhận → gọi workflow (người duyệt = tài khoản GitHub)
  if (!(await page.locator('#btn-gate1').isDisabled())) {
    await page.click('#btn-gate1');
    await page.click('#confirm button[value=yes]');
    await page.waitForTimeout(300);
    check(dispatches.some((d) => d.inputs.action === 'approve-gate1'), 'Gọi pipeline: approve-gate1 sau khi xác nhận');
  }

  // Tạo video từ bài viết (nếu có bài chưa có video)
  const postBtn = page.locator('#post-list button[data-post]');
  if (await postBtn.count()) {
    await postBtn.first().click();
    await page.click('#confirm button[value=yes]');
    await page.waitForTimeout(300);
    check(dispatches.some((d) => d.inputs.action === 'prepare'), 'Gọi pipeline: prepare');
  }

  // Nội dung từ repo được escape (không chèn HTML)
  check((await page.locator('#detail script').count()) === 0, 'Không có script chèn từ dữ liệu');
  check(errors.length === 0, `Không có lỗi JavaScript${errors.length ? `: ${errors.join('; ')}` : ''}`);
  console.log(`\nDispatch: ${dispatches.map((d) => `${d.workflow}:${d.inputs.action ?? d.inputs.mode}`).join(', ')}`);
} finally {
  await browser.close();
  server.close();
}
