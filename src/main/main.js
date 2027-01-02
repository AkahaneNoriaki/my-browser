'use strict';

const path = require('node:path');
const { app, BrowserWindow, dialog, Menu, ipcMain, nativeTheme, net, session, shell } = require('electron');
const { Store } = require('./store');
const { toUrl } = require('./url');
const { pickApp, launchApp, appIcon } = require('./apps');
const { allowWindowCapture } = require('./capture');
const { MemoFiles } = require('./memo-files');
const { Weather } = require('./weather');
const { WebTile, PARTITION } = require('./web-tile');

const BAD_URL = 'このURLは開けません。http か https のURLを入れてください。';

// カメラ、位置情報、通知などは許可しない。必要になったら確認画面とあわせて足す。
const ALLOWED_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write']);

let window = null;
let store = null;
let memos = null;
let finishPick = null; // 窓を選んでいる間だけ入る。選ばれた窓のidを渡すと終わる
const weather = new Weather(async (url) => {
  const response = await net.fetch(url, { signal: AbortSignal.timeout(15000), credentials: 'omit' });
  if (!response.ok) throw new Error(`気象庁の応答: ${response.status}`);
  return response.json();
});
const views = new Map(); // 枠のid → WebTile

function send(channel, ...args) {
  if (window && !window.isDestroyed()) window.webContents.send(channel, ...args);
}

function openTile(tile) {
  if (tile.type !== 'web') return; // 窓を映す枠は画面側だけで表示する
  views.set(tile.id, new WebTile(window, tile.url, (info) => send('tile-info', tile.id, info)));
}

function pickWindow(windows) {
  finishPick?.(null);
  return new Promise((resolve) => {
    finishPick = resolve;
    send('pick-window', windows);
  });
}

async function launch({ name, path: file }) {
  try {
    await launchApp(file);
  } catch {
    return `${name} を開けませんでした。移動や削除をした場合は、✕ で外して登録し直してください。`;
  }
}

// 明るさはこのアプリの中だけに効き、OSや他のアプリの設定は変わらない。
// 表示中のサイトにも伝わるので、ダーク表示に対応したサイトは一緒に暗くなる。
function applyTheme() {
  nativeTheme.themeSource = store.theme;
  setMenu();
}

function setTheme(theme) {
  store.setTheme(theme);
  applyTheme();
}

const TEXT_FILES = [{ name: 'テキスト', extensions: ['txt', 'md'] }];

// メモの保存先についての操作。画面に返すのは、ファイルとそろえた結果(MemoFiles.sync)。
// ファイルの場所は、本人がOSの画面で選んだものだけを使い、画面側からの指定は受け付けない。
const memoActions = {
  sync: () => {},
  async create(id) {
    const text = store.tile(id).data.text ?? '';
    const title = text.trim().split('\n')[0].replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').trim().slice(0, 30).replace(/^\.+|[. ]+$/g, '');
    const { canceled, filePath } = await dialog.showSaveDialog(window, {
      title: 'メモの保存先を選ぶ', buttonLabel: 'ここに保存', defaultPath: `${title || 'メモ'}.txt`, filters: TEXT_FILES,
    });
    if (!canceled && filePath) return memos.attach(id, filePath);
  },
  async open(id) {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'メモとして使うファイルを選ぶ', buttonLabel: '使う', properties: ['openFile'], filters: TEXT_FILES,
    });
    if (!canceled && filePaths[0]) return memos.attach(id, filePaths[0]);
  },
  detach: (id) => memos.detach(id),
  accept: (id, mark) => memos.accept(id, mark),
  recreate: (id) => memos.recreate(id),
  reveal(id) {
    const file = store.tile(id).file?.path;
    if (file) shell.showItemInFolder(file);
  },
};

// 画面から呼べる操作。うまくいかなかったときは、画面に出す説明を返す。
const actions = {
  add(input) {
    const url = toUrl(input);
    if (!url) return BAD_URL;
    openTile(store.add(url));
  },
  setUrl(id, input) {
    const url = toUrl(input);
    if (!url) return BAD_URL;
    store.setUrl(id, url);
    views.get(id)?.load(url);
  },
  home(id) {
    const tile = store.tile(id);
    if (tile) views.get(id)?.load(tile.url);
  },
  back: (id) => views.get(id)?.back(),
  reload: (id) => views.get(id)?.reload(),
  place: (id, { x, y, w, h }, jump) => store.place(id, { x, y, w, h }, jump === true),
  tidy: (columns) => store.tidy(columns),
  undo: () => store.undo(),
  setTheme,
  // lose は、中身が消えてよいと本人が確かめたか。
  async remove(id, lose) {
    // 保存先を選んだメモは、最後に書いた分までファイルに残してから外す。
    const { status } = await memos.sync(id);
    if (!lose && !['none', 'saved', 'changed'].includes(status)) return 'メモがまだファイルに保存できていないので、外していません。';
    views.get(id)?.destroy();
    views.delete(id);
    store.remove(id);
  },
  async addApp() {
    const picked = await pickApp(window);
    if (picked) store.addApp(picked);
  },
  addWidget: (widget) => store.addWidget(String(widget)),
  // 画面からは登録済みの id だけを受け取り、場所の指定は受け付けない。
  openApp(id) {
    const entry = store.app(id);
    return entry && launch(entry);
  },
  addWindow(id) {
    const entry = store.app(id);
    if (entry) store.addWindow(entry);
  },
  showWindow(id) {
    const tile = store.tile(id);
    return tile?.app && launch(tile.app);
  },
  windowPicked(sourceId) {
    finishPick?.(sourceId);
    finishPick = null;
  },
  removeApp: (id) => store.removeApp(id),
};

