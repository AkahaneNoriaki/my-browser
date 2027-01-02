'use strict';

// 時計の部品で使う、都市の一覧と時刻の計算。夏時間は、OSに依らず内蔵の時差の資料で自動的に反映される。
const Clock = (() => {
  const CITIES = [
    ['東京', 'Asia/Tokyo'], ['ソウル', 'Asia/Seoul'], ['北京・上海', 'Asia/Shanghai'], ['台北', 'Asia/Taipei'],
    ['香港', 'Asia/Hong_Kong'], ['マニラ', 'Asia/Manila'], ['シンガポール', 'Asia/Singapore'], ['バンコク', 'Asia/Bangkok'],
    ['ハノイ・ホーチミン', 'Asia/Ho_Chi_Minh'], ['ジャカルタ', 'Asia/Jakarta'], ['デリー', 'Asia/Kolkata'], ['カトマンズ', 'Asia/Kathmandu'],
    ['ドバイ', 'Asia/Dubai'], ['イスタンブール', 'Europe/Istanbul'], ['カイロ', 'Africa/Cairo'], ['ナイロビ', 'Africa/Nairobi'],
    ['ヨハネスブルグ', 'Africa/Johannesburg'], ['モスクワ', 'Europe/Moscow'], ['ヘルシンキ', 'Europe/Helsinki'], ['アテネ', 'Europe/Athens'],
    ['ベルリン', 'Europe/Berlin'], ['パリ', 'Europe/Paris'], ['ローマ', 'Europe/Rome'], ['マドリード', 'Europe/Madrid'],
    ['ロンドン', 'Europe/London'], ['サンパウロ', 'America/Sao_Paulo'], ['ブエノスアイレス', 'America/Argentina/Buenos_Aires'],
    ['ニューヨーク', 'America/New_York'], ['トロント', 'America/Toronto'], ['シカゴ', 'America/Chicago'], ['メキシコシティ', 'America/Mexico_City'],
    ['デンバー', 'America/Denver'], ['ロサンゼルス', 'America/Los_Angeles'], ['バンクーバー', 'America/Vancouver'], ['アンカレジ', 'America/Anchorage'],
    ['ホノルル', 'Pacific/Honolulu'], ['オークランド', 'Pacific/Auckland'], ['シドニー', 'Australia/Sydney'], ['ブリスベン', 'Australia/Brisbane'],
    ['パース', 'Australia/Perth'],
  ].map(([name, zone]) => ({ name, zone }));

  const formats = new Map();
  // その時間帯での時計の読みを、UTCの日時として返す。引き算で時差や日付の違いが分かる。
  function wallClock(now, zone) {
    if (!formats.has(zone)) {
      formats.set(zone, new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
      }));
    }
    const part = Object.fromEntries(formats.get(zone).formatToParts(now).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
  }

  // zone の今の時刻と、home から見た日付の違いと時差。
  function read(now, zone, home) {
    const wall = wallClock(now, zone);
    const base = wallClock(now, home);
    const time = new Date(wall);
    const days = Math.floor(wall / 864e5) - Math.floor(base / 864e5);
    const minutes = Math.round((wall - base) / 6e4);
    const size = Math.abs(minutes);
    const gap = [size >= 60 && `${Math.floor(size / 60)}時間`, size % 60 && `${size % 60}分`].filter(Boolean).join('');
    return {
      hour: time.getUTCHours(),
      minute: time.getUTCMinutes(),
      second: time.getUTCSeconds(),
      day: { '-1': '昨日', 1: '明日' }[days] ?? '',
      gap: gap ? `${minutes < 0 ? '−' : '+'}${gap}` : '時差なし',
    };
  }

  return { CITIES, read };
})();

if (typeof module !== 'undefined') module.exports = Clock;
