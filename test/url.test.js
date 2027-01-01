'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { toUrl } = require('../src/main/url');

test('URLとして開く', () => {
  assert.equal(toUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(toUrl(' example.com '), 'https://example.com/');
  assert.equal(toUrl('example.com:8080/x'), 'https://example.com:8080/x');
  assert.equal(toUrl('localhost:3000'), 'http://localhost:3000/');
  assert.equal(toUrl('192.168.1.1/admin'), 'http://192.168.1.1/admin');
  assert.equal(toUrl('日本語.jp'), 'https://xn--wgv71a119e.jp/');
});

test('URLでなければ検索する', () => {
  assert.equal(toUrl('天気 東京'), 'https://www.google.com/search?q=' + encodeURIComponent('天気 東京'));
  assert.equal(toUrl('天気'), 'https://www.google.com/search?q=' + encodeURIComponent('天気'));
});

test('Web以外と空欄は開かない', () => {
  for (const bad of ['', '  ', null, 'javascript:alert(1)', 'file:///etc/passwd', 'https://']) {
    assert.equal(toUrl(bad), null, String(bad));
  }
});
