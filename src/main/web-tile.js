'use strict';

const { WebContentsView } = require('electron');
const { isWebUrl } = require('./url');

// 表示するサイトは信頼しない前提で、アプリ本体の機能には一切触れさせない。
// ログイン状態は partition に保存され、全部の枠で共有される。
const WEB_PREFERENCES = {
  partition: 'persist:web',
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
};

function guardPopups(contents, openInPlace) {
  contents.setWindowOpenHandler(({ url, disposition }) => {
    // ログイン画面などの小窓は、元のページと連携できるよう別窓で開く。
    if (disposition === 'new-window' && (isWebUrl(url) || url === 'about:blank')) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: WEB_PREFERENCES } };
    }
    if (isWebUrl(url)) openInPlace(url);
    return { action: 'deny' };
  });
  contents.on('did-create-window', (child) => {
    guardPopups(child.webContents, (url) => child.loadURL(url).catch(() => {}));
  });
}

// Webサイトを表示する枠ひとつ分。
class WebTile {
  constructor(window, url, onChange) {
    this.window = window;
    this.onChange = onChange;
    this.error = null;
    this.visible = false;
    this.view = new WebContentsView({ webPreferences: WEB_PREFERENCES });
    this.view.setVisible(false);
    window.contentView.addChildView(this.view);

    const { webContents } = this.view;
    guardPopups(webContents, (next) => this.load(next));
    const changed = () => this.onChange(this.info());
    webContents.on('did-start-navigation', (details) => {
      if (!details.isMainFrame || details.isSameDocument) return;
      this.error = null;
      this.#applyVisibility();
      changed();
    });
    webContents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
      if (!isMainFrame || code === -3) return; // -3 は利用者や次の移動による中断
      this.error = description || `エラー ${code}`;
      this.#applyVisibility();
      changed();
    });
    for (const name of ['page-title-updated', 'did-navigate', 'did-navigate-in-page', 'did-start-loading', 'did-stop-loading']) {
      webContents.on(name, changed);
    }
    this.load(url);
  }

  info() {
    const { webContents } = this.view;
    return {
      title: webContents.getTitle(),
      url: webContents.getURL(),
      loading: webContents.isLoading(),
      canGoBack: webContents.navigationHistory.canGoBack(),
      error: this.error,
    };
  }

  load(url) {
    // 失敗は did-fail-load で画面に出す。
    this.view.webContents.loadURL(url).catch(() => {});
  }

  back() {
    this.view.webContents.navigationHistory.goBack();
  }

  reload() {
    this.view.webContents.reload();
  }

  place(bounds) {
    this.visible = Boolean(bounds);
    if (bounds) this.view.setBounds(bounds);
    this.#applyVisibility();
  }

  #applyVisibility() {
    // エラー時は枠を隠し、その下にある画面側の説明を見せる。
    this.view.setVisible(this.visible && !this.error);
  }

  destroy() {
    this.window.contentView.removeChildView(this.view);
    this.view.webContents.close();
  }
}

module.exports = { WebTile, PARTITION: WEB_PREFERENCES.partition };
