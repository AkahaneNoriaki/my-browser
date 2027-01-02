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

// フォルダへのリンク(Mac用のアプリの中にある)は、たどらずに1つと数える。
function countFiles(folder) {
  return fs.readdirSync(folder, { withFileTypes: true })
    .reduce((sum, entry) => sum + (entry.isDirectory() ? countFiles(path.join(folder, entry.name)) : 1), 0);
}

// 展開すると、アプリとライセンスの入った MyBrowser フォルダが1つできる形にする。
function makeZip() {
  const zip = path.join(dist, ZIP_NAMES[`${process.platform}-${process.arch}`]);
  const stage = path.join(dist, 'zip');
  fs.rmSync(stage, { recursive: true, force: true });
  fs.rmSync(zip, { force: true });
  let folder = app;
  if (isMac) {
    folder = path.join(stage, 'MyBrowser');
    fs.mkdirSync(folder, { recursive: true });
    execFileSync('ditto', [app, path.join(folder, path.basename(app))]); // 署名とリンクを保って写す
    // Windows版とLinux版には、はじめから入っている。
    const electron = path.join(root, 'node_modules', 'electron', 'dist');
    fs.copyFileSync(path.join(electron, 'LICENSE'), path.join(folder, 'LICENSE.electron.txt'));
    fs.copyFileSync(path.join(electron, 'LICENSES.chromium.html'), path.join(folder, 'LICENSES.chromium.html'));
  }
  fs.copyFileSync(path.join(root, 'LICENSE'), path.join(folder, 'LICENSE.txt'));
  const tar = 'C:\\Windows\\System32\\tar.exe';
  const [make, list] = {
    darwin: [['ditto', '-c', '-k', '--keepParent', 'MyBrowser', zip], ['tar', '-tf', zip]],
    win32: [[tar, '-a', '-c', '-f', zip, 'MyBrowser'], [tar, '-tf', zip]],
    linux: [['zip', '-q', '-r', '-y', zip, 'MyBrowser'], ['unzip', '-Z1', zip]],
  }[process.platform];
  execFileSync(make[0], make.slice(1), { cwd: path.dirname(folder), stdio: 'inherit' });

  // 一部のファイルが抜けたZIPを配らないように、数を比べる。
  const expected = countFiles(folder);
  const actual = execFileSync(list[0], list.slice(1), { encoding: 'utf8' }).split(/\r?\n/)
    .filter((name) => name && !name.endsWith('/') && !path.posix.basename(name).startsWith('._')).length; // 「._」は、Macが付ける補助の情報
  if (actual !== expected) throw new Error(`ZIPの中身が足りません(${expected}個のはずが${actual}個)`);
  fs.rmSync(stage, { recursive: true, force: true });
  console.log(`できました: ${zip}(${actual}個のファイル、${Math.round(fs.statSync(zip).size / 1e6)}MB)`);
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
