// The closed vocabulary page (D33, D34): any Bat Kol scene, staged by the six motions alone.
import { stage, compile } from './vocab-motion.js';
import { stepAt } from './pair-motion.js';
import { drawBoard } from './pair-board.js';
import { ROLE_LABELS } from './scene.js';

const $ = (s) => document.querySelector(s);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const json = async (u) => (await fetch(u)).json();
const plain = (h) => (h || '').replace(/<[^>]+>/g, '').replace(/[\u0591-\u05C7]/g, '').replace(/\s+/g, ' ').trim();

const [vocab, index, audioIndex] = await Promise.all([json('data/vocab/vocab.json'), json('data/scenes/index.json'), json('data/audio/index.json')]);
const motionName = Object.fromEntries(vocab.motions.map((m) => [m.id, m.name]));
const SHORT = { 'eruvin-13b-elu-veelu': 'עירובין', 'bm-59b-achnai': 'עכנאי', 'bk-bava-batra-sugya172': 'בבא בתרא' };
const cache = {};

async function load(id) {
  if (cache[id]) return cache[id];
  const full = await json(`data/scenes/${index.find((s) => s.id === id).file}`);
  const staged = stage(full, vocab);
  const texts = Object.fromEntries(full.waxman.segments.map((g) => [g.id, plain(g.he)]));
  return (cache[id] = { id, title: full.title, ...staged, texts, solo: compile(staged, texts, { audio: audioIndex.durations }), side: compile(staged, texts) });
}

const state = { view: 'trio', words: true, t: 0, playing: false };
let figs = [], voice = null, shown = [];
const tlOf = (sc) => (shown.length > 1 ? sc.side : sc.solo);
const duration = () => Math.max(...shown.map((s) => tlOf(s).duration));

// ---------- controls
$('#views').innerHTML = `<button data-view="trio">שלוש הסוגיות</button>${vocab.trio.map((id) => `<button data-view="${id}">${SHORT[id]}</button>`).join('')}`;
$('#other').innerHTML = `<option value="">בחירה</option>${index.filter((s) => !vocab.trio.includes(s.id)).map((s) => `<option value="${esc(s.id)}">${esc(s.title.replace('בת קול · ', ''))}</option>`).join('')}`;

// each motion shown by the engine itself, on a board with two balls
const demo = (m) => {
  const low = m.id === 'raise' || m.id === 'push';
  const home = { a: { x: -0.55, y: low ? 0.45 : 0 }, b: { x: 0.45, y: 0 } };
  const st = { voices: ['a', 'b'].map((id) => ({ id, name: '', home: home[id] })), segments: [], acts: [{ agent: 'a', patient: 'b', motion: m.id, line: 'explicit', cueHe: '' }] };
  return { st, tl: compile(st) };
};
$('#motions').innerHTML = vocab.motions.map((m) => `<li data-motion="${m.id}"><canvas aria-hidden="true"></canvas><div><h3>${esc(m.name)}</h3><p>${esc(m.state)}. ${esc(m.does)}</p></div></li>`).join('');
document.querySelectorAll('#motions canvas').forEach((c, i) => {
  const px = c.width = c.height = Math.round(76 * (window.devicePixelRatio || 1)), { st, tl } = demo(vocab.motions[i]);
  drawBoard(c.getContext('2d'), st, tl, tl.duration, { cx: px / 2, cy: px / 2, R: px * 0.49 });
});
$('#limits').innerHTML = `<h2>מה האוצר לא יודע להראות</h2>${vocab.limits.map((p) => `<p>${esc(p)}</p>`).join('')}`;

async function setView(view) {
  setPlaying(false);
  const next = await Promise.all((view === 'trio' ? vocab.trio : [view]).map(load));
  state.view = view; shown = next; state.t = 0;
  $('#other').value = vocab.trio.includes(view) || view === 'trio' ? '' : view;
  tables(); render(); seek(duration()); // opens on the finished board
}

function render() {
  $('#boards').className = `${shown.length > 1 ? 'two' : 'one'}${state.words ? '' : ' silent'}`;
  $('#boards').innerHTML = shown.map((s) => `<figure data-id="${s.id}"><canvas role="img" aria-label="${esc(s.title)}"></canvas>
    <figcaption><div class="ref">${esc(s.title)}</div><div class="say"></div></figcaption></figure>`).join('');
  figs = shown.map((sc) => { const el = $(`figure[data-id="${sc.id}"]`); return { sc, cv: el.querySelector('canvas'), say: el.querySelector('.say'), key: null }; });
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
  document.querySelectorAll('[data-words]').forEach((b) => b.classList.toggle('on', !!+b.dataset.words === state.words));
  draw();
}

function draw() {
  for (const f of figs) {
    const px = Math.round(f.cv.clientWidth * (window.devicePixelRatio || 1));
    if (f.cv.width !== px) f.cv.width = f.cv.height = px;
    const g = f.cv.getContext('2d');
    g.clearRect(0, 0, px, px);
    drawBoard(g, f.sc, tlOf(f.sc), state.t, { cx: px / 2, cy: px / 2, R: px * 0.49, names: state.words, active: state.words });
    caption(f, tlOf(f.sc));
  }
  const d = duration(), fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  $('#scrub').value = Math.round((state.t / d) * 1000);
  $('#clock').textContent = `${fmt(state.t)} / ${fmt(d)}`;
}

