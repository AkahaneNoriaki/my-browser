'use strict';

// 気象庁ホームページの予報を読む。登録もAPIキーも要らない。
// 正式な外部向けAPIではなく、形式が予告なく変わることがあるため、読めないときは例外にする。
const BASE = 'https://www.jma.go.jp/bosai/forecast';
const KEEP_MS = 60 * 60 * 1000; // 予報の発表は1日3回ほどなので、1時間は同じ内容を使い回す

// 予報区のコードと名前。
const OFFICES = {
  '011000': '北海道 宗谷', '012000': '北海道 上川・留萌', '013000': '北海道 網走・北見・紋別', '014030': '北海道 十勝',
  '014100': '北海道 釧路・根室', '015000': '北海道 胆振・日高', '016000': '北海道 石狩・空知・後志', '017000': '北海道 渡島・檜山',
  '020000': '青森県', '030000': '岩手県', '040000': '宮城県', '050000': '秋田県', '060000': '山形県', '070000': '福島県',
  '080000': '茨城県', '090000': '栃木県', '100000': '群馬県', '110000': '埼玉県', '120000': '千葉県', '130000': '東京都',
  '140000': '神奈川県', '150000': '新潟県', '160000': '富山県', '170000': '石川県', '180000': '福井県', '190000': '山梨県',
  '200000': '長野県', '210000': '岐阜県', '220000': '静岡県', '230000': '愛知県', '240000': '三重県', '250000': '滋賀県',
  '260000': '京都府', '270000': '大阪府', '280000': '兵庫県', '290000': '奈良県', '300000': '和歌山県', '310000': '鳥取県',
  '320000': '島根県', '330000': '岡山県', '340000': '広島県', '350000': '山口県', '360000': '徳島県', '370000': '香川県',
  '380000': '愛媛県', '390000': '高知県', '400000': '福岡県', '410000': '佐賀県', '420000': '長崎県', '430000': '熊本県',
  '440000': '大分県', '450000': '宮崎県', '460100': '鹿児島県(奄美を除く)', '460040': '鹿児島県 奄美', '471000': '沖縄県 沖縄本島',
  '472000': '沖縄県 大東島', '473000': '沖縄県 宮古島', '474000': '沖縄県 八重山',
};
// 隣の予報区のデータにまとめて載っている地域。
const INCLUDED_IN = { '014030': '014100', '460040': '460100' };

// 日本時間の日付(2027-01-01 の形)。パソコンの時差設定に左右されないようにする。
function dateInJapan(time) {
  return new Date(time.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// 予報区の中から選べる場所。気温の地点ごとに1つ。stations は予報区のコード → 地点の一覧。
function listPlaces(forecast, stations, office) {
  const [weather, , temperature] = forecast[0].timeSeries;
  return stations[office].flatMap(({ class10, amedas }) => {
    const area = weather.areas.find((a) => a.area.code === class10)?.area;
    return amedas.map((code) => {
      const station = temperature.areas.find((a) => a.area.code === code)?.area;
      return area && station && { area: area.code, station: station.code, name: `${area.name}(${station.name})` };
    }).filter(Boolean);
  });
}

// 今日と明日の予報を取り出す。予報の中身は変えず、気象庁の発表どおりに見せる。
function readForecast(forecast, { area, station }, now = new Date()) {
  const { reportDatetime, timeSeries: [weather, rain, temperature] } = forecast[0];
  const find = (series, code) => {
    const found = series.areas.find((a) => a.area.code === code);
    if (!found) throw new Error('選んだ地域の予報がありません');
    return found;
  };
  const weathers = find(weather, area).weathers;
  const pops = find(rain, area).pops;
  const temps = find(temperature, station).temps;
  const today = dateInJapan(now);
  const tomorrow = dateInJapan(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  const issued = reportDatetime.slice(0, 10);

  const days = [[today, '今日'], [tomorrow, '明日']].flatMap(([date, label]) => {
    const index = weather.timeDefines.findIndex((t) => t.startsWith(date));
    if (index < 0) return [];
    const temp = (hour) => temps[temperature.timeDefines.findIndex((t) => t.startsWith(`${date}T${hour}`))] || null;
    const chances = pops.filter((p, i) => p !== '' && rain.timeDefines[i].startsWith(date)).map(Number);
    return [{
      label,
      text: weathers[index].replace(/\s+/g, ' ').trim(),
      max: temp('09'),
      min: date === issued ? null : temp('00'), // 発表当日の0時の欄には、最低気温ではない値が入る
      rain: chances.length ? Math.max(...chances) : null,
    }];
  });
  if (!days.length) throw new Error('今日の予報がまだありません');
  return { reportedAt: reportDatetime, days };
}

class Weather {
  constructor(fetchJson) {
    this.fetchJson = fetchJson;
    this.cache = new Map(); // URL → { time, data }
  }

  async #get(url) {
    const kept = this.cache.get(url);
    if (kept && Date.now() - kept.time < KEEP_MS) return kept.data;
    try {
      const data = await this.fetchJson(url);
      this.cache.set(url, { time: Date.now(), data });
      return data;
    } catch (error) {
      if (kept) return kept.data; // 一時的に読めないときは、前の発表を見せておく
      throw error;
    }
  }

  #forecast(office) {
    if (!Object.hasOwn(OFFICES, office)) throw new Error('地域の指定が正しくありません');
    return this.#get(`${BASE}/data/forecast/${INCLUDED_IN[office] ?? office}.json`);
  }

  offices() {
    return Object.entries(OFFICES).sort().map(([code, name]) => ({ code, name }));
  }

  async places(office) {
    const [forecast, stations] = await Promise.all([this.#forecast(office), this.#get(`${BASE}/const/forecast_area.json`)]);
    return listPlaces(forecast, stations, office);
  }

  async read(place) {
    return readForecast(await this.#forecast(place.office), place);
  }
}

module.exports = { Weather, listPlaces, readForecast };
