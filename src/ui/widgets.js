'use strict';

// マイブラウザ自体が持つ小さな部品。足すときは、ここに1つ書き加える。
//   name    … 追加ボタンと枠に出す名前
//   create  … 枠の中身を作る。data は前回保存した内容、save(data) で保存する
//             不要になったときの後片付けがあれば、その関数を返す
//   isEmpty … 消えて困る中身がないか(省略すると、確認なしで外せる)
const WIDGETS = {
  clock: {
    name: '時計',
    create(body) {
      const time = document.createElement('time');
      const date = document.createElement('span');
      const box = document.createElement('div');
      box.className = 'clock';
      box.append(time, date);
      body.append(box);
      const timeFormat = new Intl.DateTimeFormat('ja-JP', { hour: 'numeric', minute: '2-digit' });
      const dateFormat = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
      const update = () => {
        const now = new Date();
        time.textContent = timeFormat.format(now);
        date.textContent = dateFormat.format(now);
      };
      update();
      const timer = setInterval(update, 1000);
      return () => clearInterval(timer);
    },
  },

  memo: {
    name: 'メモ',
    create(body, data, save) {
      const input = document.createElement('textarea');
      input.className = 'memo';
      input.placeholder = 'ここに書くと、自動で保存されます。';
      input.setAttribute('aria-label', 'メモ');
      input.spellcheck = false;
      input.value = data.text ?? '';
      input.addEventListener('input', () => save({ text: input.value }));
      body.append(input);
    },
    isEmpty: (body) => body.querySelector('textarea').value.trim() === '',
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
