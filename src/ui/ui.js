'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const board = $('#board');
const tiles = new Map(); // 枠のid → 要素
const streams = new Map(); // 窓を映す枠のid → 映像
const cleanups = new Map(); // 部品の枠のid → 後片付け
let picking = null; // 映す窓を選んでいる枠のid
let placed = []; // 保存されている枠の位置。[{ id, rect }]
let arranging = null; // 枠を動かしている間だけ入る

// 各サイトは画面の上に重ねて表示されるので、枠の位置をそのつど本体へ伝える。
function sendLayout() {
  const layout = {};
  // 動かしている間はサイトを隠す。サイトの上ではマウスの動きを受け取れず、枠の見本も見えないため。
  if (arranging) {
    window.browser.layout(layout);
    return;
  }
  for (const [id, element] of tiles) {
    const rect = $('.body', element).getBoundingClientRect();
    const x = Math.round(rect.left);
    const y = Math.round(rect.top);
    layout[id] = {
      x,
      y,
      width: Math.max(0, Math.round(rect.right) - x),
      height: Math.max(0, Math.round(rect.bottom) - y),
    };
  }
  window.browser.layout(layout);
}

function showInfo(id, info) {
  const element = tiles.get(id);
  if (!element || !info) return;
  const input = $('.address input', element);
  if (document.activeElement !== input && info.url) input.value = info.url;
  element.setAttribute('aria-label', info.title);
  $('.body', element).dataset.title = info.title || info.url;
  element.classList.toggle('loading', info.loading);
  $('[data-action=back]', element).disabled = !info.canGoBack;
  $('.error', element).textContent = info.error
    ? `ページを開けませんでした。\nURLと通信状態を確かめて、↻ を押してください。\n(${info.error})`
    : '';
}

function showRects(rects) {
  for (const [id, rect] of rects) {
    for (const key of ['x', 'y', 'w', 'h']) tiles.get(id).style.setProperty(`--${key}`, rect[key]);
  }
}

// 枠を動かす、または大きさを変える。つかんだ時点の配置をもとに毎回計算し直すので、
// 通り道の枠は元のまま残り、放した所だけが配置に反映される。
// edge は引いている端(n s e w の組み合わせ)。空なら移動。
function startArranging(id, edge, cursor) {
  const { rect } = placed.find((t) => t.id === id);
  arranging = { id, edge, start: rect, rect };
  tiles.get(id).classList.add('active');
  document.body.style.cursor = cursor;
  document.body.classList.add('arranging');
  sendLayout();
}

function arrangeBy(dx, dy) {
  const { id, edge, start } = arranging;
  const { SIZE, MIN } = Arrange;
  const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
  const axis = (position, length, delta, min, back, forward) => {
    const end = position + length;
    if (!edge) return [clamp(position + delta, 0, SIZE - length), length];
    if (edge.includes(back)) {
      const next = clamp(position + delta, 0, Math.max(0, end - min));
      return [next, end - next];
    }
    if (edge.includes(forward)) return [position, clamp(length + delta, Math.min(min, SIZE - position), SIZE - position)];
    return [position, length];
  };
  const [x, w] = axis(start.x, start.w, dx, MIN.w, 'w', 'e');
  const [y, h] = axis(start.y, start.h, dy, MIN.h, 'n', 's');
  const rects = Arrange.place(placed, id, { x, y, w, h }, !edge);
  if (!rects) return; // 置けない所では、直前に置けた位置のまま待つ
  arranging.rect = rects.get(id);
  showRects(rects);
}

function endArranging() {
  tiles.get(arranging.id)?.classList.remove('active');
  document.body.style.cursor = '';
  document.body.classList.remove('arranging');
  arranging = null;
}

function cancelArranging() {
  endArranging();
  showRects(new Map(placed.map((t) => [t.id, t.rect])));
  sendLayout();
}

async function finishArranging() {
  const { id, edge, start, rect } = arranging;
  if (['x', 'y', 'w', 'h'].every((key) => rect[key] === start[key])) {
    cancelArranging();
    return;
  }
  endArranging();
  await run('place', id, rect, !edge);
}

