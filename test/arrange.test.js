'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { MIN, isLayout, place, tidy, add } = require('../src/ui/arrange');

const rect = (x, y, w, h) => ({ x, y, w, h });
const halves = [{ id: 'a', rect: rect(0, 0, 24, 48) }, { id: 'b', rect: rect(24, 0, 24, 48) }];

test('重なった枠は、縮んで場所をゆずる', () => {
  const tiles = [{ id: 'site', rect: rect(0, 12, 48, 36) }, { id: 'clock', rect: rect(0, 0, 16, 12) }];
  const result = place(tiles, 'clock', rect(32, 20, 16, 12), true);
  assert.deepEqual(result.get('clock'), rect(32, 20, 16, 12));
  assert.deepEqual(result.get('site'), rect(0, 12, 32, 36));
});

test('同じ大きさの枠の上に動かすと入れ替わる', () => {
  const result = place(halves, 'a', rect(24, 0, 24, 48), true);
  assert.deepEqual([...result], [['a', rect(24, 0, 24, 48)], ['b', rect(0, 0, 24, 48)]]);
});

test('引いて広げると隣が縮み、最小より小さくはしない', () => {
  assert.deepEqual(place(halves, 'a', rect(0, 0, 40, 48), false).get('b'), rect(40, 0, 8, 48));
  assert.equal(place(halves, 'a', rect(0, 0, 41, 48), false), null);
});

test('でたらめに足して動かしても、重ならず、画面の外に出ない', () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  let tiles = [];
  let moved = 0;
  for (let i = 0; i < 400; i++) {
    if (i % 20 === 0) {
      const tile = { id: String(i), type: random(2) ? 'widget' : 'web' };
      const rects = add(tiles, tile);
      tiles = [...tiles, tile].map((t) => ({ ...t, rect: rects.get(t.id) }));
    } else {
      const w = MIN.w + random(16);
      const h = MIN.h + random(16);
      const rects = place(tiles, tiles[random(tiles.length)].id, rect(random(49 - w), random(49 - h), w, h), random(2) === 1);
      if (rects) {
        moved++;
        tiles = tiles.map((t) => ({ ...t, rect: rects.get(t.id) }));
      }
    }
    assert(isLayout(tiles.map((t) => t.rect)), `${i}回目`);
  }
  assert(moved > 50);
});

test('枠がとても多くても並べ直せる', () => {
  const tiles = Array.from({ length: 60 }, (_, i) => ({ id: String(i), type: 'web' }));
  assert(isLayout([...tidy(tiles, 1).values()]));
});
