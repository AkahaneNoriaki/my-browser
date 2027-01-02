'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../src/main/store');

function tempFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-browser-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  return path.join(dir, 'layout.json');
}

test('サイトと配置が次回も残る', (t) => {
  const file = tempFile(t);
  const store = new Store(file);
  const a = store.add('https://a.example/');
  const b = store.add('https://b.example/');
  const rect = { x: 30, y: 5, w: 18, h: 20 };
  store.place(b.id, rect, true);
  store.place(a.id, { x: 40, y: 0, w: 20, h: 20 }, true); // 画面の外には置けない
  store.setUrl(b.id, 'https://c.example/');

  const { board } = new Store(file);
  assert.deepEqual(board.tiles.map((x) => x.url), ['https://a.example/', 'https://c.example/']);
  assert.deepEqual(board.tiles[1].rect, rect);
  assert.deepEqual(board, store.board);
});

test('配置をひとつ前に戻せる', (t) => {
  const store = new Store(tempFile(t));
  const { id } = store.add('https://a.example/');
  assert.equal(store.canUndo, false);
  store.place(id, { x: 0, y: 0, w: 10, h: 10 }, true);
  store.undo();
  assert.deepEqual(store.tile(id).rect, { x: 0, y: 0, w: 48, h: 48 });
  assert.equal(store.canUndo, false);
});

test('自由に置ける前の版の配置と中身を、同じ見た目で引き継ぐ', (t) => {
  const file = tempFile(t);
  const tiles = [
    { id: 'a', type: 'web', url: 'https://a.example/', wide: true },
    { id: 'm', type: 'widget', widget: 'memo', data: { text: '牛乳' }, wide: false, tall: false },
    { id: 'b', type: 'web', url: 'https://b.example/', wide: false },
    { id: 'w', type: 'widget', widget: 'weather', data: { place: { office: '200000' } }, wide: false, tall: false },
  ];
  fs.writeFileSync(file, JSON.stringify({ version: 1, apps: [], boards: [{ id: 'main', name: 'ホーム', columns: 2, tiles }] }));
  const next = new Store(file).board.tiles;
  assert.deepEqual(next.map((x) => x.rect), [
    { x: 0, y: 0, w: 48, h: 24 }, { x: 0, y: 24, w: 24, h: 12 }, { x: 24, y: 24, w: 24, h: 24 }, { x: 0, y: 36, w: 24, h: 12 },
  ]);
  assert.deepEqual(next.map((x) => x.data), tiles.map((x) => x.data));
});

test('外した枠は残らない', (t) => {
  const file = tempFile(t);
  const store = new Store(file);
  store.remove(store.add('https://a.example/').id);
  assert.equal(new Store(file).board.tiles.length, 0);
});

test('壊れた設定は退避して空で始まる', (t) => {
  const file = tempFile(t);
  fs.writeFileSync(file, '{broken');
  assert.equal(new Store(file).board.tiles.length, 0);
  assert.equal(fs.readdirSync(path.dirname(file)).filter((n) => n.includes('.broken-')).length, 1);
});

test('登録したアプリが次回も残り、重複しない', (t) => {
  const file = tempFile(t);
  const store = new Store(file);
  store.addApp({ name: 'A', path: '/Applications/A.app' });
  store.addApp({ name: 'A', path: '/Applications/A.app' });
  store.addApp({ name: 'B', path: '/Applications/B.app' });
  store.removeApp(store.state.apps[1].id);
  assert.deepEqual(new Store(file).state.apps.map((a) => a.name), ['A']);
});

test('アプリ登録ができる前の設定も、そのまま読める', (t) => {
  const file = tempFile(t);
  const store = new Store(file);
  store.add('https://a.example/');
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete old.apps;
  fs.writeFileSync(file, JSON.stringify(old));
  const next = new Store(file);
  assert.equal(next.board.tiles.length, 1);
  assert.deepEqual(next.state.apps, []);
});

test('アプリの窓を映す枠が次回も残る', (t) => {
  const file = tempFile(t);
  const store = new Store(file);
  store.addWindow({ id: 'x', name: 'A', path: '/Applications/A.app' });
  const [tile] = new Store(file).board.tiles;
  assert.equal(tile.type, 'window');
  assert.deepEqual(tile.app, { name: 'A', path: '/Applications/A.app' });
});

test('部品の中身が次回も残る', (t) => {
  const file = tempFile(t);
  const store = new Store(file);
  store.addWidget('memo');
  const { id } = store.board.tiles[0];
  store.setWidgetData(id, { text: '買い物\n牛乳' });
  const [tile] = new Store(file).board.tiles;
  assert.equal(tile.data.text, '買い物\n牛乳');
});

test('明るさの設定が次回も残り、知らない値は受け付けない', (t) => {
  const file = tempFile(t);
  const store = new Store(file);
  assert.equal(store.theme, 'system');
  store.setTheme('dark');
  store.setTheme('pink');
  assert.equal(new Store(file).theme, 'dark');
});
