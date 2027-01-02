'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { isWebUrl } = require('./url');
const Arrange = require('../ui/arrange');

// 保存データの形:
//   boards … 画面。今は1枚だけ使う。用途別の画面を足すときはここに増やす。
//   apps   … 起動ボタンに登録したアプリ。
//   tiles  … 画面に並ぶ枠。type は web(サイト)、window(アプリの窓を映す)、
//            widget(時計やメモなどの部品。種類は src/ui/widgets.js)。
//            rect が位置と大きさ(src/ui/arrange.js)。file はメモの保存先(memo-files.js)。
//   theme  … 明るさ。system(OSに合わせる)、light、dark。
const MAX_COLUMNS = 4;
const THEMES = ['system', 'light', 'dark'];

function emptyState() {
  return { version: 1, apps: [], boards: [{ id: 'main', name: 'ホーム', columns: 2, tiles: [] }] };
}

function validColumns(n) {
  return Number.isInteger(n) && n >= 1 && n <= MAX_COLUMNS;
}

function isValid(state) {
  return state?.version === 1 && Array.isArray(state.boards) && state.boards.length > 0 &&
    state.boards.every((b) => validColumns(b?.columns) && Array.isArray(b.tiles) &&
      b.tiles.every(isTile)) &&
    Array.isArray(state.apps) && state.apps.every((a) => isText(a?.id, a?.name, a?.path));
}

function isText(...values) {
  return values.every((v) => typeof v === 'string');
}

function isTile(tile) {
  if (!isText(tile?.id)) return false;
  if (tile.type === 'web') return isWebUrl(tile.url);
  if (tile.type === 'window') return isText(tile.app?.name, tile.app?.path);
  return tile.type === 'widget' && isText(tile.widget) && typeof tile.data === 'object' && tile.data !== null;
}

class Store {
  #previous = null; // ひとつ前の配置。id → rect

  constructor(file) {
    this.file = file;
    this.state = this.#load();
    // 位置を持たない前の版の設定は、前と同じ見た目の位置に置き換える。
    for (const { tiles, columns } of this.state.boards) {
      if (Arrange.isLayout(tiles.map((t) => t.rect))) continue;
      const rects = Arrange.tidy(tiles, columns);
      for (const tile of tiles) tile.rect = rects.get(tile.id);
    }
    for (const tile of this.state.boards.flatMap((b) => b.tiles)) {
      delete tile.wide;
      delete tile.tall;
      if (!isText(tile.file?.path) || !(tile.file.seen === null || isText(tile.file.seen))) delete tile.file;
    }
  }

  #load() {
    let text;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return emptyState();
      throw error;
    }
    try {
      const state = JSON.parse(text);
      if (state) state.apps ??= []; // アプリ登録ができる前の設定も読めるようにする
      if (isValid(state)) return state;
    } catch { /* 下で退避する */ }
    // 読めない設定は消さずに退避して、空の画面から始める。
    fs.renameSync(this.file, `${this.file}.broken-${Date.now()}`);
    return emptyState();
  }

  #save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    // 書き込み途中で落ちても元のファイルが壊れないよう、別名で書いて置き換える。
    const temp = `${this.file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(this.state, null, 2));
    fs.renameSync(temp, this.file);
  }

  get theme() {
    return THEMES.includes(this.state.theme) ? this.state.theme : 'system';
  }

  setTheme(theme) {
    if (!THEMES.includes(theme)) return;
    this.state.theme = theme;
    this.#save();
  }

  get board() {
    return this.state.boards[0];
  }

  tile(id) {
    return this.board.tiles.find((t) => t.id === id);
  }

  add(url) {
    return this.#addTile({ type: 'web', url });
  }

  // どの窓を映すかはOSの決まりで覚えておけないため、どのアプリの枠かだけを残す。
  addWindow({ name, path: file }) {
    this.#addTile({ type: 'window', app: { name, path: file } });
  }

  addWidget(widget) {
    this.#addTile({ type: 'widget', widget, data: {} });
  }

  #addTile(content) {
    const tile = { id: randomUUID(), ...content };
    const rects = Arrange.add(this.board.tiles, tile);
    this.board.tiles.push(tile);
    this.#setRects(rects);
    this.#previous = null;
    return tile;
  }

  #setRects(rects) {
    this.#previous = new Map(this.board.tiles.map((t) => [t.id, t.rect]));
    for (const tile of this.board.tiles) tile.rect = rects.get(tile.id);
    this.#save();
  }

  setWidgetData(id, data) {
    const tile = this.tile(id);
    if (tile?.type !== 'widget') return;
    tile.data = data;
    this.#save();
  }

  setMemoFile(id, file) {
    const tile = this.tile(id);
    if (tile?.widget !== 'memo') return;
    if (file && tile.file?.path === file.path && tile.file.seen === file.seen) return;
    if (file) tile.file = file;
    else delete tile.file;
    this.#save();
  }

  setUrl(id, url) {
    const tile = this.tile(id);
    if (!tile) return;
    tile.url = url;
    this.#save();
  }

  // jump は Arrange.place を参照。
  place(id, rect, jump) {
    const rects = this.tile(id) && Arrange.place(this.board.tiles, id, rect, jump);
    if (rects) this.#setRects(rects);
  }

  tidy(columns) {
    if (!validColumns(columns)) return;
    this.board.columns = columns;
    this.#setRects(Arrange.tidy(this.board.tiles, columns));
  }

  get canUndo() {
    return this.#previous !== null;
  }

  undo() {
    if (!this.#previous) return;
    this.#setRects(this.#previous);
    this.#previous = null;
  }

  remove(id) {
    this.board.tiles = this.board.tiles.filter((t) => t.id !== id);
    this.#previous = null;
    this.#save();
  }

  app(id) {
    return this.state.apps.find((a) => a.id === id);
  }

  addApp({ name, path: file }) {
    if (this.state.apps.some((a) => a.path === file)) return;
    this.state.apps.push({ id: randomUUID(), name, path: file });
    this.#save();
  }

  removeApp(id) {
    this.state.apps = this.state.apps.filter((a) => a.id !== id);
    this.#save();
  }
}

module.exports = { Store };
