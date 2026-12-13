// 物語モード。index.html を ?story を付けて開くか、サイトマップの「領域間で齟齬」を選ぶと読み込まれる。
// 「▶ 領域間で齟齬の解説」は、「領域間で齟齬」を選んでいるあいだだけ出す。?story なしで読み込んだときは、このボタンだけを左上に出す。
// 「▶ 共通ナレーション」で画面の見方の説明を流し、「▶ 個別ケースごとの解説」で 4 本の解説から番号を選んで流す。
// ナレーションの音声に合わせて、画面の中の作り物のカーソルが動き、ボタンを押し、箱を回す。
// 押す・回すは、index.html が window.GC に出した口を通して、本物の操作と同じ処理を呼ぶ。
// 画面には 2 つの状態がある。どちらの状態かは、左下の札の色で分かるようにする（再生中は緑、停止中はグレー）。
//   再生中 … ナレーションが流れ、作り物のカーソルが操作する。本物のマウスとキーボードの操作は止める（「■ 止める」と Esc キーだけは効く）。
//   停止中 … ナレーションなしの、ふつうの画面。本物のマウスとキーボードで操作できる。作り物のカーソルとテロップの帯は出さない。
const GC = window.GC;
const HERE = new URL('./', import.meta.url);
// 台本は、開くたびにサーバーへ確かめる（古い台本がブラウザに残っていると、消した音声を探しにいって無音になる）
const {common, narrations, mismatch} = await fetch(new URL('narrations.json', HERE), {cache: 'no-cache'}).then(r => r.json());

