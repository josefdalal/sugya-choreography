// The atlas of forms (D41): every Bat Kol sugya in the look of the printed poster, all from the one motion
// engine (vocab-motion.js + data/vocab/vocab.json). A change to a motion there changes every board here.
import { stage, compile } from './vocab-motion.js';
import { solid } from './solid.js';
import { readings } from './source.js';
import { kindOf, nameOn, placeKinds, wordWidth } from './labels.js';

const get = async (f) => (await fetch(f, { cache: 'no-cache' })).json();
// measured from the print PDF, as fractions of the board radius; the balls are smaller than there (.135),
// the largest at which nobody brushes past anybody on the most crowded board (D50)
const LINE = 0.07, BALL = 0.115, RING = 0.034, TURN = -40.35;
const VOICE = 'unnamed:בת קול';
const PACE = 1.6, DOT = 0.034;
// approved as they are: the first is the poster itself
const PRINTED = ['eruvin-13b-elu-veelu', 'bm-59b-achnai'];
// the same sugyot as the first two, in the automatic coding window; they stay on the other pages
const SAME = ['bk-eruvin-sugya025', 'bk-bava-metzia-sugya240'];
const ORDER = ['ברכות', 'שבת', 'עירובין', 'פסחים', 'יומא', 'ראש השנה', 'תענית', 'מגילה', 'כתובות', 'גיטין', 'בבא מציעא', 'בבא בתרא', 'סנהדרין', 'עבודה זרה', 'חולין', 'כריתות'];

const daf = (n) => {
  let s = '';
  for (const [v, l] of [[100, 'ק'], [90, 'צ'], [80, 'פ'], [70, 'ע'], [60, 'ס'], [50, 'נ'], [40, 'מ'], [30, 'ל'], [20, 'כ'], [16, 'טז'], [15, 'טו'], [10, 'י'], [9, 'ט'], [8, 'ח'], [7, 'ז'], [6, 'ו'], [5, 'ה'], [4, 'ד'], [3, 'ג'], [2, 'ב'], [1, 'א']]) while (n >= v) { s += l; n -= v; }
  return s.length > 1 ? `${s.slice(0, -1)}״${s.slice(-1)}` : `${s}׳`;
};
const place = (x) => {
  if (x.id === 'eruvin-13b-elu-veelu') return { masechet: 'עירובין', n: 13, side: 'b' };
  if (x.id === 'bm-59b-achnai') return { masechet: 'בבא מציעא', n: 59, side: 'b' };
  const [, masechet, n, side] = x.title.match(/· (.+) (\d+)([ab])$/);
  return { masechet, n: +n, side };
};
const caption = (p) => `${p.masechet} ${daf(p.n)} ${p.side === 'a' ? 'ע״א' : 'ע״ב'}`;
// a line gone over again keeps its thickness and turns lighter; from five times on it is white (--strong)
const tone = (n) => `color-mix(in srgb, var(--strong) ${Math.min(1, (n - 1) / 4) * 100}%, var(--line))`;
// the page's colours (D47) are in css/forms.css; only the dark balls are pictures of their own
const PAGES = { pink: '#e947a1', brown: '#ead9c0', mono: '#fff' };
const look = () => (PAGES[document.documentElement.dataset.tone] ? document.documentElement.dataset.tone : 'brown');
const ballOf = (src) => `img/ball-${src}${src === 'light' || look() === 'pink' ? '' : '-dark'}.webp`;
const d = (pts) => `M${pts.map((p) => `${p.x.toFixed(4)} ${p.y.toFixed(4)}`).join('L')}`;

