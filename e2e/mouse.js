'use strict';

const { spawn } = require('node:child_process');

// OSの本物のマウスを動かす。サイトの上を通るときの動きは、模擬のマウスでは確かめられないため。
// command は move / down / up。座標は画面の左上から。
const WINDOWS = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type @'
using System.Runtime.InteropServices;
public static class Mouse {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, int x, int y, uint data, System.UIntPtr extra);
}
'@
[void][Mouse]::SetProcessDPIAware()
while ($line = [Console]::In.ReadLine()) {
  $part = $line.Split(' ')
  if ($part[0] -eq 'move') {
    if (-not [Mouse]::SetCursorPos($part[1], $part[2])) { throw 'SetCursorPos failed' }
    [Mouse]::mouse_event(1, 0, 0, 0, [System.UIntPtr]::Zero)
  }
  if ($part[0] -eq 'down') { [Mouse]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero) }
  if ($part[0] -eq 'up') { [Mouse]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero) }
  [Console]::Out.WriteLine('ok')
}`;
const LINUX = `while read -r name x y; do
  case "$name" in move) xdotool mousemove "$x" "$y";; down) xdotool mousedown 1;; up) xdotool mouseup 1;; esac
  echo ok
done`;

function openMouse() {
  const child = process.platform === 'win32'
    ? spawn('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(WINDOWS, 'utf16le').toString('base64')], { stdio: ['pipe', 'pipe', 'inherit'] })
    : spawn('sh', ['-c', LINUX], { stdio: ['pipe', 'pipe', 'inherit'] });
  const failed = new Promise((_resolve, reject) => {
    child.once('error', reject);
    child.once('exit', () => reject(new Error('マウスを動かせませんでした')));
  });
  failed.catch(() => {}); // 使い終わって閉じたときは問題ない
  const send = (...words) => {
    const answer = new Promise((resolve) => { child.stdout.once('data', resolve); });
    child.stdin.write(`${words.join(' ')}\n`);
    return Promise.race([answer, failed]);
  };
  return { send, close: () => child.stdin.end() };
}

module.exports = { openMouse };