function bindArranging(element, id) {
  for (const edge of ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se']) {
    const handle = document.createElement('div');
    handle.className = 'edge';
    handle.dataset.edge = edge;
    element.append(handle);
    bindDrag(handle, id, edge);
  }
  bindDrag($('header', element), id, '');

  const grip = $('.grip', element);
  const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  let timer = null;
  let moved = [0, 0];
  const finish = () => {
    clearTimeout(timer);
    timer = null;
    if (arranging?.id === id && arranging.keyboard) finishArranging();
  };
  grip.addEventListener('blur', finish);
  grip.addEventListener('keydown', (event) => {
    const step = steps[event.key];
    if (!step || (arranging && !arranging.keyboard)) return;
    event.preventDefault();
    const edge = event.shiftKey ? 'se' : '';
    if (arranging && arranging.edge !== edge) return; // 移動と大きさの変更は、ひと区切りずつ行う
    if (!arranging) {
      startArranging(id, edge, '');
      arranging.keyboard = true;
      moved = [0, 0];
    }
    moved = [moved[0] + step[0], moved[1] + step[1]];
    arrangeBy(...moved);
    clearTimeout(timer);
    timer = setTimeout(finish, 700); // 続けて押している間は、まとめて1回の操作にする
  });
}

function bindDrag(handle, id, edge) {
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || arranging) return;
    if (event.target.closest('button:not(.grip), input')) return;
    const { clientX, clientY, pointerId } = event;
    handle.setPointerCapture(pointerId);
    // サイトを隠した瞬間に、ボタンを離したような動きが1回だけ届くことがある。続いたときだけ、離したとみなす。
    let released = 0;
    const move = (next) => {
      released = next.buttons & 1 ? 0 : released + 1;
      if (released === 1) return;
      if (released > 1) {
        stop(finishArranging);
        return;
      }
      const dx = next.clientX - clientX;
      const dy = next.clientY - clientY;
      if (!arranging) {
        if (Math.hypot(dx, dy) < 4) return; // 押しただけでは動かさない
        startArranging(id, edge, edge ? getComputedStyle(handle).cursor : 'grabbing');
      }
      arrangeBy(Math.round((dx * Arrange.SIZE) / board.clientWidth), Math.round((dy * Arrange.SIZE) / board.clientHeight));
    };
    const stop = (finish) => {
      listening.abort();
      if (arranging?.id === id) finish();
    };
    const listening = new AbortController();
    const { signal } = listening;
    window.addEventListener('pointermove', move, { signal });
    window.addEventListener('pointerup', () => stop(finishArranging), { signal });
    window.addEventListener('pointercancel', () => stop(cancelArranging), { signal });
    window.addEventListener('keydown', (key) => key.key === 'Escape' && stop(cancelArranging), { signal });
  });
}

async function run(name, ...args) {
  const result = await window.browser.action(name, ...args);
  $('#message').textContent = result.error;
  render(result);
  return result.error ? null : result;
}

const buttons = {
  back: (id) => run('back', id),
  reload: (id) => run('reload', id),
  home: (id) => run('home', id),
  remove: (id) => run('remove', id),
  pick: (id) => startMirror(id),
  show: (id) => run('showWindow', id),
};

function bindActions(element, id) {
  for (const button of element.querySelectorAll('[data-action]')) {
    button.addEventListener('click', () => buttons[button.dataset.action](id));
  }
}

function stopMirror(id) {
  for (const track of streams.get(id)?.getTracks() ?? []) track.stop();
  streams.delete(id);
}

// 映していないときの枠。説明と「表示する窓を選ぶ」だけを見せる。
function showGuide(id, text) {
  const element = tiles.get(id);
  if (!element) return;
  element.classList.remove('live');
  $('.guide', element).hidden = false;
  $('video', element).hidden = true;
  $('.choices', element).hidden = true;
  $('.error', element).textContent = text;
}

