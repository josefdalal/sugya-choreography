// The Bat Kol pair page: two sugyot side by side, or one of them with or without words (D31).
import { compilePair, sharedPhases, stepAt } from './pair-motion.js';
import { drawBoard } from './pair-board.js';

const $ = (s) => document.querySelector(s);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const json = async (u) => (await fetch(u)).json();
const plain = (h) => (h || '').replace(/<[^>]+>/g, '').replace(/[\u0591-\u05C7]/g, '').replace(/\s+/g, ' ').trim();

const pair = await json('data/pair/pair.json');
const audio = (await json('data/audio/index.json')).durations;
const stretch = sharedPhases(pair.scenes);
for (const sc of pair.scenes) {
  const full = await json(`data/scenes/${sc.scene}.json`);
  sc.texts = Object.fromEntries(full.waxman.segments.map((g) => [g.id, plain(g.he)]));
  sc.solo = compilePair(sc, sc.texts, { audio });
  sc.side = compilePair(sc, sc.texts, { stretch });
}

const state = { view: 'both', words: false, test: false, t: 0, playing: false };
let figs = [], voice = null;

const scenes = () => (state.view === 'both' ? pair.scenes : pair.scenes.filter((s) => s.id === state.view));
const tlOf = (sc) => (state.view === 'both' ? sc.side : sc.solo);
const duration = () => Math.max(...scenes().map((s) => tlOf(s).duration));

function render() {
  document.body.classList.toggle('test', state.test);
  $('#leave-test').hidden = !state.test;
  $('#boards').className = `${state.view === 'both' ? 'two' : 'one'}${state.words ? '' : ' silent'}`;
  $('#boards').innerHTML = scenes().map((s) => `<figure data-id="${s.id}"><canvas role="img" aria-label="${state.test ? 'לוח' : esc(`${s.title}, ${s.ref}`)}"></canvas>
    <figcaption><div class="ref">${esc(s.title)} · ${esc(s.ref)}</div><div class="say"></div></figcaption></figure>`).join('');
  figs = scenes().map((sc) => { const el = $(`figure[data-id="${sc.id}"]`); return { sc, cv: el.querySelector('canvas'), say: el.querySelector('.say'), key: null }; });
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.classList.toggle('on', b.dataset.view === state.view);
    b.hidden = state.test && b.dataset.view === 'both';
    if (b.dataset.view !== 'both') b.textContent = state.test ? (b.dataset.view === 'eruvin' ? 'א' : 'ב') : (b.dataset.view === 'eruvin' ? 'עירובין' : 'עכנאי');
  });
  document.querySelectorAll('[data-words]').forEach((b) => b.classList.toggle('on', !!+b.dataset.words === state.words));
  draw();
}

function draw() {
  for (const f of figs) {
    const dpr = window.devicePixelRatio || 1, px = Math.round(f.cv.clientWidth * dpr);
    if (f.cv.width !== px) f.cv.width = f.cv.height = px;
    const g = f.cv.getContext('2d'), tl = tlOf(f.sc);
    g.clearRect(0, 0, px, px);
    drawBoard(g, f.sc, tl, state.t, { cx: px / 2, cy: px / 2, R: px * 0.49, names: state.words, active: state.words });
    caption(f, tl);
  }
  const d = duration();
  $('#scrub').value = Math.round((state.t / d) * 1000);
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  $('#clock').textContent = `${fmt(state.t)} / ${fmt(d)}`;
}

// The words that move the balls now, inside the sentence they belong to.
function caption(f, tl) {
  if (!state.words) return;
  const st = stepAt(tl, state.t);
  const seg = tl.segments.filter((s) => state.t >= s.t0).pop();
  const key = `${st?.id}|${seg?.id}`;
  if (key === f.key) return;
  f.key = key;
  document.querySelectorAll('#tables li').forEach((li) => { if (li.dataset.scene === f.sc.id) li.classList.toggle('now', li.dataset.step === st?.id); });
  const act = st ? `<span class="act">${esc(st.act)}${st.line === 'interpretation' ? ' (פרשנות)' : ''}</span>` : '';
  if (state.view === 'both') { f.say.innerHTML = `${st?.words ? `<b>${esc(st.words)}</b>` : ''}${act}`; return; }
  const text = seg ? f.sc.texts[seg.id] : '', w = st && st.segment === seg?.id ? st.words : '';
  const i = w ? text.indexOf(w) : -1;
  f.say.innerHTML = (st && !st.segment ? '' : i < 0 ? esc(text) : `${esc(text.slice(0, i))}<b>${esc(w)}</b>${esc(text.slice(i + w.length))}`) + act;
}

