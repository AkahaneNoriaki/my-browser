'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Weather, listPlaces, readForecast } = require('../src/main/weather');

const at = (date, hour) => `${date}T${hour}:00:00+09:00`;
const area = (code, name, values) => ({ area: { code, name }, ...values });

// 17時発表の形(気温は翌日の最低と最高だけ)
const evening = [{
  reportDatetime: at('2026-12-31', '17'),
  timeSeries: [
    { timeDefines: [at('2026-12-31', '17'), at('2027-01-01', '00'), at('2027-01-02', '00')],
      areas: [area('130010', '東京地方', { weathers: ['くもり　後　雨', '晴れ　時々　くもり', '晴れ'] })] },
    { timeDefines: [at('2026-12-31', '18'), at('2027-01-01', '00'), at('2027-01-01', '06')],
      areas: [area('130010', '東京地方', { pops: ['80', '50', '10'] })] },
    { timeDefines: [at('2027-01-01', '00'), at('2027-01-01', '09')],
      areas: [area('44132', '東京', { temps: ['4', '15'] })] },
  ],
}];
const tokyo = { office: '130000', area: '130010', station: '44132' };

test('今日と明日の予報を取り出す', () => {
  const { days } = readForecast(evening, tokyo, new Date(at('2026-12-31', '20')));
  assert.deepEqual(days, [
    { label: '今日', text: 'くもり 後 雨', max: null, min: null, rain: 80 },
    { label: '明日', text: '晴れ 時々 くもり', max: '15', min: '4', rain: 50 },
  ]);
});

test('日付が変わったら、前日発表の「明日」を今日として出す', () => {
  const { days } = readForecast(evening, tokyo, new Date(at('2027-01-01', '01')));
  assert.deepEqual(days.map((d) => [d.label, d.text, d.min]), [['今日', '晴れ 時々 くもり', '4'], ['明日', '晴れ', null]]);
});

test('朝の発表では、今日の最低気温の欄を使わない', () => {
  const morning = structuredClone(evening);
  morning[0].reportDatetime = at('2027-01-01', '05');
  morning[0].timeSeries[2] = {
    timeDefines: [at('2027-01-01', '09'), at('2027-01-01', '00'), at('2027-01-02', '00'), at('2027-01-02', '09')],
    areas: [area('44132', '東京', { temps: ['15', '15', '3', '12'] })],
  };
  const { days } = readForecast(morning, tokyo, new Date(at('2027-01-01', '08')));
  assert.deepEqual(days.map((d) => [d.max, d.min]), [['15', null], ['12', '3']]);
});

test('古すぎる予報と、ない地域は出さない', () => {
  assert.throws(() => readForecast(evening, tokyo, new Date(at('2027-01-09', '08'))));
  assert.throws(() => readForecast(evening, { area: '999999', station: '44132' }, new Date(at('2026-12-31', '20'))));
});

test('地点を並べ、同じ予報は読み直さない', async () => {
  const stations = { 130000: [{ class10: '130010', amedas: ['44132', '00000'] }] };
  assert.deepEqual(listPlaces(evening, stations, '130000'), [{ area: '130010', station: '44132', name: '東京地方(東京)' }]);
  const urls = [];
  const weather = new Weather(async (url) => { urls.push(url); return url.includes('const') ? stations : evening; });
  await weather.places('130000');
  await weather.places('130000');
  assert.equal(urls.length, 2);
  await assert.rejects(async () => weather.places('../x'));
});