// 本人が選んだ窓の映像を枠に出す。映すだけで、録画も保存もしない。
async function startMirror(id) {
  if (picking) return;
  picking = id;
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 15 } }, audio: false });
  } catch (error) {
    console.warn(error);
  }
  picking = null;
  const element = tiles.get(id);
  if (!stream || !element) {
    for (const track of stream?.getTracks() ?? []) track.stop();
    if (!streams.has(id)) showGuide(id, 'まだ窓を選んでいません。');
    else showStream(id);
    return;
  }
  stopMirror(id);
  streams.set(id, stream);
  stream.getVideoTracks()[0].addEventListener('ended', () => {
    if (streams.get(id) !== stream) return;
    stopMirror(id);
    showGuide(id, '表示していた窓が閉じました。');
  });
  showStream(id);
}

function showStream(id) {
  const element = tiles.get(id);
  const video = $('video', element);
  element.classList.add('live');
  $('.choices', element).hidden = true;
  if (video.srcObject !== streams.get(id)) video.srcObject = streams.get(id);
  video.hidden = false;
  video.play().catch(() => {}); // 直後に枠が動いたときの中断。動いた後に再生し直す
}

// OSに窓を選ぶ画面がないときだけ呼ばれ、枠の中に一覧を出す。
function showChoices(windows) {
  const element = tiles.get(picking);
  if (!element) {
    window.browser.action('windowPicked', null);
    return;
  }
  const choose = (sourceId) => window.browser.action('windowPicked', sourceId);
  const list = windows.map(({ id, name, image }) => {
    const button = document.createElement('button');
    const picture = document.createElement('img');
    const label = document.createElement('span');
    picture.alt = '';
    picture.src = image;
    label.textContent = name;
    button.append(picture, label);
    button.addEventListener('click', () => choose(id));
    return button;
  });
  const cancel = document.createElement('button');
  cancel.textContent = 'やめる';
  cancel.addEventListener('click', () => choose(null));
  element.classList.remove('live');
  $('.guide', element).hidden = true;
  $('video', element).hidden = true;
  const choices = $('.choices', element);
  choices.replaceChildren(...list, cancel);
  choices.hidden = false;
}

function createWindowTile({ id, app }) {
  const element = $('#window-tile').content.firstElementChild.cloneNode(true);
  element.setAttribute('aria-label', `${app.name} の窓`);
  $('.title', element).textContent = app.name;
  $('header [data-action=show]', element).textContent = `${app.name} を前に出す`;
  $('.hint', element).textContent = `クリックで ${app.name} を前に出す`;
  $('.error', element).textContent = `${app.name} の窓を、ここに表示します。`;
  $('.guide [data-action=show]', element).textContent = `${app.name} をまだ開いていなければ、ここから開く`;
  $('video', element).addEventListener('click', () => run('showWindow', id));
  bindActions(element, id);
  return element;
}

function createWidgetTile({ id, widget, data }) {
  const element = $('#widget-tile').content.firstElementChild.cloneNode(true);
  const body = $('.body', element);
  const remove = $('.remove', element);
  const definition = Object.hasOwn(WIDGETS, widget) ? WIDGETS[widget] : null;
  const title = $('.title', element);
  title.textContent = definition?.name ?? '使えない部品';
  element.setAttribute('aria-label', title.textContent);
  const save = async (next) => {
    try {
      await window.browser.saveWidget(id, next);
      title.textContent = definition.name;
    } catch {
      title.textContent = `${definition.name}(保存できませんでした)`;
    }
  };
  const cleanup = definition?.create(body, data, save, $('.tools', element), id);
  if (cleanup) cleanups.set(id, cleanup);

  // 中身があるときは、うっかり消さないよう、もう一度押してもらう。
  const reset = () => {
    remove.classList.remove('confirm');
    remove.textContent = '✕';
  };
  remove.addEventListener('blur', reset);
  remove.addEventListener('click', () => {
    const question = definition?.confirmRemove?.(body);
    if (remove.classList.contains('confirm') || !question) {
      run('remove', id, remove.textContent === LOSE);
      return;
    }
    remove.classList.add('confirm');
    remove.textContent = question;
    remove.focus();
  });
  bindActions(element, id);
  return element;
}

function createTile(tile) {
  const create = { web: createWebTile, window: createWindowTile, widget: createWidgetTile }[tile.type];
  const element = create(tile);
  bindArranging(element, tile.id);
  return element;
}

