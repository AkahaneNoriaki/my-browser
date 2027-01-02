'use strict';

// 実際にアプリを開いて、ひととおり操作する。GitHubのWindows、Mac、Linuxで動かす。
//   node e2e/app.js [できあがったアプリの実行ファイル]
// 省略すると、このフォルダのコードをそのまま開く。画面に窓が開くので、手元で動かすときは注意。
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const { _electron } = require('playwright-core');
const { openMouse } = require('./mouse');

const root = path.join(__dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'my-browser-e2e-'));
const memoFile = path.join(folder, 'disk', 'メモ.txt');
const shots = path.join(root, 'dist', 'screenshots');
const isMac = process.platform === 'darwin';
// 登録して開き、窓を映してみるアプリ。Macは窓を選ぶ画面がOSのものなので、映すところは試さない。
const SAMPLE = {
  win32: { file: 'C:\\Windows\\System32\\charmap.exe', window: /character map/i, stop: ['taskkill', ['/f', '/im', 'charmap.exe']] },
  linux: { file: '/usr/bin/xclock', window: /xclock/, stop: ['pkill', ['xclock']] },
}[process.platform];

let app;
let running; // アプリのプロセス
let ui;
const problems = [];

async function until(read, what) {
  for (let i = 0; i < 150; i++) {
    const value = await read();
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`待っても起きませんでした: ${what}`);
}

async function open() {
  app = await _electron.launch({
    executablePath: packaged ?? require('electron'),
    colorScheme: null, // 省略すると、明るい表示に固定されてしまう
    chromiumSandbox: process.getuid?.() !== 0, // サイトを隔離する仕組み。管理者(root)で動かすときだけは使えない
    args: [`--user-data-dir=${path.join(folder, 'data')}`, ...(packaged ? [] : [root])],
  });
  running = app.process();
  ui = await until(() => app.windows().find((page) => page.url().endsWith('index.html')), '画面が開く');
  ui.on('pageerror', (error) => problems.push(String(error)));
  await ui.locator('#widgets button').first().waitFor();
  await app.evaluate(({ BrowserWindow, screen }) => {
    const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
    BrowserWindow.getAllWindows()[0].setBounds({ x, y, width: Math.min(width, 1400), height: Math.min(height, 900) });
  });
  await sleep(500);
}

async function close() {
  const exited = new Promise((resolve) => running.once('exit', resolve));
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => {});
  const ended = await Promise.race([exited.then(() => true), sleep(10000, false)]);
  assert(ended, '窓を閉じたのに、アプリが終わらない');
}

const sites = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children
  .filter((view) => view.webContents?.getURL().startsWith('http'))
  .map((view) => ({ path: new URL(view.webContents.getURL()).pathname, visible: view.getVisible(), bounds: view.getBounds() })));
const page = (name) => until(() => app.windows().find((p) => p.url().endsWith(name)), `${name} が開く`);
const rects = () => ui.evaluate(() => [...document.querySelectorAll('.tile')].map((tile) => ['x', 'y', 'w', 'h'].map((key) => Number(tile.style.getPropertyValue(`--${key}`)))));
const addWidget = (name) => ui.locator('#widgets button', { hasText: name }).click();

async function shot(name) {
  if (isMac) return; // Macでは画面を撮る許可がいる
  const data = await app.evaluate(async ({ desktopCapturer }) => {
    const [screen] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1440, height: 940 } });
    return screen.thumbnail.toPNG().toString('base64');
  });
  fs.mkdirSync(shots, { recursive: true });
  fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(data, 'base64'));
}

