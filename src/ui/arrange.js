'use strict';

// 枠の位置と大きさの計算。画面(つかんでいる間の見本)と本体(保存)の両方から使う。
// 画面全体を縦横 SIZE 個のマス目に分け、rect = { x, y, w, h } をマスの数で持つ。
// 画面に対する割合なので、窓の大きさを変えても枠は画面の外に出ない。
// サイトは必ずほかの枠より手前に表示されるため、枠どうしは重ねない。
const Arrange = (() => {
  const SIZE = 48;
  const MIN = { w: 8, h: 6 };
  const WIDGET = { w: 16, h: 12 }; // 部品を足したときの大きさ

  const area = (r) => r.w * r.h;
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const largest = (rects) => rects.reduce((best, r) => (best && area(best) >= area(r) ? best : r), null);

  function isRect(r) {
    return [r?.x, r?.y, r?.w, r?.h].every(Number.isInteger) &&
      r.x >= 0 && r.y >= 0 && r.w >= 1 && r.h >= 1 && r.x + r.w <= SIZE && r.y + r.h <= SIZE;
  }

  function isLayout(rects) {
    return rects.every((r, i) => isRect(r) && rects.slice(0, i).every((other) => !overlaps(r, other)));
  }

  // want が収まる空きを探す。収まらなければ、縮めて一番大きく置ける所。同じなら元の位置に近い所。
  function findSpace(taken, want, min = want) {
    const used = Array.from({ length: SIZE }, () => new Uint8Array(SIZE));
    for (const r of taken) {
      for (let y = r.y; y < r.y + r.h; y++) used[y].fill(1, r.x, r.x + r.w);
    }
    let best = null;
    let bestDistance = 0;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        let w = Math.min(want.w, SIZE - x);
        for (let h = 1; h <= want.h && y + h <= SIZE; h++) {
          let free = 0;
          while (free < w && !used[y + h - 1][x + free]) free++;
          w = free;
          if (w < min.w) break;
          if (h < min.h) continue;
          const rect = { x, y, w, h };
          const distance = Math.abs(x - (want.x ?? 0)) + Math.abs(y - (want.y ?? 0));
          if (!best || area(rect) > area(best) || (area(rect) === area(best) && distance < bestDistance)) {
            best = rect;
            bestDistance = distance;
          }
        }
      }
    }
    return best;
  }

  // other から rect を避けた残りのうち、一番大きい四角。
  function trim(other, rect, min) {
    const right = rect.x + rect.w;
    const bottom = rect.y + rect.h;
    return largest([
      { ...other, w: rect.x - other.x },
      { ...other, x: right, w: other.x + other.w - right },
      { ...other, h: rect.y - other.y },
      { ...other, y: bottom, h: other.y + other.h - bottom },
    ].filter((r) => r.w >= min.w && r.h >= min.h));
  }

  // tiles の id の枠を rect に置き、ぶつかった枠には場所をゆずってもらう。
  // 結果は id → rect。置けないときは null。
  // jump: ゆずると小さくなりすぎる枠を、空いた場所へ移してよいか(入れ替えができる)。
  function place(tiles, id, rect, jump) {
    if (!isRect(rect)) return null;
    const result = new Map(tiles.map((t) => [t.id, t.rect]));
    result.set(id, rect);
    const moving = [];
    for (const { id: otherId, rect: other } of tiles) {
      if (otherId === id || !overlaps(other, rect)) continue;
      const min = { w: Math.min(MIN.w, other.w), h: Math.min(MIN.h, other.h) };
      const rest = trim(other, rect, min);
      if (rest && (!jump || area(rest) * 2 >= area(other))) result.set(otherId, rest);
      else if (jump) moving.push([otherId, other, min]);
      else return null;
    }
    for (const [otherId] of moving) result.delete(otherId);
    for (const [otherId, other, min] of moving) {
      const space = findSpace(result.values(), other, min);
      if (!space) return null;
      result.set(otherId, space);
    }
    return result;
  }

  // 横に columns 個ずつ、すき間なく並べる。部品の高さはサイトの半分。
  // wide と tall は、自由に置けるようになる前の版の設定で、前と同じ見た目にするために使う。
  function tidy(tiles, columns) {
    for (let count = columns; ; count++) {
      const cells = [];
      const isFree = (x, y, w, h) => {
        for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (cells[j]?.[i]) return false;
        return true;
      };
      const spots = tiles.map((tile) => {
        const w = tile.wide && count > 1 ? 2 : 1;
        const h = tile.type === 'widget' && !tile.tall ? 1 : 2;
        for (let y = 0; ; y++) {
          for (let x = 0; x + w <= count; x++) {
            if (!isFree(x, y, w, h)) continue;
            for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) (cells[j] ??= [])[i] = true;
            return { id: tile.id, x, y, w, h };
          }
        }
      });
      if (cells.length > SIZE && count < SIZE) continue; // 多すぎて入らないときは列を増やす
      const col = (n) => Math.round((n * SIZE) / count);
      const row = (n) => Math.round((n * SIZE) / cells.length);
      return new Map(spots.map(({ id, x, y, w, h }) => [id, { x: col(x), y: row(y), w: col(x + w) - col(x), h: row(y + h) - row(y) }]));
    }
  }

  // 新しい枠の場所。空きがあればそこに、なければ一番大きい枠に場所を分けてもらう。
  function add(tiles, tile) {
    const rects = tiles.map((t) => t.rect);
    const big = largest(rects);
    const all = [...tiles, tile];
    if (tile.type === 'widget') {
      const space = findSpace(rects, WIDGET);
      if (space) return place(all, tile.id, space, false);
      const w = Math.min(WIDGET.w, big.w);
      const h = Math.min(WIDGET.h, Math.floor(big.h / 2));
      const spot = { x: big.x + big.w - w, y: big.y, w, h };
      return (h >= MIN.h && place(all, tile.id, spot, false)) || tidy(all, 3);
    }
    const space = findSpace(rects, { w: SIZE, h: SIZE }, MIN);
    if (space && (!big || area(space) * 2 >= area(big))) return place(all, tile.id, space, false);
    // 1マスは横長なので、それを見込んで長いほうの辺を半分にする。
    const half = big.w * 1.6 >= big.h
      ? { ...big, x: big.x + Math.ceil(big.w / 2), w: Math.floor(big.w / 2) }
      : { ...big, y: big.y + Math.ceil(big.h / 2), h: Math.floor(big.h / 2) };
    const fits = half.w >= MIN.w && half.h >= MIN.h;
    return (fits && place(all, tile.id, half, false)) || tidy(all, 3);
  }

  return { SIZE, MIN, isLayout, place, tidy, add };
})();

if (typeof module !== 'undefined') module.exports = Arrange;