// ---- 見た目
const full = new URLSearchParams(location.search).has('story');   // ?story で開いたか
const css = document.createElement('style');
css.textContent = `
#gc-block{position:fixed;inset:0;z-index:50;cursor:not-allowed}
#gc-block[hidden]{display:none}
#gc-cursor{position:fixed;left:0;top:0;z-index:80;pointer-events:none;width:30px;height:30px;transform:translate(-100px,-100px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
#gc-cursor[hidden]{display:none}
#gc-cursor svg{display:block;transition:transform .08s}
#gc-cursor.down svg{transform:scale(.86)}
.gc-ring{position:fixed;z-index:79;pointer-events:none;width:40px;height:40px;margin:-20px 0 0 -20px;border:3px solid #e2412b;border-radius:50%;animation:gc-ring .5s ease-out forwards}
@keyframes gc-ring{from{transform:scale(.3);opacity:1}to{transform:scale(1.3);opacity:0}}
#gc-panel{position:fixed;left:16px;bottom:16px;z-index:60;display:flex;flex-direction:column;align-items:flex-start;gap:6px;font:15px/1.4 Meiryo,"メイリオ","BIZ UDPGothic",sans-serif}
#gc-panel .row{display:flex;flex-direction:column;align-items:flex-start;gap:6px}
#gc-panel[hidden],#gc-mode[hidden]{display:none}
/* ?story でないときは、サイトマップや名札に重ならないよう、「戻る」の下に出す */
#gc-panel.top{top:128px;bottom:auto}
@media (max-width:700px){#gc-panel.top{top:auto;bottom:16px;left:16px!important}}
/* 狭い画面では、縦に並べるとテロップの帯が広がってキューブが隠れるので、横に並べる（入りきらないときだけ折り返す） */
@media (max-width:700px){#gc-panel .row{flex-direction:row;flex-wrap:wrap}}
#gc-mode{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:6px;font-weight:700;color:#fff;background:#77797c}
#gc-mode small{display:block;font-weight:400;font-size:13px}
#gc-mode::before{content:'';width:10px;height:10px;border-radius:50%;background:#fff}
#gc-mode.playing{background:#2e7d4f}
#gc-mode.playing::before{animation:gc-blink 1s steps(2,start) infinite}
#gc-mode.nudge,#gc-panel button.nudge{animation:gc-nudge .5s}
@keyframes gc-blink{to{visibility:hidden}}
@keyframes gc-nudge{0%,100%{transform:none}25%{transform:scale(1.12)}60%{transform:scale(.97)}}
#gc-hint{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:70;max-width:90vw;padding:10px 18px;border-radius:8px;background:#3a3c40;color:#fff;
  font:700 17px/1.5 Meiryo,"メイリオ","BIZ UDPGothic",sans-serif;text-align:center;box-shadow:0 4px 16px rgba(0,0,0,.3);pointer-events:none}
#gc-hint[hidden]{display:none}
#gc-panel button{font:inherit;color:#222;background:#fff;border:1.5px solid #222;border-radius:6px;padding:6px 12px;cursor:pointer}
#gc-panel button:hover{background:#e9e9e6}
#gc-panel button[hidden]{display:none}
#gc-panel button:disabled{color:#888;border-color:#aaa;background:#f1f1ee;cursor:default}
#gc-panel button.point{outline:3px solid #2e7d4f;outline-offset:2px;animation:gc-nudge .6s 3}
#gc-list{list-style:none;margin:0;padding:6px;background:#fff;border:1px solid #bbb;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.18);max-width:360px}
#gc-list[hidden]{display:none}
#gc-list button{all:unset;box-sizing:border-box;display:block;width:100%;padding:6px 10px;border-radius:5px;cursor:pointer}
#gc-list button:hover,#gc-list button:focus-visible{background:#e9e9e6}
#gc-list small{color:#777;margin-left:6px}
/* テロップは上の操作欄の下に出す。下に帯を空けるとキューブが小さくなるので、キューブの上の空いたところを使う。
   狭い画面の再生中は、札と「止める」を上の端に横に並べ、そのすぐ下にテロップを出して、上の操作欄に重ねる */
@media (max-width:700px){#gc-cap{width:96%!important;font-size:14px!important}#gc-panel.playing{flex-direction:row;align-items:center}}
#gc-cap{position:absolute;left:50%;top:112px;transform:translateX(-50%);z-index:60;width:max-content;max-width:min(940px,90%);padding:10px 18px;border-radius:8px;
  background:rgba(20,20,24,.82);color:#fff;font:18px/1.5 Meiryo,"メイリオ","BIZ UDPGothic",sans-serif;text-align:center;pointer-events:none;transition:opacity .3s}
#gc-cap:empty{opacity:0}
#gc-cap .who{display:block;font-size:13px;color:#bbb}
`;
document.head.append(css);
const el = (tag, attrs = {}, html = '') => Object.assign(document.createElement(tag), attrs, html ? {innerHTML: html} : {});
const block = el('div', {id: 'gc-block', hidden: true});
const cursor = el('div', {id: 'gc-cursor', hidden: true},
  '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M3 2 L3 20 L8 15.5 L11.5 23 L14.5 21.6 L11 14.4 L18 14.4 Z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>');