const steps = {
  async サイトを並べて使える(base) {
    for (const name of ['a', 'b']) {
      await ui.fill('#add-input', `${base}/${name}`);
      await ui.press('#add-input', 'Enter');
      await page(`/${name}`);
    }
    const a = await page('/a');
    await a.click('input');
    await a.keyboard.insertText('こんにちは');
    assert.equal(await a.inputValue('input'), 'こんにちは');
    await a.mouse.wheel(0, 400);
    await until(() => a.evaluate(() => scrollY > 0), 'スクロール');
    assert.equal(await a.evaluate(() => typeof window.browser + typeof require), 'undefinedundefined');
    const views = await sites();
    assert.equal(views.length, 2);
    assert(views.every((view) => view.visible && view.bounds.width > 200 && view.bounds.height > 200));
  },

  async 閉じると終わり開き直せる() {
    await close();
    await open();
    await page('/a');
    await page('/b');
  },

  async 部品を置ける() {
    await app.evaluate(({ net }) => {
      const day = (offset) => new Date(Date.now() + 9 * 36e5 + offset * 864e5).toISOString().slice(0, 10);
      const at = (offset, hour) => `${day(offset)}T${hour}:00:00+09:00`;
      const area = (code, name, values) => [{ area: { code, name }, ...values }];
      const forecast = [{ reportDatetime: at(0, '00'), timeSeries: [
        { timeDefines: [at(0, '00'), at(1, '00')], areas: area('200030', '南部', { weathers: ['くもり　時々　雪', '晴れ'] }) },
        { timeDefines: [at(0, '12'), at(1, '00')], areas: area('200030', '南部', { pops: ['50', '20'] }) },
        { timeDefines: [at(1, '00'), at(1, '09')], areas: area('48767', '飯田', { temps: ['-3', '8'] }) },
      ] }];
      const places = { 200000: [{ class10: '200030', amedas: ['48767'] }] };
      net.fetch = async (url) => ({ ok: true, json: async () => (url.includes('const') ? places : forecast) });
    });
    for (const name of ['時計', 'メモ', '天気']) await addWidget(name);
    assert.match(await ui.locator('.clock').innerText(), /\d+年\d+月\d+日/);
    const clock = ui.locator('.tile', { has: ui.locator('.clock, .clock-settings') });
    await clock.locator('.tools button').click();
    for (const name of ['ニューヨーク', 'ロンドン']) await ui.locator('.clock-choices button', { hasText: name }).click();
    await clock.locator('.tools button').click();
    assert.match(await clock.locator('.clock').innerText(), /ニューヨーク\s+\d+:\d\d .*時間/);
    const angle = () => clock.locator('.second-hand').first().getAttribute('transform');
    const first = await angle();
    await until(async () => await angle() !== first, '秒針が進む');
    await ui.locator('.memo').click();
    await ui.keyboard.insertText('買い物\n牛乳');
    await ui.locator('.weather-list button', { hasText: '長野県' }).click();
    await ui.locator('.weather-list button', { hasText: '飯田' }).click();
    await ui.locator('.weather-day').first().waitFor();
    assert.match(await ui.locator('.weather').innerText(), /くもり 時々 雪/);
    await shot('1-widgets');
  },

  // 時計を、サイトの上を通って画面の反対側へ動かす。
  async マウスで自由に配置できる() {
    const clock = ui.locator('.tile', { has: ui.locator('.clock') });
    const before = await rects();
    const from = await clock.locator('.grip').boundingBox();
    const size = await ui.evaluate(() => [innerWidth, innerHeight]);
    const start = [from.x + from.width / 2, from.y + from.height / 2];
    const goal = [start[0] > size[0] / 2 ? 30 : size[0] - 60, size[1] * 0.6];
    const path = Array.from({ length: 10 }, (_, i) => start.map((value, axis) => value + ((goal[axis] - value) * (i + 1)) / 10));
    const hidden = async () => assert((await sites()).every((view) => !view.visible), '動かしている間はサイトを隠す');

    if (isMac) {
      await ui.mouse.move(...start);
      await ui.mouse.down();
      for (const point of path) await ui.mouse.move(...point);
      await hidden();
      await ui.mouse.up();
    } else {
      const { x, y, scale } = await app.evaluate(({ BrowserWindow, screen }) => {
        const bounds = BrowserWindow.getAllWindows()[0].getContentBounds();
        return { ...bounds, scale: screen.getPrimaryDisplay().scaleFactor };
      });
      const mouse = openMouse();
      const move = async (point) => {
        await mouse.send('move', Math.round((x + point[0]) * scale), Math.round((y + point[1]) * scale));
        await sleep(50);
      };
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].moveTop());
      await move(start);
      await mouse.send('down');
      for (const point of path) await move(point);
      await hidden();
      await shot('2-dragging');
      await mouse.send('up');
      mouse.close();
    }
    await until(async () => (await sites()).every((view) => view.visible), '放すとサイトが戻る');
    const after = await rects();
    assert.notDeepEqual(after[2], before[2]);
    await shot('3-moved');
    await ui.click('#undo');
    await until(async () => JSON.stringify(await rects()) === JSON.stringify(before), '配置を戻す');
  },

  async ダークモードにすると対応したサイトも暗くなる() {
    const site = await page('/a');
    const isDark = (target) => target.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
    const before = await isDark(ui);
    assert.equal(await isDark(site), before);
    if (before) await ui.click('#theme');
    await ui.click('#theme');
    await until(async () => await isDark(ui) && await isDark(site), '暗くなる');
    await until(async () => await ui.textContent('#theme') === '☀ 明るくする', 'ボタンの表示が変わる');
    await sleep(500);
    await shot('4-dark');
  },

  async メモを選んだファイルに保存できる() {
    const memo = ui.locator('.memo');
    const note = ui.locator('.memo-note');
    const press = (text) => note.locator('button', { hasText: text }).click();
    const inFile = (text) => until(() => fs.existsSync(memoFile) && fs.readFileSync(memoFile, 'utf8') === text, `ファイルの中身が「${text}」になる`);
    fs.mkdirSync(path.dirname(memoFile));
    await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }); }, memoFile);
    await ui.locator('.memo-place').click();
    await press('新しいファイルに保存する');
    await inFile('買い物\n牛乳');
    await memo.click();
    await ui.keyboard.press('ControlOrMeta+End');
    await ui.keyboard.insertText('\n卵');
    await inFile('買い物\n牛乳\n卵');

    fs.writeFileSync(memoFile, '買い物\nパン'); // ほかのアプリで書き換えた
    await ui.evaluate(() => window.dispatchEvent(new Event('focus')));
    await until(async () => await memo.inputValue() === '買い物\nパン', 'ファイルの内容を取り込む');

    const away = `${path.dirname(memoFile)}-away`; // ディスクが外れた
    fs.renameSync(path.dirname(memoFile), away);
    await ui.keyboard.press('ControlOrMeta+End');
    await ui.keyboard.insertText('と米');
    await note.getByText('保存先のフォルダが見つかりません').waitFor();
    fs.writeFileSync(path.join(away, path.basename(memoFile)), '別の場所で書いた');
    fs.renameSync(away, path.dirname(memoFile));
    await press('今すぐ試す');
    await note.getByText('書き換えられています').waitFor();
    await shot('5-memo-conflict');
    assert.equal(fs.readFileSync(memoFile, 'utf8'), '別の場所で書いた');
    await press('両方をつなげて残す');
    await until(async () => !await note.isVisible(), '知らせが消える');
    await inFile(await memo.inputValue());
    assert.match(await memo.inputValue(), /別の場所で書いた[^]*買い物\nパンと米/);
    const remove = ui.locator('.tile', { has: memo }).locator('.remove');
    await remove.click();
    assert.equal(await remove.textContent(), '外す(ファイルは残る)');
    await memo.click();
  },

  async アプリを登録して開ける() {
    if (!SAMPLE) return;
    await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, SAMPLE.file);
    await ui.click('#add-app');
    await ui.locator('.app .open').click();
    await until(() => app.evaluate(async ({ desktopCapturer }, pattern) => {
      const windows = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } });
      return windows.some((w) => new RegExp(pattern, 'i').test(w.name));
    }, SAMPLE.window.source), `${SAMPLE.file} の窓が開く`);
    assert.equal(await ui.textContent('#message'), '');
    if (process.platform === 'win32') assert(await ui.locator('.app img').evaluate((image) => !image.hidden && image.naturalWidth > 0), 'アイコンが出る');
  },

  async アプリの窓をブラウザ内に表示できる() {
    if (!SAMPLE) return;
    await ui.locator('.app .mirror').click();
    const tile = ui.locator('.tile.window');
    await tile.locator('.choices button', { hasText: SAMPLE.window }).click();
    await until(() => tile.locator('video').evaluate((video) => !video.hidden && video.videoWidth > 0), '窓の映像が出る');
    await sleep(1000);
    // 真っ黒な映像でないか、色の種類を数える。
    const colors = await tile.locator('video').evaluate((video) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
      const context = canvas.getContext('2d');
      context.drawImage(video, 0, 0);
      return new Set(new Uint32Array(context.getImageData(0, 0, canvas.width, canvas.height).data.buffer)).size;
    });
    assert(colors > 3, `映像の色が${colors}種類しかない`);
    await shot('6-mirror');
    await tile.locator('[data-action=remove]').click();
  },

  async 閉じて開き直しても残る() {
    const before = await rects();
    await ui.locator('.memo').fill('最後に書いた');
    await close(); // 書いた直後に閉じても、ファイルまで保存される
    assert.equal(fs.readFileSync(memoFile, 'utf8'), '最後に書いた');
    await open();
    await until(async () => (await rects()).length === before.length, '枠が戻る');
    assert.deepEqual(await rects(), before);
    assert.equal(await ui.locator('.memo').inputValue(), '最後に書いた');
    assert.match(await ui.locator('.weather').innerText(), /飯田|予報/);
    assert.equal(await ui.locator('.face').count(), 3);
    assert.equal(await ui.textContent('#theme'), '☀ 明るくする');
    await page('/a');
    await page('/b');
    await close();
  },
};

(async () => {
  const server = http.createServer((request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end(`<title>${request.url}</title><style>:root { color-scheme: light dark }</style><body style="height:3000px;background:light-dark(#cde,#234)"><h1>${request.url}</h1><input>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await open();
    for (const [name, step] of Object.entries(steps)) {
      await step(`http://127.0.0.1:${server.address().port}`);
      console.log(`${name.startsWith('アプリ') && !SAMPLE ? '省略' : 'OK  '} ${name}`);
    }
    assert.deepEqual(problems, []);
  } catch (error) {
    console.error(error);
    await shot('failed').catch(() => {});
    process.exitCode = 1;
  } finally {
    running?.kill();
    if (SAMPLE) spawnSync(...SAMPLE.stop, { stdio: 'ignore' });
    process.exit(); // 失敗したときに、残ったつながりで待ち続けないようにする
  }
})();
