'use strict';

// アプリのアイコン(build/icon.png)を作る。絵柄を変えたいときだけ実行する: node build/make-icon.js
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const SIZE = 1024;
// 角の丸い四角: [左, 上, 幅, 高さ, 角の丸み, 色]。後のものほど手前に描く。
const SHAPES = [
  [100, 100, 824, 824, 185, [31, 111, 235]],
  [220, 220, 584, 130, 36, [255, 255, 255]],
  [220, 386, 274, 418, 36, [255, 255, 255]],
  [530, 386, 274, 191, 36, [190, 216, 255]],
  [530, 613, 274, 191, 36, [255, 255, 255]],
];

// 点が図形に入っている割合(0〜1)。縁をなめらかにするため、境目だけ中間の値になる。
function coverage([left, top, width, height, radius], x, y) {
  const dx = Math.abs(x - left - width / 2) - width / 2 + radius;
  const dy = Math.abs(y - top - height / 2) - height / 2 + radius;
  const distance = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius;
  return Math.min(Math.max(0.5 - distance, 0), 1);
}

const rows = Buffer.alloc(SIZE * (SIZE * 4 + 1)); // 各行の先頭1バイトは圧縮方式(0 = なし)
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const color = [0, 0, 0];
    let alpha = 0;
    for (const shape of SHAPES) {
      const amount = coverage(shape, x + 0.5, y + 0.5);
      if (amount === 0) continue;
      shape[5].forEach((value, i) => { color[i] = alpha === 0 ? value : color[i] + (value - color[i]) * amount; });
      alpha = Math.max(alpha, amount);
    }
    rows.set([...color.map(Math.round), Math.round(alpha * 255)], y * (SIZE * 4 + 1) + 1 + x * 4);
  }
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const result = Buffer.alloc(body.length + 8);
  result.writeUInt32BE(data.length, 0);
  body.copy(result, 4);
  result.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return result;
}

const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header.set([8, 6, 0, 0, 0], 8); // 8ビット、透明ありのカラー
fs.writeFileSync(path.join(__dirname, 'icon.png'), Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', zlib.deflateSync(rows)),
  chunk('IEND', Buffer.alloc(0)),
]));