async function snapshot() {
  const apps = await Promise.all(store.state.apps.map(async ({ id, name, path: file }) => ({ id, name, icon: await appIcon(file) })));
  return {
    apps,
    board: store.board,
    canUndo: store.canUndo,
    info: Object.fromEntries([...views].map(([id, view]) => [id, view.info()])),
  };
}

function fromUi(event) {
  return window && event.senderFrame === window.webContents.mainFrame;
}

function registerIpc() {
  ipcMain.handle('snapshot', (event) => (fromUi(event) ? snapshot() : null));
  ipcMain.handle('action', async (event, name, ...args) => {
    if (!fromUi(event) || !Object.hasOwn(actions, name)) return null;
    const error = await actions[name](...args);
    return { error: typeof error === 'string' ? error : '', ...await snapshot() };
  });
  // 1文字ごとに呼ばれるので、画面全体の状態は返さない。
  ipcMain.handle('save-widget', (event, id, data) => {
    if (fromUi(event)) store.setWidgetData(id, { ...data });
  });
  ipcMain.handle('memo', async (event, name, id, value) => {
    if (!fromUi(event) || !Object.hasOwn(memoActions, name) || store.tile(id)?.widget !== 'memo') return { status: 'none' };
    const problem = await memoActions[name](id, value);
    return { ...await memos.sync(id), problem: problem || '' };
  });
  ipcMain.handle('weather', (event, name, value) => {
    if (!fromUi(event)) return null;
    if (name === 'offices') return weather.offices();
    if (name === 'places') return weather.places(value);
    if (name === 'read') return weather.read(value);
    if (name === 'source') return shell.openExternal('https://www.jma.go.jp/bosai/forecast/');
    return null;
  });
  ipcMain.on('layout', (event, layout) => {
    if (!fromUi(event)) return;
    for (const [id, view] of views) view.place(layout[id]);
  });
}

function createWindow() {
  window = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 640,
    minHeight: 400,
    title: 'マイブラウザ',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1d20' : '#e9ebee', // 開いた瞬間のちらつきを防ぐ
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.on('closed', () => {
    for (const view of views.values()) view.view.webContents?.close();
    views.clear();
    window = null;
    // 窓を閉じたら終了する。本体だけ残ると、更新したときに新旧の部品が混ざる。
    app.quit();
  });
  for (const tile of store.board.tiles) openTile(tile);
  window.loadFile(path.join(__dirname, '../ui/index.html'));
}

function setMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{
      label: 'マイブラウザ',
      submenu: [
        { role: 'hide', label: 'マイブラウザを隠す' },
        { role: 'hideOthers', label: 'ほかを隠す' },
        { role: 'unhide', label: 'すべてを表示' },
        { type: 'separator' },
        { role: 'quit', label: 'マイブラウザを終了' },
      ],
    }] : []),
    { role: 'editMenu', label: '編集' },
    { label: '表示', submenu: [
      { role: 'togglefullscreen', label: '全画面表示' },
      { type: 'separator' },
      ...[['system', '明るさ: パソコンの設定に合わせる'], ['light', '明るさ: 明るい'], ['dark', '明るさ: 暗い']].map(([theme, label]) => (
        { type: 'radio', label, checked: store.theme === theme, click: () => setTheme(theme) })),
    ] },
    { role: 'windowMenu', label: 'ウインドウ' },
  ]));
}

// 保存先を固定し、npm start で開いてもアプリとして開いても、同じサイトと配置が出るようにする。
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), 'my-browser'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit(); // 二重起動で設定を上書きし合わないようにする
} else {
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  let flushed = false;
  app.on('will-quit', (event) => {
    if (flushed || !memos?.hasFiles) return;
    event.preventDefault();
    // ディスクが応答しないときも、終了はできるようにする。書けなかった分は、次に開いたときに書く。
    Promise.race([memos.flush(), new Promise((resolve) => setTimeout(resolve, 3000))]).catch(console.warn).finally(() => {
      flushed = true;
      setImmediate(() => app.quit()); // このイベントの中で呼ぶと無視され、終了できなくなる
    });
  });
  app.whenReady().then(() => {
    store = new Store(path.join(app.getPath('userData'), 'layout.json'));
    memos = new MemoFiles(store);
    const web = session.fromPartition(PARTITION);
    web.setPermissionRequestHandler((_contents, permission, callback) => callback(ALLOWED_PERMISSIONS.has(permission)));
    web.setPermissionCheckHandler((_contents, permission) => ALLOWED_PERMISSIONS.has(permission));
    allowWindowCapture(session.defaultSession, () => window, pickWindow);
    registerIpc();
    applyTheme();
    createWindow();
  });
}
