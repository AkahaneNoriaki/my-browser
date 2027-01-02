'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { CITIES, read } = require('../src/ui/clock');

const tokyo = 'Asia/Tokyo';

test('夏時間で時差が変わる', () => {
  const winter = read(new Date('2027-01-02T10:30:05+09:00'), 'America/New_York', tokyo);
  assert.deepEqual(winter, { hour: 20, minute: 30, second: 5, day: '昨日', gap: '−14時間' });
  assert.equal(read(new Date('2027-07-02T10:30:00+09:00'), 'America/New_York', tokyo).gap, '−13時間');
});

test('日付の違いと、30分や15分ずれる時差が分かる', () => {
  const late = new Date('2026-12-31T22:00:00+09:00');
  assert.deepEqual([read(late, 'Pacific/Auckland', tokyo).day, read(late, 'Pacific/Auckland', tokyo).gap], ['明日', '+4時間']);
  assert.equal(read(late, 'Asia/Kolkata', tokyo).gap, '−3時間30分');
  assert.equal(read(late, 'Asia/Kathmandu', tokyo).gap, '−3時間15分');
  assert.deepEqual([read(late, tokyo, tokyo).day, read(late, tokyo, tokyo).gap], ['', '時差なし']);
});

test('午前0時を0時として読む', () => {
  assert.equal(read(new Date('2027-01-02T00:00:00+09:00'), tokyo, tokyo).hour, 0);
});

test('一覧の都市がすべて読め、重複がない', () => {
  for (const { zone } of CITIES) assert(read(new Date(), zone, tokyo).hour >= 0);
  assert.equal(new Set(CITIES.map((c) => c.zone)).size, CITIES.length);
});