function createWebTile(tile) {
  const element = $('#tile').content.firstElementChild.cloneNode(true);
  const input = $('.address input', element);
  input.value = tile.url;
  bindActions(element, tile.id);
  $('.address', element).addEventListener('submit', async (event) => {
    event.preventDefault();
    if (await run('setUrl', tile.id, input.value)) input.blur();
  });
  input.addEventListener('focus', () => input.select());
  return element;
}

function createApp({ id, name, icon }) {
  const element = $('#app').content.firstElementChild.cloneNode(true);
  const open = $('.open', element);
  const remove = $('.remove', element);
  $('.name', element).textContent = name;
  $('img', element).hidden = !icon;
  if (icon) $('img', element).src = icon;
  open.title = `${name} を別の窓で開く`;
  open.addEventListener('click', () => run('openApp', id));
  const mirror = $('.mirror', element);
  mirror.title = `${name} の窓を、ブラウザ内に表示する`;
  mirror.setAttribute('aria-label', `${name} の窓をブラウザ内に表示`);
  mirror.addEventListener('click', async () => {
    const result = await run('addWindow', id);
    if (result) startMirror(result.board.tiles.at(-1).id); // 続けて窓を選べるようにする
  });
  remove.title = `${name} を一覧から外す(アプリは消えません)`;
  remove.setAttribute('aria-label', `${name} を一覧から外す`);
  remove.addEventListener('click', () => run('removeApp', id));
  return element;
}

function renderApps(list) {
  const key = JSON.stringify(list.map((a) => a.id));
  const bar = $('#apps');
  if (bar.dataset.key === key) return; // 変わらないときは作り直さず、キー操作の位置を保つ
  bar.dataset.key = key;
  for (const element of bar.querySelectorAll('.app')) element.remove();
  $('#add-app').before(...list.map(createApp));
}

function render({ board: data, info, apps, canUndo }) {
  renderApps(apps);
  const ids = new Set(data.tiles.map((t) => t.id));
  if (arranging && !ids.has(arranging.id)) endArranging();
  for (const [id, element] of tiles) {
    if (ids.has(id)) continue;
    element.remove();
    tiles.delete(id);
    stopMirror(id);
    cleanups.get(id)?.();
    cleanups.delete(id);
    if (picking === id) window.browser.action('windowPicked', null);
  }
  for (const tile of data.tiles) {
    if (!tiles.has(tile.id)) {
      tiles.set(tile.id, createTile(tile));
      board.append(tiles.get(tile.id));
    }
    showInfo(tile.id, info[tile.id]);
  }
  placed = data.tiles.map(({ id, rect }) => ({ id, rect }));
  if (!arranging) showRects(new Map(placed.map((t) => [t.id, t.rect])));
  $('#undo').disabled = !canUndo;
  $('#empty').hidden = data.tiles.length > 0;
  sendLayout();
}

$('#toolbar').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = $('#add-input');
  if (input.value.trim() && await run('add', input.value)) input.value = '';
});
for (const button of document.querySelectorAll('#tidy button[value]')) {
  button.title = `すべての枠を、横に${button.value}つずつ並べ直す`;
  button.addEventListener('click', () => run('tidy', Number(button.value)));
}
$('#undo').addEventListener('click', () => run('undo'));
for (const [widget, { name }] of Object.entries(WIDGETS)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = `＋ ${name}`;
  button.title = `${name}の部品を追加する`;
  button.addEventListener('click', () => run('addWidget', widget));
  $('#widgets').append(button);
}
const dark = window.matchMedia('(prefers-color-scheme: dark)');
function showTheme() {
  $('#theme').textContent = dark.matches ? '☀ 明るくする' : '☾ 暗くする';
}
dark.addEventListener('change', showTheme);
showTheme();
$('#theme').title = 'マイブラウザの中だけの明るさを変える(メニューの「表示」で、パソコンの設定に合わせることもできます)';
$('#theme').addEventListener('click', () => run('setTheme', dark.matches ? 'light' : 'dark'));
$('#add-app').addEventListener('click', () => run('addApp'));
window.addEventListener('resize', sendLayout);
window.browser.onPickWindow(showChoices);
window.browser.onTileInfo(showInfo);
window.browser.snapshot().then(render);
