'use strict';

const { desktopCapturer } = require('electron');

// 他のアプリの窓を映す許可を、本人が選んだ窓だけに出す。
//
// Mac(15以降)では、OSが用意した窓を選ぶ画面を使う。アプリ側は選ばれた窓しか見られない。
// それ以外では、窓の一覧を画面に出して選んでもらう(pick がその役目で、やめたら null を返す)。
function allowWindowCapture(session, getWindow, pick) {
  session.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const window = getWindow();
      if (!window || request.frame !== window.webContents.mainFrame) return callback(null);
      const found = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 320, height: 200 } });
      const sources = found.filter((s) => s.id !== window.getMediaSourceId());
      const id = await pick(sources.map((s) => ({ id: s.id, name: s.name, image: s.thumbnail.toDataURL() })));
      const source = sources.find((s) => s.id === id);
      callback(source ? { video: source } : null);
    } catch {
      callback(null);
    }
  }, { useSystemPicker: true });
}

module.exports = { allowWindowCapture };