const panel = el('div', {id: 'gc-panel'});
const list = el('ol', {id: 'gc-list', hidden: true});
const row = el('div', {className: 'row'});
const playBtn = el('button', {type: 'button', textContent: '▶ 共通ナレーション', hidden: !common});
const listBtn = el('button', {type: 'button', textContent: '▶ 個別ケースごとの解説'});
const stopBtn = el('button', {type: 'button', textContent: '■ 止める（Esc）', hidden: true});
const mismatchBtn = el('button', {type: 'button', textContent: '▶ 領域間で齟齬の解説', hidden: true});
row.append(playBtn, listBtn, mismatchBtn, stopBtn);
const mode = el('div', {id: 'gc-mode'});
mode.setAttribute('role', 'status');
const hint = el('div', {id: 'gc-hint', hidden: true, textContent: '再生中は操作できません。左下の「■ 止める」か Esc キーで止めると、操作できます。'});
panel.append(list, mode, row);
const cap = el('div', {id: 'gc-cap'});
document.body.append(block, cursor, panel, hint);
document.querySelector('main').append(cap);   // テロップは、キューブの下に空けた帯に出す
const narrow = matchMedia('(max-width:700px)');
let playing = false;
// 再生中と停止中を切り替える。見た目も、操作できるかどうかも、ここだけで決める
function setMode(on) {
  playing = on;
  block.hidden = cursor.hidden = stopBtn.hidden = !on;
  // 「個別ケースごとの解説」は、再生中も押せない形で残す（共通ナレーションの最後で、カーソルがこのボタンを指す）
  listBtn.disabled = on; listBtn.classList.remove('point');
  showButtons();
  if (!on) hint.hidden = true;
  mode.classList.toggle('playing', on);
  mode.innerHTML = on ? '<span>ナレーション再生中<small>画面の操作はできません</small></span>' : '<span>操作できます<small>ナレーションは止まっています</small></span>';
  if (on) stopBtn.focus();
  fitCap();
}
// どのボタンを出すか。「領域間で齟齬の解説」は、その見え方を選んでいるあいだだけ
function showButtons() {
  const picked = document.body.dataset.view === 'mismatch';
  playBtn.hidden = playing || !common || !full;
  listBtn.hidden = !full;
  mismatchBtn.hidden = playing || !mismatch || !picked;
  mode.hidden = !full && !playing;
  panel.hidden = !full && !playing && !picked;
  const m = document.querySelector('main').getBoundingClientRect();
  if (!full) panel.style.left = (m.left + 16) + 'px';
  // 狭い画面の再生中は、下に出すとキューブに重なるので、main の上の端に出す（停止中は下のまま。上の操作欄を押せるように）
  const up = narrow.matches && playing;
  panel.classList.toggle('playing', playing);
  panel.style.top = up ? (m.top + 4) + 'px' : '';
  panel.style.bottom = up ? 'auto' : '';
}
new MutationObserver(showButtons).observe(document.body, {attributes: true, attributeFilter: ['data-view']});
addEventListener('resize', showButtons);
panel.classList.toggle('top', !full);
// ?story の左下の札は、サイトマップの下のほうに重なる。サイトマップを札の上まで送れるように、下に余白を足す
if (full) css.textContent += '@media (min-width:701px){nav{padding-bottom:200px}}';
// テロップが、左の札やボタンと右上のチェック欄に重ならない幅にする（テロップは main の真ん中にそろえてある）
function fitCap() {
  cap.style.maxWidth = cap.style.top = '';
  if (!playing) return;
  const rect = q => document.querySelector(q).getBoundingClientRect();
  if (narrow.matches) { cap.style.top = (rect('#gc-panel').bottom - rect('main').top + 6) + 'px'; return; }
  const m = rect('main'), mid = m.left + m.width / 2, band = rect('#gc-panel');
  const left = Math.max(rect('header').right, band.top < m.top + 240 ? band.right : 0);
  const half = Math.min(mid - left, rect('.opts').left - mid) - 14;
  cap.style.maxWidth = Math.max(300, Math.min(940, half * 2)) + 'px';
}
addEventListener('resize', fitCap);
narrow.addEventListener('change', () => { showButtons(); fitCap(); });
// 再生中に画面を押したら、操作できないことと、止め方を知らせる
let hintT = 0;
function refuse() {
  hint.hidden = false; clearTimeout(hintT); hintT = setTimeout(() => { hint.hidden = true; }, 2600);
  for (const e of [mode, stopBtn]) { e.classList.remove('nudge'); void e.offsetWidth; e.classList.add('nudge'); }
}
// 板で受けた操作は、下のページへ伝えない（伝えると、開いているメニューが閉じて、ナレーションの操作が空振りする）
for (const t of ['pointerdown', 'pointerup', 'click', 'wheel']) block.addEventListener(t, e => { e.stopPropagation(); if (t === 'pointerdown') refuse(); });
for (const t of ['keydown', 'keyup']) window.addEventListener(t, e => {
  if (!playing) return;
  // Esc は、どこにフォーカスがあっても、ナレーションを止める
  if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (t === 'keydown') stop(true); return; }
  if (e.target === stopBtn) return;
  e.stopPropagation(); e.preventDefault();
  if (t === 'keydown' && !e.repeat) refuse();
}, true);
// 停止中に「デフォルトに戻す」を押したら、ナレーションが置いたおかしさの割り振りも外して、ふつうの画面に戻す
document.getElementById('reset').addEventListener('click', () => { if (!playing) GC.setStory(null); });
setMode(false);
for (const n of narrations) {
  const b = el('button', {type: 'button'}, `${n.no}. ${n.title}`);
  b.addEventListener('click', () => { list.hidden = true; play(n); });
  const li = el('li'); li.append(b); list.append(li);
}
listBtn.addEventListener('click', () => { list.hidden = !list.hidden; });
playBtn.addEventListener('click', () => { list.hidden = true; play(common); });
mismatchBtn.addEventListener('click', () => { list.hidden = true; play(mismatch); });
stopBtn.addEventListener('click', () => stop(true));

