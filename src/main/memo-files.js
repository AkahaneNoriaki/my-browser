'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

// メモを、本人が選んだテキストファイルにも保存する。
//
// メモの中身は必ず先に layout.json に入る。ファイルが読み書きできなくても、書いたものは失われない。
// tile.file = { path, seen } の seen は、最後にそろえたときのファイルの中身の印。
// 書く前に毎回ファイルを読み、seen と違えば「ほかで書き換えられた」とみなして、上書きせずに本人に選んでもらう。
// まだ一度もそろえていないファイルでは、seen は null。
const MAX_BYTES = 1024 * 1024;

const markOf = (text) => createHash('sha256').update(text).digest('hex');
const isBlank = (text) => text.trim() === '';

// 中身を読む。改行の種類と先頭の印(BOM)は、書くときに元と同じにするため覚えておく。
async function readText(file) {
  const { size } = await fs.stat(file);
  if (size > MAX_BYTES) throw new Error('ファイルが大きすぎます。1MBまでのファイルを選んでください。');
  const bytes = await fs.readFile(file);
  let raw;
  try {
    raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error('文字の形式がUTF-8ではないため、正しく読めません。');
  }
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '';
  return { text: raw.slice(bom.length).replace(/\r\n?/g, '\n'), bom, newline: raw.includes('\r\n') ? '\r\n' : '\n' };
}

const exists = (file) => fs.access(file).then(() => true, () => false);

class MemoFiles {
  #store;
  #queue = new Map(); // 枠のid → 進行中の処理。同じファイルの読み書きが重ならないよう、順番に行う

  constructor(store) {
    this.#store = store;
  }

  // メモとファイルをそろえる。status は次のどれか。
  //   none     … 保存先を選んでいない
  //   saved    … そろっている
  //   changed  … ファイルだけが新しい。disk を画面に取り込み、もう一度呼ぶ
  //   conflict … 両方に違う内容がある。本人に選んでもらう
  //   offline  … 保存先のフォルダがない(外付けのディスクが外れているなど)
  //   missing  … フォルダはあるが、ファイルがない
  //   error    … 読み書きできない
  sync(id) {
    const next = (this.#queue.get(id) ?? Promise.resolve()).then(() => this.#sync(id));
    this.#queue.set(id, next.catch(() => {}));
    return next;
  }

  async #sync(id) {
    const tile = this.#store.tile(id);
    if (!tile?.file) return { status: 'none' };
    const { path: file, seen } = tile.file;
    const text = tile.data.text ?? '';
    const result = (status, more) => ({ status, path: file, name: path.basename(file), ...more });
    const saved = () => {
      if (tile.file?.path === file) this.#store.setMemoFile(id, { path: file, seen: markOf(text) });
      return result('saved');
    };
    try {
      let disk;
      try {
        disk = await readText(file);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        if (!await exists(path.dirname(file))) return result('offline');
        if (seen !== null) return result('missing');
        await fs.writeFile(file, text, { flag: 'wx', flush: true });
        return saved();
      }
      if (disk.text === text) return saved();
      const mark = markOf(disk.text);
      if (mark === seen || (seen === null && isBlank(disk.text))) {
        await fs.writeFile(file, disk.bom + text.replaceAll('\n', disk.newline), { flush: true });
        return saved();
      }
      const untouched = seen === null ? isBlank(text) : markOf(text) === seen;
      // 空のファイルは、ディスクの不調などでも起きる。中身のあるメモを、確認なしに空にはしない。
      const wipes = isBlank(disk.text) && !isBlank(text);
      return result(untouched && !wipes ? 'changed' : 'conflict', { disk: disk.text, mark, first: seen === null });
    } catch (error) {
      console.warn(error);
      return result('error', { detail: error.code ? 'ファイルを読み書きできません。' : error.message });
    }
  }

  // 保存先を決める。今ある内容とどう合わせるかは、次の sync で決まる。
  attach(id, file) {
    const used = this.#store.board.tiles.some((t) => t.id !== id && t.file?.path === file);
    if (used) return 'そのファイルは、別のメモの保存先になっています。';
    this.#store.setMemoFile(id, { path: file, seen: null });
    return '';
  }

  // ファイルへの保存をやめる。ファイルもメモの中身も、そのまま残る。
  detach(id) {
    this.#store.setMemoFile(id, null);
  }

  // mark の中身を本人が見たうえで、メモの内容で上書きしてよいと決めた。
  // その後にまた書き換えられていれば、mark が合わないので、もう一度選んでもらうことになる。
  accept(id, mark) {
    const tile = this.#store.tile(id);
    if (tile?.file) this.#store.setMemoFile(id, { ...tile.file, seen: String(mark) });
  }

  // なくなったファイルを、メモの内容で作り直す。
  recreate(id) {
    const tile = this.#store.tile(id);
    if (tile?.file) this.#store.setMemoFile(id, { ...tile.file, seen: null });
  }

  get hasFiles() {
    return this.#store.board.tiles.some((t) => t.file);
  }

  // 終了する前に、まだファイルに書いていない分を書く。
  async flush() {
    await Promise.all(this.#store.board.tiles.filter((t) => t.file).map((t) => this.sync(t.id)));
  }
}

module.exports = { MemoFiles };