function board(scene, vocab, uid, words = false) {
  const staged = stage(scene, vocab, { plain: true, all: !PRINTED.includes(scene.id), ball: BALL }), tl = compile(staged, {}, { plain: true, ball: BALL });
  const groups = {};
  for (const m of tl.moves) {
    if (!m.line) continue;
    const a = staged.acts[m.step], voice = m.who === VOICE;
    const key = ['circle', 'raise'].includes(a.motion) ? `${m.step} ${m.who}` : `${[a.agent, a.patient].sort().join('|')}|${voice}`;
    const g = groups[key] ||= { steps: new Map(), kinds: new Map(), solid: false, moves: [], voice };
    g.steps.set(m.step, Math.min(m.t0, g.steps.get(m.step) ?? Infinity));
    g.kinds.set(m.step, kindOf(a.predicate));
    g.solid ||= m.line === 'explicit';
    g.moves.push(m);
  }
  const sorted = Object.values(groups).sort((a, b) => a.voice - b.voice || a.steps.size - b.steps.size);
  const paths = (cls) => sorted.map((g, i) => g.moves.map((m, j) => `<path class="${cls}" data-k="${i} ${j}" d="${d(m.pts)}"${g.solid ? '' : ` stroke-dasharray="${LINE * 0.25} ${LINE * 1.45}"`}/>`).join('')).join('');
  const at = solid(tl, BALL, staged.voices.filter((v) => !v.text).map((v) => v.id));
  let dark = 0;
  const dots = staged.voices.filter((v) => v.text);
  const balls = staged.voices.filter((v) => !v.text).map((v) => ({ id: v.id, name: v.name, src: v.light ? 'light' : (dark++ % 3) + 1 }));
  const edge = words ? 1.13 : 1.04;          // room beyond the rim for words
  const svg = `<svg viewBox="${-edge} ${-edge} ${edge * 2} ${edge * 2}" aria-hidden="true"><g transform="rotate(${TURN})" fill="none" stroke-width="${LINE}" stroke-linecap="round" stroke-linejoin="round">
<circle class="ring" r="1.02" stroke-width="${RING}"/>${paths('line')}
<mask id="on-${uid}" maskUnits="userSpaceOnUse" x="-1.1" y="-1.1" width="2.2" height="2.2"><g stroke="#fff">${paths('cut')}</g></mask>
<g mask="url(#on-${uid})">${balls.map(() => '<circle class="shade" filter="url(#soft)"/>').join('')}</g>
<g class="kinds"></g>${dots.map((v) => `<circle class="text" cx="${v.home.x}" cy="${v.home.y}" r="${DOT}"/>`).join('')}
${balls.map((b) => `<image data-src="${b.src}" href="${ballOf(b.src)}"/>`).join('')}<circle class="rim" r="${BALL - 0.006}"/><g class="names">${words ? balls.map((b) => `<g class="${b.src === 'light' ? 'dark' : ''}">${nameOn(b.name, BALL, b.id)}</g>`).join('') : ''}</g></g></svg>`;

  return { svg, tl, staged, bind(root) {
    const all = (sel) => [...root.querySelectorAll(sel)];
    const lines = all('.line'), cuts = all('.cut'), shades = all('.shade'), images = all('image');
    const of = lines.map((el) => { const [i, j] = el.dataset.k.split(' '); return { g: sorted[i], m: sorted[i].moves[j] }; });
    const names = all('.names > g'), rim = root.querySelector('.rim'), white = balls.findIndex((b) => b.src === 'light');
    if (white < 0) rim.remove();
    const kinds = words ? labels(root.querySelector('.kinds')) : () => {};
    const draw = (t) => {
      kinds(t);
      of.forEach(({ g, m }, i) => {
        const on = t > m.t0;
        for (const el of [lines[i], cuts[i]]) el.style.display = on ? '' : 'none';
        if (!on) return;
        if (t < m.t1 || lines[i].dataset.part) {
          const u = Math.min(1, (t - m.t0) / (m.t1 - m.t0)), e = u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2;
          const way = d(m.pts.slice(0, Math.max(2, Math.round(e * (m.pts.length - 1)) + 1)));
          lines[i].setAttribute('d', way); cuts[i].setAttribute('d', way);
          if (u < 1) lines[i].dataset.part = 1; else delete lines[i].dataset.part;
        }
        lines[i].style.stroke = g.voice ? '' : tone([...g.steps.values()].filter((x) => x < t).length || 1);
        lines[i].classList.toggle('voice', g.voice);
      });
      balls.forEach((b, i) => {
        const p = at(b.id, t);
        const set = (el, o) => { for (const [n, v] of Object.entries(o)) el.setAttribute(n, v); };
        names[i]?.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${-TURN})`);
        set(shades[i], { cx: p.x + 0.045, cy: p.y + 0.055, r: BALL });
        if (i === white) set(rim, { cx: p.x, cy: p.y });
        set(images[i], { x: p.x - BALL * 1.05, y: p.y - BALL * 1.05, width: BALL * 2.1, height: BALL * 2.1 });
      });
    };
    draw(Infinity);
    return draw;
  } };

  function labels(layer) {
    const seen = new Set(), citing = Object.fromEntries(dots.map((v) => [v.id, v.home]));
    const groups = sorted.filter((g) => {
      const a = staged.acts[g.moves[0].step];
      // the word stands on the line of whoever acts, not of whoever is moved
      if (g.moves.every((m) => m.slide) || (a.motion === 'raise' && g.moves[0].who !== a.agent)) return false;
      if (a.motion !== 'circle') return true;
      return !seen.has(g.moves[0].step) && seen.add(g.moves[0].step); // both who circle share one word
    }).map((g) => {
      const a = staged.acts[g.moves[0].step];
      return { g, voice: g.voice, ways: g.moves.filter((m) => !m.slide).map((m) => m.pts), cites: citing[a.patient] ? a.patient : citing[a.agent] ? a.agent : null, kinds: [...new Set(g.kinds.values())] };
    });
    const at0 = staged.voices.filter((v) => !v.text).map((v) => at(v.id, Infinity));
    const spots = placeKinds(groups, at0, citing, { ball: BALL, turn: TURN });
    layer.innerHTML = spots.map((o) => `<g transform="translate(${o.x} ${o.y}) rotate(${o.angle})" class="${o.on ? 'on' : 'off'}${o.g.voice ? ' voice' : ''}">${o.on && !o.g.g.solid ? `<rect y="${-LINE / 2}" height="${LINE}"/>` : ''}<text y="${o.size * 0.34}" font-size="${o.size}"></text></g>`).join('');
    const els = [...layer.children];
    return (t) => spots.forEach((o, i) => {
      // during an act its own kind; otherwise all that passed along this line so far
      const all = [o.g, ...o.also].flatMap(({ g }) => [...g.kinds].map(([step, kind]) => ({ kind, t0: g.steps.get(step), step }))).filter((k) => !o.only || k.kind === o.only);
      const past = all.filter((k) => k.t0 < t), act = past.find((k) => t <= (tl.steps.find((s) => s.id === k.step)?.t1 ?? 0));
      const word = act ? act.kind : [...new Set(past.map((k) => k.kind))].join(' · ');
      els[i].style.display = word ? '' : 'none';
      if (!word) return;
      const text = els[i].querySelector('text'), rect = els[i].querySelector('rect');
      if (text.textContent !== word) {
        text.textContent = word;
        if (rect) { const w = wordWidth(word, o.size); rect.setAttribute('x', -w / 2); rect.setAttribute('width', w); }
      }
      if (rect && !o.g.voice) rect.style.fill = tone(past.length);
      els[i].classList.toggle('deep', o.g.g.steps.size >= 4 && [...o.g.g.steps.values()].filter((x) => x < t).length >= 4);
    });
  }
}

const [index, vocab] = await Promise.all([get('data/scenes/index.json'), get('data/vocab/vocab.json')]);
const rank = (x) => { const p = place(x); return ORDER.indexOf(p.masechet) * 1000 + p.n * 2 + (p.side === 'b'); };
const list = index.filter((x) => !SAME.includes(x.id));
list.splice(2, Infinity, ...list.slice(2).sort((a, b) => rank(a) - rank(b)));
const scenes = await Promise.all(list.map((x) => get(`data/scenes/${x.file}`)));
const grid = document.querySelector('#forms');
list.forEach((x, i) => {
  const name = caption(place(x)), b = board(scenes[i], vocab, i);
  const fig = document.createElement('figure');
  fig.innerHTML = `<a href="#${x.id}" aria-label="${name}, פתיחת הסצנה">${b.svg}</a><figcaption>${name}</figcaption>`;
  grid.append(fig);
  b.bind(fig);
});

// ---------- the scene in a window: its words on the right third, the board on the other two (D44)
const $ = (sel) => document.querySelector(sel);
const box = $('#scene'), stageEl = $('#stage'), bar = $('#seek'), toggle = $('#play'), words = $('#source');
let now = null;                          // the open scene: { draw, end, t, run, ... }

function mark(t) {
  const { steps, parts, spans } = now;
  const k = t === Infinity ? -1 : steps.findLastIndex((s) => s.t0 <= t);
  for (const row of spans) for (const el of row) el.className = '';
  steps.slice(0, k + 1).forEach((s, i) => {
    const p = parts[s.id];
    if (!p) return;
    // the marker runs along the part while the ball is on its way
    const u = i < k ? 1 : Math.min(1, (t - s.t0) / ((s.t1 - s.t0) * 0.6));
    const to = p.from + Math.ceil(u * (p.to - p.from));
    spans[p.seg].slice(p.from, i < k ? p.to : to).forEach((el) => { el.className = i < k ? 'read' : 'now'; });
  });
  if (k !== now.k) {
    now.k = k;
    const p = k >= 0 && parts[steps[k].id], el = p && spans[p.seg][p.from];
    if (el) {
      const a = el.getBoundingClientRect(), w = words.getBoundingClientRect();
      if (a.top < w.top + 20 || a.bottom > w.bottom - w.height * 0.3) words.scrollTo({ top: words.scrollTop + a.top - w.top - w.height * 0.3, behavior: 'smooth' });
    }
  }
}
function show(t) {
  now.t = t;
  now.draw(t); mark(t);
  bar.value = t === Infinity ? 0 : Math.round((t / now.end) * 1000);
}
function pause() {
  cancelAnimationFrame(now.run); now.run = 0;
  box.classList.remove('playing'); toggle.setAttribute('aria-label', 'נגן');
}
function play() {
  const from = now.t === Infinity || now.t >= now.end ? 0 : now.t, start = performance.now(), it = now;
  box.classList.add('playing'); toggle.setAttribute('aria-label', 'עצור');
  const step = (at) => {
    if (now !== it) return;
    const t = from + Math.max(0, at - start) / 1000 * PACE;
    if (t >= now.end) { pause(); show(Infinity); return; } // back to the finished form, as on the page
    show(t);
    now.run = requestAnimationFrame(step);
  };
  now.run = requestAnimationFrame(step);
}
const flip = () => (now.run ? pause() : play());

function open(id) {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  if (now) pause();
  const s = scenes[i], b = board(s, vocab, 'open', true);
  const { segments, parts } = readings(s.waxman.segments, b.staged.acts);
  $('#title').textContent = caption(place(list[i]));
  words.innerHTML = segments.map((g) => `<p>${g.words.map((w) => `<span>${w.replace(/&/g, '&amp;').replace(/</g, '&lt;')} </span>`).join('')}</p>`).join('');
  words.scrollTop = 0;
  stageEl.innerHTML = b.svg;
  now = { draw: b.bind(stageEl), end: Math.max(...b.tl.moves.map((m) => m.t1)) + 0.4, steps: b.tl.steps, parts, run: 0, k: -1,
    spans: [...words.children].map((el) => [...el.children]) };
  show(Infinity);
  if (!box.open) box.showModal();
  toggle.focus();
}
function shut() {
  if (now) pause();
  now = null;
  if (location.hash) history.pushState(null, '', location.pathname + location.search);
}
const follow = () => { const id = location.hash.slice(1); if (id) open(id); else if (box.open) box.close(); };
addEventListener('hashchange', follow);
addEventListener('popstate', follow);
box.addEventListener('close', shut);      // Esc, the X and a click outside all end here
box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
$('#close').addEventListener('click', () => box.close());
toggle.addEventListener('click', flip);
stageEl.addEventListener('click', flip);
bar.addEventListener('input', () => { pause(); show((bar.value / 1000) * now.end); });
box.addEventListener('keydown', (e) => {
  if (e.key === ' ' && e.target !== toggle && !e.target.closest('button')) { e.preventDefault(); flip(); }
});
// while it plays the button steps aside, and comes back with the pointer
for (const [id, name] of [['#who', 'names'], ['#what', 'kinds']]) $(id).addEventListener('click', (e) => {
  const on = box.classList.toggle(`show-${name}`);
  e.currentTarget.setAttribute('aria-pressed', on);
});
let idle = 0;
$('#show').addEventListener('pointermove', () => {
  box.classList.add('near'); clearTimeout(idle); idle = setTimeout(() => box.classList.remove('near'), 1600);
});

// ---------- the colour of the page (D47): the same three as on the visitor's page, kept for the next visit
function paint(name) {
  document.documentElement.dataset.tone = PAGES[name] ? name : 'brown';
  $('meta[name="theme-color"]').content = PAGES[look()];
  for (const b of document.querySelectorAll('.tones [data-tone]')) b.setAttribute('aria-pressed', b.dataset.tone === look());
  for (const el of document.querySelectorAll('image[data-src]')) el.setAttribute('href', ballOf(el.dataset.src));
}
for (const b of document.querySelectorAll('.tones [data-tone]')) b.addEventListener('click', () => {
  paint(b.dataset.tone);
  try { localStorage.setItem('forms-colour', b.dataset.tone); } catch { /* private window */ }
  unfold(null);
});
function unfold(one) {                    // one menu open at most; null closes them
  for (const el of document.querySelectorAll('.tones')) {
    el.querySelector('[role]').hidden = el !== one;
    el.querySelector('.pick').setAttribute('aria-expanded', el === one);
  }
}
addEventListener('click', (e) => {
  const pick = e.target.closest?.('.pick');
  unfold(pick && pick.getAttribute('aria-expanded') === 'false' ? pick.parentElement : null);
});
addEventListener('keydown', (e) => {      // Esc closes the menu first, and only then the window
  const open = e.key === 'Escape' && document.querySelector('.pick[aria-expanded="true"]');
  if (open) { e.preventDefault(); unfold(null); open.focus(); }
}, true);
paint(look());
document.body.dataset.ready = list.length;
follow();