function caption(f, tl) {
  const st = stepAt(tl, state.t), done = state.t >= tl.duration;
  const seg = tl.segments.filter((s) => state.t >= s.t0).pop(), key = `${st?.id}|${seg?.id}|${done}`;
  if (key === f.key) return;
  f.key = key;
  document.querySelectorAll('#tables li').forEach((li) => { if (li.dataset.scene === f.sc.id) li.classList.toggle('now', !done && +li.dataset.step === st?.id); });
  if (shown.length === 1) document.querySelectorAll('#motions li').forEach((li) => li.classList.toggle('now', !done && li.dataset.motion === st?.motion));
  const act = st && !done ? `<span class="act">${esc(motionName[st.motion])}: ${esc(label(st))}</span>` : '';
  if (done && vocab.boards[f.sc.id]) { f.say.innerHTML = esc(vocab.boards[f.sc.id]); return; }
  if (shown.length > 1) { f.say.innerHTML = `${st ? `<b>${esc(st.cueHe)}</b>` : ''}${act}`; return; }
  const text = seg ? f.sc.texts[seg.id] : '', w = st && st.segment === seg?.id ? st.cueHe : '', i = w ? text.indexOf(w) : -1;
  f.say.innerHTML = (i < 0 ? esc(text) : `${esc(text.slice(0, i))}<b>${esc(w)}</b>${esc(text.slice(i + w.length))}`) + act;
}

const nameOf = (id) => (id.startsWith('stam:') ? 'סתמא' : id.replace(/^(unnamed|text):/, ''));
const label = (a) => `${nameOf(a.agent)} ${ROLE_LABELS[a.predicate] || a.predicate} ${nameOf(a.patient)}`.replace(/־ /g, '־');

// ---------- narration: only with words, and only one sugya at a time
function speak() {
  const tl = shown.length === 1 && state.words && state.playing ? shown[0].solo : null;
  const seg = tl?.segments.find((s) => state.t >= s.t0 && state.t < s.t0 + s.dur);
  if (!seg) { if (voice) hush(); return; }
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

// ---------- where each motion comes from, and what stayed off the board
const WHY = { voice: 'אחד הצדדים לא עומד על הלוח', window: 'אחרי שהסוגיה סיימה עם בת הקול', self: 'דובר שפונה אל עצמו', motion: 'אין לפועל תנועה באוצר' };
function tables() {
  $('#tables').innerHTML = shown.map((sc) => `<div><h3>${esc(sc.title)}</h3><ol>${sc.acts.map((a, i) => `
    <li data-scene="${sc.id}" data-step="${i}"><svg width="44" height="8" role="img" aria-label="${a.line === 'explicit' ? 'רציפה' : 'מקווקוות'}"><line x1="2" y1="4" x2="42" y2="4" ${a.line === 'explicit' ? '' : 'stroke-dasharray="9 7"'}/></svg>
    <div><button class="w">${esc(a.cueHe)}</button>
    <p class="m">${esc(motionName[a.motion])}. ${esc(label(a))}. סימן: ${esc(a.by)}${a.index != null ? ` (קשת ${a.index})` : ''}. ${esc(a.note)}</p></div></li>`).join('')}</ol>
    <details><summary>${sc.off.length} קשתות שאינן על הלוח</summary>${Object.keys(WHY).map((w) => [w, sc.off.filter((o) => o.why === w)]).filter(([, l]) => l.length)
    .map(([w, l]) => `<p>${WHY[w]}: ${l.map((o) => esc(`${label(o)}${o.index != null ? ` (${o.index})` : ''}`)).join('; ')}.</p>`).join('')}
    <p><a href="index.html#s=${encodeURIComponent(sc.id)}">לסצנה המלאה</a></p></details></div>`).join('');
}
$('#tables').addEventListener('click', async (e) => {
  const li = e.target.closest('button') && e.target.closest('li');
  if (!li) return;
  const sc = cache[li.dataset.scene];
  setPlaying(false);
  seek(tlOf(sc).steps.find((s) => s.id === +li.dataset.step).t1);
  $('#boards').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});

$('#views').addEventListener('click', (e) => { if (e.target.dataset.view) location.hash = e.target.dataset.view; });
$('#other').addEventListener('change', (e) => { location.hash = e.target.value || 'trio'; });
$('#words').addEventListener('click', (e) => { if (e.target.dataset.words) { state.words = !!+e.target.dataset.words; hush(); render(); } });
$('#play').addEventListener('click', () => setPlaying(!state.playing));
$('#scrub').addEventListener('input', (e) => seek((e.target.value / 1000) * duration()));
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.target.closest('button, input, select, a, summary')) { e.preventDefault(); setPlaying(!state.playing); }
});
window.addEventListener('resize', draw);
const fromHash = () => { const h = decodeURIComponent(location.hash.slice(1)); return setView(index.some((s) => s.id === h) ? h : 'trio'); };
window.addEventListener('hashchange', fromHash);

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
await fromHash();
window.__vocab = { state, seek, setView, load, vocab };
requestAnimationFrame(frame);