// ---------- narration: only with words, and only one sugya at a time
function speak() {
  const tl = state.view !== 'both' && state.words && state.playing ? tlOf(scenes()[0]) : null;
  const seg = tl?.segments.find((s) => state.t >= s.t0 && state.t < s.t0 + s.dur);
  if (!seg) { if (voice && !tl) hush(); return; }
  if (voice?.seg === seg.id) return;
  hush();
  const el = new Audio(`data/audio/${seg.id}.mp3`);
  el.currentTime = state.t - seg.t0;
  el.play().catch(() => {});
  voice = { seg: seg.id, el };
}
function hush() { voice?.el.pause(); voice = null; }

function seek(t) { hush(); state.t = Math.max(0, Math.min(duration(), t)); draw(); }
function setPlaying(on) {
  if (on && state.t >= duration()) state.t = 0;
  state.playing = on; if (!on) hush();
  $('#play').textContent = on ? '❚❚' : '▶'; $('#play').setAttribute('aria-label', on ? 'עצור' : 'נגן');
}
function setView(view) { setPlaying(false); state.view = view; state.t = 0; render(); }

$('#views').addEventListener('click', (e) => { if (e.target.dataset.view) setView(e.target.dataset.view); });
// a new showing starts from clean sand, so that nothing of the first is left on the board
$('#words').addEventListener('click', (e) => {
  if (!e.target.dataset.words) return;
  state.words = !!+e.target.dataset.words;
  if (state.test) { setPlaying(false); state.t = 0; }
  hush(); render();
});
$('#play').addEventListener('click', () => setPlaying(!state.playing));
$('#scrub').addEventListener('input', (e) => seek((e.target.value / 1000) * duration()));
$('#leave-test').addEventListener('click', () => { location.hash = ''; });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.target.closest('button, input, a')) { e.preventDefault(); setPlaying(!state.playing); }
});
window.addEventListener('resize', draw);
function fromHash() {
  const h = location.hash.slice(1);
  state.test = h === 'test';
  state.words = h === 'words' || (!state.test && state.words);
  if (state.test) { state.words = false; if (state.view === 'both') state.view = 'eruvin'; }
  setView(!state.test && ['eruvin', 'achnai'].includes(h) ? h : state.view);
}
window.addEventListener('hashchange', fromHash);

// ---------- who marked each motion
$('#tables').innerHTML = pair.scenes.map((sc) => `<div><h3>${esc(sc.title)}, ${esc(sc.ref)}</h3><ol>${sc.steps.map((s) => `
  <li data-scene="${sc.id}" data-step="${s.id}"><svg width="44" height="8" role="img" aria-label="${s.line === 'explicit' ? 'רציפה' : 'מקווקוות'}"><line x1="2" y1="4" x2="42" y2="4" ${s.line === 'explicit' ? '' : 'stroke-dasharray="9 7"'}/></svg>
  <div><button class="w">${s.words ? esc(s.words) : 'אין מילים בגמרא'}</button>
  <p class="m">${esc(s.act)}. סימן: ${esc(s.by)}${s.edges.length ? ` (${s.by === 'אנחנו' ? 'הקשת הקרובה ' : s.edges.length > 1 ? 'קשתות ' : 'קשת '}${s.edges.join(', ')})` : ''}. ${esc(s.note)}</p></div></li>`).join('')}</ol>
  <p class="omitted">${esc(sc.omitted)} <a href="index.html#s=${esc(sc.scene)}&m=dispute">לסצנה המלאה</a></p></div>`).join('');
$('#tables').addEventListener('click', (e) => {
  const li = e.target.closest('button') && e.target.closest('li');
  if (!li) return;
  const sc = pair.scenes.find((s) => s.id === li.dataset.scene);
  if (state.view !== 'both' && state.view !== sc.id) setView(sc.id);
  seek(tlOf(sc).steps.find((s) => s.id === li.dataset.step).t1);
  $('#boards').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});

let last = null;
function frame(now) {
  if (state.playing && last != null) {
    state.t += Math.min(0.1, (now - last) / 1000);
    if (state.t >= duration()) { state.t = duration(); setPlaying(false); }
    speak(); draw();
  }
  last = now;
  requestAnimationFrame(frame);
}
await document.fonts?.ready;
fromHash();
// The page opens on the finished boards, so the difference is there before anything is played.
if (!state.test) seek(duration());
window.__pair = { pair, state, seek, setView, render, tlOf, drawBoard };
requestAnimationFrame(frame);
