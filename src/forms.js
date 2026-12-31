// The atlas of forms (D41): every Bat Kol sugya in the look of the printed poster, all from the one motion
// engine (vocab-motion.js + data/vocab/vocab.json). A change to a motion there changes every board here.
import { stage, compile } from './vocab-motion.js';
import { ballAt } from './pair-motion.js';

const get = async (f) => (await fetch(f, { cache: 'no-cache' })).json();
// measured from the print PDF, as fractions of the board radius
const LINE = 0.07, BALL = 0.135, RING = 0.034, TURN = -40.35;
const MOVING = 0.0625;                   // while it plays a ball has the engine's true size, so that a touch is a touch
const LIGHT = [248, 167, 193], VOICE = 'unnamed:בת קול';
const PACE = 2.2, DOT = 0.034;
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
// a line gone over again keeps its thickness and turns lighter; from five times on it is white
const tone = (n) => `rgb(${LIGHT.map((v) => Math.round(v + (255 - v) * Math.min(1, (n - 1) / 4)))})`;
const d = (pts) => `M${pts.map((p) => `${p.x.toFixed(4)} ${p.y.toFixed(4)}`).join('L')}`;

function board(scene, vocab, uid) {
  const staged = stage(scene, vocab, { plain: true, all: !PRINTED.includes(scene.id) }), tl = compile(staged, {}, { plain: true });
  const groups = {};
  for (const m of tl.moves) {
    if (!m.line) continue;
    const a = staged.acts[m.step], voice = m.who === VOICE;
    const key = ['circle', 'raise'].includes(a.motion) ? `${m.step} ${m.who}` : `${[a.agent, a.patient].sort().join('|')}|${voice}`;
    const g = groups[key] ||= { steps: new Map(), solid: false, moves: [], voice };
    g.steps.set(m.step, Math.min(m.t0, g.steps.get(m.step) ?? Infinity));
    g.solid ||= m.line === 'explicit';
    g.moves.push(m);
  }
  const sorted = Object.values(groups).sort((a, b) => a.voice - b.voice || a.steps.size - b.steps.size);
  const paths = (cls) => sorted.map((g, i) => g.moves.map((m, j) => `<path class="${cls}" data-k="${i} ${j}" d="${d(m.pts)}"${g.solid ? '' : ` stroke-dasharray="${LINE * 0.25} ${LINE * 1.45}"`}/>`).join('')).join('');
  let dark = 0;
  const dots = staged.voices.filter((v) => v.text);
  const balls = staged.voices.filter((v) => !v.text).map((v) => ({ id: v.id, src: v.light ? 'light' : (dark++ % 3) + 1 }));
  const svg = `<svg viewBox="-1.04 -1.04 2.08 2.08" aria-hidden="true"><g transform="rotate(${TURN})" fill="none" stroke-width="${LINE}" stroke-linecap="round" stroke-linejoin="round">
<circle class="ring" r="1.02" stroke-width="${RING}"/>${paths('line')}
<mask id="on-${uid}" maskUnits="userSpaceOnUse" x="-1.1" y="-1.1" width="2.2" height="2.2"><g stroke="#fff">${paths('cut')}</g></mask>
<g mask="url(#on-${uid})">${balls.map(() => '<circle class="shade" filter="url(#soft)"/>').join('')}</g>
${dots.map((v) => `<circle class="text" cx="${v.home.x}" cy="${v.home.y}" r="${DOT}"/>`).join('')}
${balls.map((b) => `<image href="img/ball-${b.src}.webp"/>`).join('')}</g></svg>`;

  return { svg, tl, bind(root) {
    const all = (sel) => [...root.querySelectorAll(sel)];
    const lines = all('.line'), cuts = all('.cut'), shades = all('.shade'), images = all('image');
    const of = lines.map((el) => { const [i, j] = el.dataset.k.split(' '); return { g: sorted[i], m: sorted[i].moves[j] }; });
    const draw = (t, r) => {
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
        const p = ballAt(tl, b.id, t), k = r / BALL;
        const set = (el, o) => { for (const [n, v] of Object.entries(o)) el.setAttribute(n, v); };
        set(shades[i], { cx: p.x + 0.045 * k, cy: p.y + 0.055 * k, r });
        set(images[i], { x: p.x - r * 1.05, y: p.y - r * 1.05, width: r * 2.1, height: r * 2.1 });
      });
    };
    draw(Infinity, BALL);
    let run = 0;
    return {
      stop() { cancelAnimationFrame(run); run = 0; draw(Infinity, BALL); for (const [i, { m }] of of.entries()) { lines[i].setAttribute('d', d(m.pts)); cuts[i].setAttribute('d', d(m.pts)); delete lines[i].dataset.part; } },
      get playing() { return !!run; },
      play(done) {
        const start = performance.now(), end = Math.max(...tl.moves.map((m) => m.t1)) + 0.4;
        const pace = Math.max(PACE, end / 24); // a crowded sugya plays faster, never longer than about 25 seconds
        const step = (now) => {
          const t = (now - start) / 1000 * pace;
          // the balls grow back to the size of the print once the last act is over
          const grow = Math.min(1, Math.max(0, (t - end) / (pace * 0.55)));
          draw(t, MOVING + (BALL - MOVING) * grow * (2 - grow));
          if (grow < 1) run = requestAnimationFrame(step); else { run = 0; done(); }
        };
        run = requestAnimationFrame(step);
      },
    };
  } };
}

const [index, vocab] = await Promise.all([get('data/scenes/index.json'), get('data/vocab/vocab.json')]);
const rank = (x) => { const p = place(x); return ORDER.indexOf(p.masechet) * 1000 + p.n * 2 + (p.side === 'b'); };
const list = index.filter((x) => !SAME.includes(x.id));
list.splice(2, Infinity, ...list.slice(2).sort((a, b) => rank(a) - rank(b)));
const scenes = await Promise.all(list.map((x) => get(`data/scenes/${x.file}`)));
const grid = document.querySelector('#forms');
let current = null;
list.forEach((x, i) => {
  const name = caption(place(x)), b = board(scenes[i], vocab, i);
  const fig = document.createElement('figure');
  fig.id = x.id;
  fig.innerHTML = `<button type="button" aria-label="${name}, ניגון התנועה">${b.svg}</button><figcaption>${name}</figcaption>`;
  grid.append(fig);
  const act = b.bind(fig);
  fig.querySelector('button').addEventListener('click', () => {
    const was = act.playing;
    current?.stop(); current = null;
    if (!was) { current = act; act.play(() => { act.stop(); if (current === act) current = null; }); }
  });
});
document.body.dataset.ready = list.length;
