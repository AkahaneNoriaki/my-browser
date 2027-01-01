'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');
const { app, dialog, nativeImage, shell } = require('electron');
const { readMacIcon } = require('./mac-icon');

// OSごとの、アプリが置かれている場所と選べるファイル。
const PICKERS = {
  darwin: { defaultPath: '/Applications', filters: [{ name: 'アプリ', extensions: ['app'] }] },
  win32: {
    defaultPath: path.join(process.env.ProgramData ?? 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'),
    filters: [{ name: 'アプリ', extensions: ['exe', 'lnk'] }],
  },
  linux: { defaultPath: '/usr/share/applications' },
};

// 登録するアプリを本人に選んでもらう。やめたときは null。
async function pickApp(window) {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title: '登録するアプリを選ぶ',
    buttonLabel: '登録',
    properties: ['openFile', 'noResolveAliases', 'dontAddToRecent'],
    ...PICKERS[process.platform],
  });
  if (canceled || !filePaths[0]) return null;
  const file = filePaths[0];
  return { path: file, name: path.basename(file).replace(/\.(app|exe|lnk|desktop)$/i, '') };
}

function start(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

// アプリを別の窓で開く。開けなければ例外を投げる。
async function launchApp(file) {
  if (process.platform === 'linux') {
    // Linuxの openPath は、アプリを起動せずファイルとして開いてしまうことがある。
    await (file.endsWith('.desktop') ? start('gio', ['launch', file]) : start(file, []));
    return;
  }
  const error = await shell.openPath(file);
  if (error) throw new Error(error);
}

const icons = new Map(); // アプリの場所 → アイコン画像

async function readIcon(file) {
  if (process.platform === 'darwin') return nativeImage.createFromBuffer(await readMacIcon(file));
  if (process.platform === 'win32') return nativeImage.createThumbnailFromPath(file, { width: 64, height: 64 });
  return app.getFileIcon(file, { size: 'normal' });
}

async function appIcon(file) {
  if (!icons.has(file)) {
    const icon = await readIcon(file).catch(() => null);
    icons.set(file, icon && !icon.isEmpty() ? icon.toDataURL() : null);
  }
  return icons.get(file);
}

module.exports = { pickApp, launchApp, appIcon };