// ---- 進行。止めるときは run.stopped を立て、待っているものは Stop を投げて抜ける
class Stop extends Error {}
let run = null;
const live = me => { if (me.stopped) throw new Stop(); };
const sleep = (ms, me) => new Promise((res, rej) => {
  const t0 = performance.now();
  const tick = () => { if (me.stopped) return rej(new Stop()); performance.now() - t0 >= ms ? res() : requestAnimationFrame(tick); };
  tick();
});
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
let cur = [innerWidth - 60, innerHeight - 60];
const put = ([x, y]) => { cur = [x, y]; cursor.style.transform = `translate(${x - 4}px,${y - 2}px)`; };
put(cur);

// 指す先。'#id'、'tag:N'（下の名札）、'sight:値'（視界パターン）、'cell:箱:x,y,z'（小箱の見えている面）、'cube:箱'、'cust:N'（顧客合意の札）
function where(at) {
  const center = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  if (at.startsWith('#')) {
    const e = document.querySelector(at), fold = e.closest('details');
    if (fold) fold.open = true;   // たたまれた中のボタンは、開いてから指す
    return {el: e, p: center(e)};
  }
  const [kind, a, b] = at.split(':');
  if (kind === 'tag') { const e = document.querySelectorAll('.tag')[+a]; return {el: e, p: center(e)}; }
  if (kind === 'sight') { const e = document.querySelector(`input[name=sight][value=${a}]`); return {el: e, p: center(e)}; }
  if (kind === 'cube') return {p: GC.cubePoint(+a)};
  if (kind === 'cust') return {p: GC.custPoint(+a)};
  if (kind === 'cell') {
    const idx = b.split(',').map(Number);
    return {cell: true, p: GC.cellPoint(+a, idx) || GC.cubePoint(+a)};
  }
  throw new Error('指す先が分からない: ' + at);
}
async function moveTo(p, me, {ms, onCanvas} = {}) {
  const from = cur, d = Math.hypot(p[0] - from[0], p[1] - from[1]);
  ms = ms ?? Math.min(1100, 280 + d * .7);
  const t0 = performance.now();
  for (;;) {
    live(me);
    const t = Math.min(1, (performance.now() - t0) / ms), e = ease(t);
    put([from[0] + (p[0] - from[0]) * e, from[1] + (p[1] - from[1]) * e]);
    if (onCanvas) GC.hoverAt(...cur);
    if (t >= 1) return;
    await new Promise(r => requestAnimationFrame(r));
  }
}
function ring() {
  const r = el('div', {className: 'gc-ring'});
  r.style.left = cur[0] + 'px'; r.style.top = cur[1] + 'px';
  document.body.append(r); setTimeout(() => r.remove(), 600);
}
async function press(me) { cursor.classList.add('down'); ring(); await sleep(140, me); cursor.classList.remove('down'); }
// 横にドラッグして、大の箱を rad だけ回す
async function drag(rad, ms, me) {
  await moveTo(GC.cubePoint(2), me);
  cursor.classList.add('down');
  const total = rad * GC.pxPerRad(), t0 = performance.now();
  let done = 0;
  const x0 = cur[0], y0 = cur[1];
  for (;;) {
    live(me);
    const t = Math.min(1, (performance.now() - t0) / ms), want = total * ease(t);
    GC.dragPx(want - done); done = want;
    put([x0 + Math.max(-260, Math.min(260, want)), y0 + Math.sin(t * Math.PI) * -12]);
    if (t >= 1) break;
    await new Promise(r => requestAnimationFrame(r));
  }
  cursor.classList.remove('down');
}
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

