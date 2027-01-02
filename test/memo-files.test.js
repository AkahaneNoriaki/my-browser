'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../src/main/store');
const { MemoFiles } = require('../src/main/memo-files');

function setup(t, text = '') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'my-browser-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const disk = path.join(root, 'ssd');
  fs.mkdirSync(disk);
  const settings = path.join(root, 'layout.json');
  const store = new Store(settings);
  store.addWidget('memo');
  const { id } = store.board.tiles[0];
  const memos = new MemoFiles(store);
  const write = (value) => store.setWidgetData(id, { text: value });
  write(text);
  const file = path.join(disk, 'メモ.txt');
  const read = () => fs.readFileSync(file, 'utf8');
  return { root, disk, settings, store, memos, id, write, file, read, sync: () => memos.sync(id) };
}

test('選んだファイルに、書いたとおりに保存する', async (t) => {
  const { store, memos, id, write, file, read, sync, settings } = setup(t, '牛乳');
  assert.equal((await sync()).status, 'none');
  memos.attach(id, file);
  assert.equal((await sync()).status, 'saved');
  write('牛乳\n卵');
  assert.equal((await sync()).status, 'saved');
  assert.equal(read(), '牛乳\n卵');
  write('');
  await sync();
  assert.equal(read(), ''); // 本人が消したときは、ファイルも空になる
  assert.deepEqual(new Store(settings).board.tiles[0].file, store.tile(id).file);
});

test('すでに内容のあるファイルを選んでも、上書きしない', async (t) => {
  const { memos, id, file, read, sync } = setup(t, '新しいメモ');
  fs.writeFileSync(file, '大事な記録');
  memos.attach(id, file);
  const result = await sync();
  assert.deepEqual([result.status, result.disk, result.first], ['conflict', '大事な記録', true]);
  assert.equal(read(), '大事な記録');
  memos.accept(id, result.mark);
  assert.equal((await sync()).status, 'saved');
  assert.equal(read(), '新しいメモ');
});

test('空のメモで今あるファイルを選ぶと、その内容を取り込む', async (t) => {
  const { memos, id, file, write, read, sync } = setup(t);
  fs.writeFileSync(file, '大事な記録');
  memos.attach(id, file);
  const result = await sync();
  assert.equal(result.status, 'changed');
  write(result.disk);
  assert.equal((await sync()).status, 'saved');
  assert.equal(read(), '大事な記録');
});

test('ディスクが外れている間に書いた分は、つなぎ直すと保存される', async (t) => {
  const { memos, id, file, write, read, sync, disk, root, settings } = setup(t, '1');
  memos.attach(id, file);
  await sync();
  fs.renameSync(disk, path.join(root, 'away'));
  write('1\n2');
  assert.equal((await sync()).status, 'offline');
  assert(!fs.existsSync(disk));
  // 外れたまま終了して開き直しても、内容は残っている
  const store = new Store(settings);
  const again = new MemoFiles(store);
  assert.equal(store.tile(id).data.text, '1\n2');
  assert.equal((await again.sync(id)).status, 'offline');
  fs.renameSync(path.join(root, 'away'), disk);
  assert.equal((await again.sync(id)).status, 'saved');
  assert.equal(read(), '1\n2');
});

test('外れている間に両方が変わっていたら、どちらも消さない', async (t) => {
  const { memos, id, file, write, read, sync, disk, root } = setup(t, '1');
  memos.attach(id, file);
  await sync();
  const away = path.join(root, 'away');
  fs.renameSync(disk, away);
  write('手元で書いた');
  await sync();
  fs.writeFileSync(path.join(away, 'メモ.txt'), '別のパソコンで書いた');
  fs.renameSync(away, disk);
  const result = await sync();
  assert.deepEqual([result.status, result.first], ['conflict', false]);
  assert.equal(read(), '別のパソコンで書いた');
  // 選んでいる間にまた書き換えられたら、上書きせずに選び直してもらう
  fs.writeFileSync(file, 'さらに書いた');
  memos.accept(id, result.mark);
  assert.equal((await sync()).status, 'conflict');
  assert.equal(read(), 'さらに書いた');
});

test('ほかのアプリで書き換えられたら取り込み、空になっていたら確かめる', async (t) => {
  const { memos, id, file, sync } = setup(t, '1');
  memos.attach(id, file);
  await sync();
  fs.writeFileSync(file, '1と追記');
  assert.deepEqual([(await sync()).status, (await sync()).disk], ['changed', '1と追記']);
  fs.writeFileSync(file, '');
  assert.equal((await sync()).status, 'conflict');
});

test('消えたファイルは、頼まれるまで作り直さない', async (t) => {
  const { memos, id, file, read, sync } = setup(t, '1');
  memos.attach(id, file);
  await sync();
  fs.rmSync(file);
  assert.equal((await sync()).status, 'missing');
  assert(!fs.existsSync(file));
  memos.recreate(id);
  assert.equal((await sync()).status, 'saved');
  assert.equal(read(), '1');
});

test('Windowsの改行と先頭の印は、元のまま保つ', async (t) => {
  const { memos, id, file, write, read, sync } = setup(t);
  fs.writeFileSync(file, '\uFEFFa\r\nb');
  memos.attach(id, file);
  const { disk } = await sync();
  assert.equal(disk, 'a\nb');
  write(disk);
  await sync();
  write('a\nb\nc');
  await sync();
  assert.equal(read(), '\uFEFFa\r\nb\r\nc');
});

test('読めない形式のファイルには、手を付けない', async (t) => {
  const { memos, id, file, sync } = setup(t, '1');
  const sjis = Buffer.from([0x83, 0x81, 0x83, 0x82]);
  fs.writeFileSync(file, sjis);
  memos.attach(id, file);
  assert.equal((await sync()).status, 'error');
  assert.deepEqual(fs.readFileSync(file), sjis);
});

test('同じファイルを、2つのメモの保存先にはできない', (t) => {
  const { store, memos, id, file } = setup(t);
  store.addWidget('memo');
  memos.attach(id, file);
  assert.notEqual(memos.attach(store.board.tiles[1].id, file), '');
  assert.equal(store.board.tiles[1].file, undefined);
});
