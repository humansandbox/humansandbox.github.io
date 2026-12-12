// 物語モード。index.html を ?story を付けて開くと読み込まれる。
// 「▶ 再生」で 8 本のナレーションから 1 本を選んで流し、「洞察者の報告を聞く」で番号を選んで流す。
// ナレーションの音声に合わせて、画面の中の作り物のカーソルが動き、ボタンを押し、箱を回す。
// 押す・回すは、index.html が window.GC に出した口を通して、本物の操作と同じ処理を呼ぶ。
// 流しているあいだは、画面への本物のマウス操作を止める（「■ 止める」だけは押せる）。
const GC = window.GC;
const HERE = new URL('./', import.meta.url);
const {narrations} = await fetch(new URL('narrations.json', HERE)).then(r => r.json());

// ---- 見た目
const css = document.createElement('style');
css.textContent = `
#gc-block{position:fixed;inset:0;z-index:50;cursor:none}
#gc-block[hidden]{display:none}
#gc-cursor{position:fixed;left:0;top:0;z-index:80;pointer-events:none;width:30px;height:30px;transform:translate(-100px,-100px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
#gc-cursor svg{display:block;transition:transform .08s}
#gc-cursor.down svg{transform:scale(.86)}
.gc-ring{position:fixed;z-index:79;pointer-events:none;width:40px;height:40px;margin:-20px 0 0 -20px;border:3px solid #e2412b;border-radius:50%;animation:gc-ring .5s ease-out forwards}
@keyframes gc-ring{from{transform:scale(.3);opacity:1}to{transform:scale(1.3);opacity:0}}
#gc-panel{position:fixed;left:16px;bottom:16px;z-index:60;display:flex;flex-direction:column;align-items:flex-start;gap:6px;font:15px/1.4 Meiryo,"メイリオ","BIZ UDPGothic",sans-serif}
#gc-panel .row{display:flex;gap:6px}
#gc-panel button{font:inherit;color:#222;background:#fff;border:1.5px solid #222;border-radius:6px;padding:6px 12px;cursor:pointer}
#gc-panel button:hover{background:#e9e9e6}
#gc-panel button[hidden]{display:none}
#gc-list{list-style:none;margin:0;padding:6px;background:#fff;border:1px solid #bbb;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.18);max-width:360px}
#gc-list[hidden]{display:none}
#gc-list button{all:unset;box-sizing:border-box;display:block;width:100%;padding:6px 10px;border-radius:5px;cursor:pointer}
#gc-list button:hover,#gc-list button:focus-visible{background:#e9e9e6}
#gc-list small{color:#777;margin-left:6px}
/* テロップは画面の下に出す。キューブや名札に重ならないよう、キューブを置く高さを下から縮めて帯を空ける（GC.setPad）。
   狭い画面では 3 行になり、左下の再生ボタンとも並ぶので、帯を広げてボタンの上に出す */
@media (max-width:700px){#gc-cap{bottom:60px!important;font-size:16px!important}}
#gc-cap{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);z-index:60;width:max-content;max-width:min(940px,90%);padding:10px 18px;border-radius:8px;
  background:rgba(20,20,24,.82);color:#fff;font:18px/1.5 Meiryo,"メイリオ","BIZ UDPGothic",sans-serif;text-align:center;pointer-events:none;transition:opacity .3s}
#gc-cap:empty{opacity:0}
#gc-cap .who{display:block;font-size:13px;color:#bbb}
`;
document.head.append(css);
const el = (tag, attrs = {}, html = '') => Object.assign(document.createElement(tag), attrs, html ? {innerHTML: html} : {});
const block = el('div', {id: 'gc-block', hidden: true});
const cursor = el('div', {id: 'gc-cursor'},
  '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M3 2 L3 20 L8 15.5 L11.5 23 L14.5 21.6 L11 14.4 L18 14.4 Z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>');
const panel = el('div', {id: 'gc-panel'});
const list = el('ol', {id: 'gc-list', hidden: true});
const row = el('div', {className: 'row'});
const playBtn = el('button', {type: 'button', textContent: '▶ 再生'});
const listBtn = el('button', {type: 'button', textContent: '洞察者の報告を聞く'});
const stopBtn = el('button', {type: 'button', textContent: '■ 止める', hidden: true});
row.append(playBtn, listBtn, stopBtn);
panel.append(list, row);
const cap = el('div', {id: 'gc-cap'});
document.body.append(block, cursor, panel);
document.querySelector('main').append(cap);   // テロップは、キューブの下に空けた帯に出す
const narrow = matchMedia('(max-width:700px)');
if (GC.setPad) { const setPad = () => GC.setPad(narrow.matches ? 196 : 144); narrow.addEventListener('change', setPad); setPad(); }
// 古い index.html が手元に残っているブラウザでは setPad が無いので、キャンバスを縮めて帯を空ける
else document.head.append(el('style', {textContent: 'main>canvas{bottom:auto;height:calc(100% - 144px)}@media (max-width:700px){main>canvas{height:calc(100% - 196px)}}'}));
for (const n of narrations) {
  const b = el('button', {type: 'button'}, `${n.no}. ${n.title}`);
  b.addEventListener('click', () => { list.hidden = true; play(n); });
  const li = el('li'); li.append(b); list.append(li);
}
listBtn.addEventListener('click', () => { list.hidden = !list.hidden; });
playBtn.addEventListener('click', () => { list.hidden = true; play(narrations[Math.random() * narrations.length | 0]); });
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
  if (at.startsWith('#')) return {el: document.querySelector(at), p: center(document.querySelector(at))};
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
  if (a.t === 'drag') return drag(a.deg * Math.PI / 180, a.ms, me);
  if (a.t === 'home') return drag(wrap(GC.homeYaw - GC.yaw()), a.ms, me);
  const w = where(a.at);
  await moveTo(w.p, me, {onCanvas: w.cell || a.t === 'hover'});
  if (a.t === 'hover') { if (w.cell) GC.hoverAt(...cur); return; }
  if (a.t === 'click') {
    await press(me);
    if (w.cell) { GC.unhover(); GC.clickCanvas(...cur); } else w.el.click();
    return sleep(250, me);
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
  block.hidden = true; stopBtn.hidden = true; playBtn.hidden = listBtn.hidden = false;
  if (clear) { cap.textContent = ''; GC.unhover(); }
}
async function play(n) {
  stop(true);
  const me = run = {stopped: false};
  block.hidden = false; stopBtn.hidden = false; playBtn.hidden = listBtn.hidden = true;
  GC.setStory({odd: new Map(Object.entries(n.odd)), base: n.base, factor: n.factor});
  GC.unhover();
  try {
    for (const st of n.steps) {
      cap.innerHTML = '';
      cap.append(el('span', {className: 'who', textContent: `洞察者の報告 ${n.no}　${n.title}`}), st.say);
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