async function act(a, me) {
  live(me);
  if (a.t === 'wait') return sleep(a.s * 1000, me);
  if (a.t === 'leave') { GC.unhover(); return; }
  if (a.t === 'point') { document.querySelector(a.at)?.classList.add('point'); return; }   // ボタンを目立たせる
  if (a.t === 'drag') return drag(a.deg * Math.PI / 180, a.ms, me);
  if (a.t === 'home') return drag(wrap(GC.homeYaw - GC.yaw()), a.ms, me);
  const w = where(a.at);
  await moveTo(w.p, me, {onCanvas: w.cell || a.t === 'hover'});
  if (a.t === 'hover') { if (w.cell) GC.hoverAt(...cur); return; }
  if (a.t === 'click') {
    await press(me);
    if (w.cell) { GC.unhover(); GC.clickCanvas(...cur); } else w.el.click();
    await sleep(250, me);
    // 狭い画面では、開いた「その他」がキューブを隠すので、押したら閉じる
    const fold = narrow.matches && w.el?.closest('details');
    if (fold) fold.open = false;
  }
}
async function speak(st, me) {
  const a = new Audio(new URL(st.audio, HERE));
  me.audio = a;
  await new Promise((res, rej) => {
    a.onended = res;
    a.onerror = () => sleep((st.dur || 3) * 1000, me).then(res, rej);   // 音声が無ければ、長さの分だけ待つ
    a.play().catch(a.onerror);
    me.unhook = () => { a.pause(); rej(new Stop()); };
  });
}

function stop(clear) {
  if (!run) return;
  run.stopped = true;
  run.unhook?.();
  run = null;
  setMode(false);
  if (clear) { cap.textContent = ''; GC.unhover(); }
}
async function play(n) {
  stop(true);
  const me = run = {stopped: false};
  setMode(true);
  // 報告は、その報告のおかしさの割り振りを置く。共通ナレーションは、割り振りのない、ふつうの画面で流す
  GC.setStory(n.odd ? {odd: new Map(Object.entries(n.odd)), base: n.base, factor: n.factor} : null);
  if (n.rel) GC.showMismatch();   // 相互連関の「不整合解消前」から始める
  const who = n.no ? `個別ケース ${n.no}　${n.title}` : n.rel ? `見え方　${n.title}` : `共通ナレーション　${n.title}`;
  GC.unhover();
  try {
    for (const st of n.steps) {
      cap.innerHTML = '';
      if (st.pause) await sleep(st.pause * 1000, me);   // 話が変わるところの間。字幕も声も出さない
      cap.append(el('span', {className: 'who', textContent: who}), st.say);
      await Promise.all([speak(st, me), (async () => { for (const a of st.do) await act(a, me); })()]);
      await sleep(350, me);
    }
    await sleep(1500, me);
    cap.textContent = '';
    stop(false);
  } catch (e) {
    if (!(e instanceof Stop)) { console.error(e); stop(true); }
  }
}
