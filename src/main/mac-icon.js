'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const execFile = promisify(require('node:child_process').execFile);

// Macのアプリから、本来の絵柄のアイコンをPNGで読む。
// Electronの機能で読むと、アプリによって「アプリ管理」の権限を求める表示が出るため、絵のファイルだけを直接読む。
async function readMacIcon(appPath) {
  const contents = path.join(appPath, 'Contents');
  const { stdout } = await execFile('/usr/bin/plutil', ['-extract', 'CFBundleIconFile', 'raw', path.join(contents, 'Info.plist')]);
  const name = stdout.trim();
  const source = path.join(contents, 'Resources', path.extname(name) ? name : `${name}.icns`);
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'my-browser-'));
  try {
    const output = path.join(folder, 'icon.png');
    await execFile('/usr/bin/sips', ['-s', 'format', 'png', '-Z', '64', source, '--out', output]);
    return await fs.readFile(output);
  } finally {
    await fs.rm(folder, { recursive: true });
  }
}

module.exports = { readMacIcon };
