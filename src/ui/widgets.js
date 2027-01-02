'use strict';

const LOSE = '中身ごと消す'; // この言葉で確かめたときだけ、残らない中身があっても外す

// マイブラウザ自体が持つ小さな部品。足すときは、ここに1つ書き加える。
//   name    … 追加ボタンと枠に出す名前
//   create  … 枠の中身を作る。data は前回保存した内容、save(data) で保存する
//             tools は枠の上の帯で、ボタンを足せる
//             不要になったときの後片付けがあれば、その関数を返す
//             id は枠の番号
//   confirmRemove … 外す前に確かめたいとき、ボタンに出す言葉を返す(省略か空なら、確認なしで外せる)
const WIDGETS = {
  clock: {
    name: '時計',
    create(body, data, save, tools) {
      const LOOKS = { analog: '針(秒針つき)', digital: '数字', seconds: '数字と秒' };
      const MAX_PLACES = 8;
      const home = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const places = [
        { key: 'home', name: home === 'Asia/Tokyo' ? '日本' : 'この場所', zone: home },
        ...Clock.CITIES.filter((c) => c.zone !== home).map((c) => ({ key: c.zone, ...c })),
      ];
      let look = Object.hasOwn(LOOKS, data.look) ? data.look : 'analog';
      let chosen = (data.places ?? ['home']).filter((key) => places.some((p) => p.key === key));

      const make = (tag, className, text = '') => {
        const element = document.createElement(tag);
        element.className = className;
        element.textContent = text;
        return element;
      };
      const button = (text, onClick) => {
        const element = make('button', '', text);
        element.type = 'button';
        element.addEventListener('click', onClick);
        return element;
      };

      const draw = (tag, attributes) => {
        const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
        return element;
      };
      // 文字盤。中心が原点、半径が50。
      function createFace() {
        const face = draw('svg', { class: 'face', viewBox: '-50 -50 100 100', 'aria-hidden': 'true' });
        face.append(draw('circle', { r: 48.5, class: 'plate' }));
        for (let i = 0; i < 60; i++) {
          face.append(draw('line', { y1: -46, y2: i % 5 ? -44 : -39, class: i % 5 ? 'tick' : 'tick hour', transform: `rotate(${i * 6})` }));
        }
        const hands = [['hour-hand', 5, -25], ['minute-hand', 7, -37], ['second-hand', 10, -41]].map(([name, y1, y2]) => draw('line', { y1, y2, class: name }));
        face.append(...hands, draw('circle', { r: 2.2, class: 'pin' }));
        return { face, hands };
      }

      const box = make('div', 'clock');
      let items = [];
      let single = true;

      function build() {
        const shown = chosen.length ? chosen.map((key) => places.find((p) => p.key === key)) : [places[0]];
        single = shown.length === 1 && shown[0].key === 'home'; // 手元の時計が1つだけなら、場所の名前は出さない
        items = shown.map((place) => {
          const item = { place, element: make('div', 'clock-item'), time: make('time', ''), note: make('span', '') };
          if (!single) item.element.append(make('b', '', place.name));
          if (look === 'analog') {
            Object.assign(item, createFace());
            item.element.append(item.face);
            if (!single) item.note.append(item.time, ' ');
          } else {
            item.element.append(item.time);
          }
          item.detail = make('span', '');
          item.note.append(item.detail);
          item.element.append(item.note);
          return item;
        });
        box.className = `clock ${look === 'analog' ? 'analog' : ''}`;
        box.replaceChildren(...items.map((item) => item.element));
        update();
        fit();
      }

      // 並べ方を変えながら、文字が一番大きくなる列の数を選ぶ。width と height は1つ分の大きさ(文字の大きさの何倍か)。
      function fit() {
        const width = { digital: 4.2, seconds: 5.4, analog: 4.1 }[look];
        const height = look === 'analog' ? (single ? 3.9 : 4.7) : (single ? 2.1 : 2.5);
        let best = { size: 0, columns: 1 };
        for (let columns = 1; columns <= items.length; columns++) {
          const size = Math.min(body.clientWidth / columns / width, body.clientHeight / Math.ceil(items.length / columns) / height);
          if (size > best.size) best = { size, columns };
        }
        box.style.fontSize = `${best.size}px`;
        box.style.gridTemplateColumns = `repeat(${best.columns}, auto)`;
      }

      const dateFormat = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
      const shortDate = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' });
      const write = (element, text) => {
        if (element.textContent !== text) element.textContent = text;
      };
      function update() {
        const now = new Date();
        for (const { place, time, detail, element, hands } of items) {
          const { hour, minute, second, day, gap } = Clock.read(now, place.zone, home);
          const two = (n) => String(n).padStart(2, '0');
          write(time, `${hour}:${two(minute)}${look === 'seconds' ? `:${two(second)}` : ''}`);
          const date = single ? dateFormat : shortDate;
          write(detail, place.key === 'home' ? date.format(now) : `${day} ${gap}`.trim());
          if (!hands) continue;
          const night = hour < 6 || hour >= 18;
          element.classList.toggle('night', !single && night);
          element.classList.toggle('day', !single && !night);
          const angles = [(hour % 12) * 30 + minute / 2, minute * 6 + second / 10, second * 6];
          hands.forEach((hand, i) => hand.setAttribute('transform', `rotate(${angles[i]})`));
        }
      }

      // 見た目と都市を選ぶ画面。選ぶたびに保存する。
      const panel = make('div', 'clock-settings');
      const settings = button('設定', () => (panel.isConnected ? close() : open()));
      settings.title = '時計の見た目と、表示する都市を選ぶ';
      tools.append(settings);
      function close() {
        settings.textContent = '設定';
        body.replaceChildren(box);
        build();
      }
      function open() {
        settings.textContent = '時計に戻る';
        const looks = make('div', 'clock-choices');
        const cities = make('div', 'clock-choices');
        const mark = () => {
          for (const element of looks.children) element.setAttribute('aria-pressed', String(element.value === look));
          for (const element of cities.children) {
            const on = chosen.includes(element.value);
            element.setAttribute('aria-pressed', String(on));
            element.disabled = !on && chosen.length >= MAX_PLACES;
          }
        };
        const change = () => {
          save({ look, places: chosen });
          mark();
        };
        for (const [key, name] of Object.entries(LOOKS)) {
          const choice = button(name, () => { look = key; change(); });
          choice.value = key;
          looks.append(choice);
        }
        for (const { key, name } of places) {
          const choice = button(name, () => {
            chosen = chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key];
            change();
          });
          choice.value = key;
          cities.append(choice);
        }
        mark();
        panel.replaceChildren(make('p', 'weather-head', '見た目'), looks, make('p', 'weather-head', `表示する場所(選んだ順に並びます。${MAX_PLACES}つまで)`), cities);
        body.replaceChildren(panel);
      }

      close();
      const resized = new ResizeObserver(fit);
      resized.observe(body);
      let timer;
      const tick = () => {
        update();
        timer = setTimeout(tick, 1000 - (Date.now() % 1000)); // 秒の変わり目に合わせる
      };
      tick();
      return () => {
        clearTimeout(timer);
        resized.disconnect();
      };
    },
  },

  memo: {
    name: 'メモ',
    create(body, data, save, tools, id) {
      const input = document.createElement('textarea');
      input.className = 'memo';
      input.placeholder = 'ここに書くと、自動で保存されます。';
      input.setAttribute('aria-label', 'メモ');
      input.spellcheck = false;
      input.value = data.text ?? '';
      const note = document.createElement('div');
      note.className = 'memo-note';
      note.setAttribute('role', 'status');
      const box = document.createElement('div');
      box.className = 'memo-box';
      box.append(note, input);
      body.append(box);

      const button = (text, onClick, main) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.textContent = text;
        if (main) element.className = 'primary';
        element.addEventListener('click', onClick);
        return element;
      };
      let state = { status: 'none' };
      let isOpen = false; // 保存先の画面を開いているか
      const place = button('保存先', () => { isOpen = !isOpen; show(); });
      place.className = 'memo-place';
      tools.append(place);

      const replace = async (text) => {
        const position = input.selectionStart;
        input.value = text;
        if (document.activeElement === input) input.setSelectionRange(position, position);
        await save({ text });
      };
      const ask = async (name, value) => {
        const before = input.value;
        let next = await window.browser.memo(name, id, value);
        // ファイルだけが新しいときは取り込む。待っている間に書き足されていたら、次に「両方に違う内容がある」となる。
        if (next.status === 'changed') {
          if (input.value === before) await replace(next.disk);
          next = { ...await window.browser.memo('sync', id), problem: next.problem };
        }
        state = next;
        show();
      };
      const sync = () => ask('sync').catch(console.warn);
      const act = (name) => () => {
        isOpen = false;
        ask(name).catch(console.warn);
      };

      let shown = '';
      function show() {
        const { status, name, path, mark, detail, problem, first } = state;
        input.dataset.status = status;
        place.textContent = status === 'none' ? '保存先' : `${{ saved: '', conflict: '⚠ ', offline: '⚠ ', missing: '⚠ ', error: '⚠ ' }[status] ?? ''}${name}`;
        place.title = path ? `保存先: ${path}` : 'メモを、選んだ場所のテキストファイルに保存する';
        const key = JSON.stringify([status, path, mark, detail, problem, isOpen]);
        if (key === shown) return; // 変わらないときは作り直さず、キー操作の位置を保つ
        shown = key;

        const move = button('別の場所に保存する', act('create'));
        const stop = button('ファイルへの保存をやめる', act('detach'));
        const use = (text) => async () => {
          const both = `${state.disk.trimEnd()}\n\n――― マイブラウザのメモ ―――\n${input.value}`;
          if (text === 'file') await replace(state.disk);
          if (text === 'both') await replace(both);
          await ask(text === 'file' ? 'sync' : 'accept', state.mark);
        };
        const kept = '書いた内容は、マイブラウザの中に残してあります。';
        const views = {
          conflict: () => [
            `${first ? `「${name}」には、すでに内容があります。` : `「${name}」が、ほかのアプリなどで書き換えられています。`}どちらも消さないように、ファイルへの保存を止めています。`,
            [button('両方をつなげて残す', use('both'), true), button('ファイルの内容にする', use('file')), button('このメモの内容にする', use('memo')), move, stop],
          ],
          offline: () => [`保存先のフォルダが見つかりません。外付けのディスクなら、つなぐと自動で保存を再開します。${kept}`, [button('今すぐ試す', sync), move, stop]],
          missing: () => [`「${name}」が見つかりません。移動か削除をされたようです。${kept}`, [button('同じ場所に作り直す', act('recreate'), true), move, stop]],
          error: () => [`「${name}」に保存できません。${detail}${kept}`, [button('今すぐ試す', sync), move, stop]],
          saved: () => isOpen && [`書くたびに、このファイルに保存しています。\n${path}`, [button('フォルダで見る', act('reveal')), move, button('今あるファイルを使う', act('open')), stop, button('閉じる', () => { isOpen = false; show(); })]],
          none: () => isOpen && ['今は、マイブラウザの中にだけ保存しています。テキストファイルを選ぶと、書くたびにそこにも保存します。', [button('新しいファイルに保存する', act('create'), true), button('今あるファイルを使う', act('open')), button('閉じる', () => { isOpen = false; show(); })]],
        };
        const view = views[status]?.();
        note.hidden = !view && !problem;
        note.classList.toggle('warning', Boolean(problem) || !['none', 'saved'].includes(status));
        const text = document.createElement('p');
        text.textContent = [problem, view && view[0]].filter(Boolean).join('\n');
        const row = document.createElement('div');
        row.append(...(view ? view[1] : [button('閉じる', () => { state.problem = ''; show(); })]));
        note.replaceChildren(text, row);
      }

      show();
      sync();
      let typing;
      input.addEventListener('input', () => {
        save({ text: input.value });
        clearTimeout(typing);
        if (state.status !== 'none') typing = setTimeout(sync, 500);
      });
      // ほかのアプリでの書き換えや、ディスクのつなぎ直しに気づくため、ときどき確かめる。
      const check = () => state.status !== 'none' && sync();
      const timer = setInterval(() => document.hasFocus() && check(), 5000);
      window.addEventListener('focus', check);
      return () => {
        clearTimeout(typing);
        clearInterval(timer);
        window.removeEventListener('focus', check);
      };
    },
    confirmRemove(body) {
      const input = body.querySelector('textarea');
      if (input.value.trim() === '') return '';
      return input.dataset.status === 'saved' ? '外す(ファイルは残る)' : LOSE;
    },
  },

  weather: {
    name: '天気',
    create(body, data, save) {
      let place = data.place ?? null;
      let closed = false;
      const box = document.createElement('div');
      box.className = 'weather';
      body.append(box);

      const make = (tag, className, text) => {
        const element = document.createElement(tag);
        element.className = className;
        element.textContent = text;
        return element;
      };
      const button = (className, text, onClick) => {
        const element = make('button', className, text);
        element.type = 'button';
        element.addEventListener('click', onClick);
        return element;
      };
      // 遅れて届いた返事で、後から開いた画面を上書きしないための番号。
      let turn = 0;
      const load = async (request, show, failed) => {
        const mine = ++turn;
        try {
          const result = await request;
          if (!closed && mine === turn) show(result);
        } catch (error) {
          console.warn(error);
          if (!closed && mine === turn) failed();
        }
      };

      const choose = (title, items, back) => {
        const head = make('p', 'weather-head', title);
        if (back) head.append(button('quiet', back.text, back.onClick));
        const list = make('div', 'weather-list', '');
        list.append(...items);
        box.replaceChildren(head, list);
      };
      const cancel = () => (place ? { text: 'やめる', onClick: showWeather } : null);

      function chooseOffice() {
        load(window.browser.weather('offices'), (offices) => {
          choose('地域を選んでください。', offices.map((o) => button('', o.name, () => choosePlace(o))), cancel());
        }, () => {});
      }

      function choosePlace(office) {
        box.replaceChildren(make('p', 'weather-head', `${office.name}の地点を調べています…`));
        const back = { text: '地域に戻る', onClick: chooseOffice };
        load(window.browser.weather('places', office.code), (places) => {
          choose(`${office.name}のどこですか。( )内は気温の地点です。`, places.map((p) => button('', p.name, () => {
            place = { office: office.code, area: p.area, station: p.station, name: `${office.name} ${p.name}` };
            save({ place });
            showWeather();
          })), back);
        }, () => choose('地点を読み込めませんでした。通信状態を確かめて、もう一度選んでください。', [], back));
      }

      // 文章に出てくる順に、天気の絵を2つまで並べる。
      const marks = (text) => [...new Set(text.match(/晴|くもり|雨|雪/g))].slice(0, 2)
        .map((word) => ({ 晴: '☀️', くもり: '☁️', 雨: '☔', 雪: '❄️' })[word]).join('');

      function showWeather() {
        box.replaceChildren(make('p', 'weather-head', `${place.name}の予報を読み込んでいます…`));
        refresh();
      }

      function refresh() {
        load(window.browser.weather('read', place), ({ days, reportedAt }) => {
          const row = make('div', 'weather-days', '');
          for (const day of days) {
            const column = make('div', 'weather-day', '');
            const temps = [day.max && `最高 ${day.max}℃`, day.min && `最低 ${day.min}℃`].filter(Boolean).join(' / ');
            const text = make('span', 'weather-text', day.text);
            text.title = day.text;
            column.append(make('strong', '', `${day.label} ${marks(day.text)}`), text, make('span', '', temps));
            if (day.rain !== null) column.append(make('span', '', `降水確率 ${day.rain}%`));
            row.append(column);
          }
          const time = `${Number(reportedAt.slice(8, 10))}日${Number(reportedAt.slice(11, 13))}時発表`;
          const foot = make('div', 'weather-foot', '');
          const change = button('quiet', `${place.name} を変える`, chooseOffice);
          const source = button('quiet', `${time} 出典：気象庁ホームページ(加工)`, () => window.browser.weather('source'));
          source.title = '気象庁ホームページの予報を加工して作成。押すと、元の予報をいつものブラウザで開きます';
          change.title = change.textContent;
          foot.append(change, source);
          box.replaceChildren(row, foot);
        }, () => {
          const note = make('p', 'weather-head', '予報を更新できませんでした。5分ごとにもう一度試します。');
          note.append(button('quiet', '今すぐ試す', showWeather), button('quiet', '地域を変える', chooseOffice));
          box.replaceChildren(note);
        });
      }

      if (place) showWeather();
      else chooseOffice();
      const timer = setInterval(() => {
        if (place && !box.querySelector('.weather-list')) refresh(); // 地域を選んでいる途中は邪魔しない
      }, 5 * 60 * 1000);
      return () => {
        closed = true;
        clearInterval(timer);
      };
    },
  },
};
