'use strict';

const SEARCH_URL = 'https://www.google.com/search?q=';

function isWebUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

// 入力欄の文字を開けるURLに変える。URLでなければ検索にする。開けないものは null。
function toUrl(input) {
  const text = String(input ?? '').trim();
  if (!text) return null;
  if (/^https?:\/\//i.test(text)) return isWebUrl(text) ? new URL(text).href : null;
  // file: や javascript: など、Web以外は開かない(localhost:3000 のようなポート指定は除く)。
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text)) return null;

  const host = text.split(/[/?#]/)[0];
  const isLocal = /^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?$/i.test(host);
  const looksLikeHost = !/\s/.test(text) && /^[^.]+(\.[^.]+)+$/.test(host);
  if (isLocal || looksLikeHost) {
    const url = `${isLocal ? 'http' : 'https'}://${text}`;
    if (isWebUrl(url)) return new URL(url).href;
  }
  return SEARCH_URL + encodeURIComponent(text);
}

module.exports = { toUrl, isWebUrl };
