'use strict';

// 今使っているパソコン用のアプリを作る。
//   npm run app … dist/マイブラウザ.app(Mac)か dist/MyBrowser/(Windows、Linux)
//   npm run zip … それを配布用のZIPにする
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { build, Platform, Arch } = require('electron-builder');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const isMac = process.platform === 'darwin';
const app = path.join(dist, isMac ? 'マイブラウザ.app' : 'MyBrowser');
const ZIP_NAMES = {
  'darwin-arm64': 'MyBrowser-Mac-AppleSilicon.zip',
  'darwin-x64': 'MyBrowser-Mac-Intel.zip',
  'win32-x64': 'MyBrowser-Windows.zip',
  'linux-x64': 'MyBrowser-Linux.zip',
};

async function makeApp() {
  const output = path.join(dist, 'work');
  fs.rmSync(output, { recursive: true, force: true });
  await build({
    targets: Platform.current().createTarget('dir', Arch[process.arch]),
    config: { directories: { output } },
  });
  const [folder] = fs.readdirSync(output, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')); // 「.icon-icns」などの作業用は除く
  const made = path.join(output, folder.name);
  fs.rmSync(app, { recursive: true, force: true });
  fs.renameSync(isMac ? path.join(made, 'MyBrowser.app') : made, app);
  fs.rmSync(output, { recursive: true, force: true });
}

// 展開すると、アプリとライセンスの入った MyBrowser フォルダが1つできる形にする。
function makeZip() {
  const zip = path.join(dist, ZIP_NAMES[`${process.platform}-${process.arch}`]);
  const stage = path.join(dist, 'zip');
  const folder = path.join(stage, 'MyBrowser');
  fs.rmSync(stage, { recursive: true, force: true });
  fs.rmSync(zip, { force: true });
  fs.mkdirSync(stage, { recursive: true });
  if (isMac) {
    fs.mkdirSync(folder);
    execFileSync('ditto', [app, path.join(folder, path.basename(app))]); // 署名とリンクを保って写す
    // Windows版とLinux版には、はじめから入っている。
    const electron = path.join(root, 'node_modules', 'electron', 'dist');
    fs.copyFileSync(path.join(electron, 'LICENSE'), path.join(folder, 'LICENSE.electron.txt'));
    fs.copyFileSync(path.join(electron, 'LICENSES.chromium.html'), path.join(folder, 'LICENSES.chromium.html'));
  } else {
    fs.cpSync(app, folder, { recursive: true });
  }
  fs.copyFileSync(path.join(root, 'LICENSE'), path.join(folder, 'LICENSE.txt'));
  const [command, args] = {
    darwin: ['ditto', ['-c', '-k', '--keepParent', 'MyBrowser', zip]],
    win32: ['C:\\Windows\\System32\\tar.exe', ['-a', '-c', '-f', zip, 'MyBrowser']],
    linux: ['zip', ['-q', '-r', '-y', zip, 'MyBrowser']],
  }[process.platform];
  execFileSync(command, args, { cwd: stage, stdio: 'inherit' });
  fs.rmSync(stage, { recursive: true, force: true });
  console.log(`できました: ${zip}`);
}

(async () => {
  execFileSync(process.execPath, [path.join(root, 'node_modules', 'electron', 'install.js')], { stdio: 'inherit' });
  await makeApp();
  console.log(`できました: ${app}`);
  if (process.argv.includes('--zip')) makeZip();
})().catch((error) => {
  console.error(error);
  process.exit(1); // exitCodeだけだと、electron-builderが成功として終わらせる
});
