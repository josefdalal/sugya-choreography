// The page behind the poster's QR (D35, D37). Two sugyot, one motion to a frame; each frame plays,
// stops, and asks one question. The answers of each sugya are sent apart, so half a visit counts.
// The explanation and the names come only after an answer, or the test tests nothing.
import { stage, compile } from './vocab-motion.js';
import { ballAt } from './pair-motion.js';
import { easeInOut } from './geometry.js';

const $ = (s) => document.querySelector(s);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// always asks the server, so nobody meets old questions or an old address for the answers
const json = async (u) => (await fetch(u, { cache: 'no-cache' })).json();
const VOICE = 'unnamed:בת קול';
const RATE = 1.7, BALL = 0.083, LINE = 0.062;
// The page, the disc, everyone's lines, the names, and an edge that keeps the voice's ball white
// where the ground is light. The ball stays white in every tone: the questions call it by its colour.
const TONES = {
  pink: { title: 'ורוד', page: '#e947a1', disc: '#e947a1', line: '#fbc6d8', name: '#fff' },
  brown: { title: 'חום', page: '#ead9c0', disc: '#b98d63', line: '#e6cfb1', name: '#1c0d05', edge: '#000' },
  mono: { title: 'שחור לבן', page: '#fff', disc: '#d9d9d9', line: '#9b9b9b', name: '#000', edge: '#000' },
};
let tone = TONES.pink;
const UNSURE = 'לא הבנתי';

const [vocab, { keys, collect }] = await Promise.all([json('data/vocab/vocab.json'), json('data/vocab/keys.json')]);
const scenes = {};
for (const id of new Set(keys.map((k) => k.scene))) {
  const staged = stage(await json(`data/scenes/${id}.json`), vocab);
  scenes[id] = { ...staged, tl: compile(staged) };
}
// A key is a few stretches of its scene's timeline, one after the other. A step that was left out
// begins and ends with everyone in place, so the cut does not show. A push stops at the rim, as on
// the poster; the way back opens the next frame.
for (const [i, k] of keys.entries()) {
  const { tl } = scenes[k.scene];
  let at = 0;
  const last = keys[i - 1]?.parts.at(-1);
  k.parts = k.steps.map((n) => {
    const s = tl.steps[n];
    const pushed = s.motion === 'push' ? tl.moves.filter((m) => m.step === n && m.who !== s.agent).at(-1) : null;
    const part = { step: n, agent: s.agent, t0: last?.cut && n === last.step + 1 ? last.t1 : s.t0, cut: !!pushed, t1: pushed ? pushed.t1 : s.t1, at };
    at += part.t1 - part.t0 + 0.7;
    return part;
  });
  k.length = at - 0.7;
  k.start = keys.findIndex((q) => q.scene === k.scene);
  // what the earlier moments of the same sugya left on the board
  k.before_ = keys.slice(0, i).filter((q) => q.scene === k.scene).flatMap((q) => q.steps);
}

// ---------- the board
const cv = $('#board'), g = cv.getContext('2d');
let turn = keys[0].turn, shown = { key: keys[0], time: 0, names: false };

function draw() {
  const px = Math.round(cv.clientWidth * (window.devicePixelRatio || 1));
  if (cv.width !== px) cv.width = cv.height = px;
  const { key, time, names } = shown, { tl, voices } = scenes[key.scene];
  const R = px * 0.485, c = px / 2, a = (turn * Math.PI) / 180;
  const at = (p) => [c + (p.x * Math.cos(a) - p.y * Math.sin(a)) * R, c + (p.x * Math.sin(a) + p.y * Math.cos(a)) * R];
  const part = key.parts.filter((p) => time >= p.at).at(-1), t = Math.min(part.t1, part.t0 + time - part.at);
  g.clearRect(0, 0, px, px);
  g.beginPath(); g.arc(c, c, R, 0, 7); g.fillStyle = tone.disc; g.fill();
  g.lineCap = g.lineJoin = 'round'; g.lineWidth = LINE * R;
  const past = new Set([...key.before_, ...key.parts.filter((p) => p.at < part.at).map((p) => p.step)]);
  const lines = tl.moves.filter((m) => m.line && (past.has(m.step) || (m.step === part.step && t > m.t0)));
  for (const lit of [false, true]) for (const m of lines) if ((m.who === VOICE) === lit) {
    const u = past.has(m.step) || t >= m.t1 ? 1 : easeInOut((t - m.t0) / (m.t1 - m.t0));
    const n = Math.max(1, Math.round((m.pts.length - 1) * u));
    g.beginPath();
    for (let i = 0; i <= n; i++) g[i ? 'lineTo' : 'moveTo'](...at(m.pts[i]));
    g.strokeStyle = lit ? '#000' : tone.line; g.stroke();
  }
  g.beginPath(); g.arc(c, c, R * 0.985, 0, 7); g.lineWidth = R * 0.045; g.strokeStyle = '#000'; g.stroke();

  const pos = Object.fromEntries(voices.map((v) => [v.id, { ...ballAt(tl, v.id, t) }]));
  // balls are drawn larger than they roll, so whoever touches the voice keeps a ball's width away
  const s = pos[part.agent], v = pos[VOICE], d = Math.hypot(s.x - v.x, s.y - v.y);
  if (part.agent !== VOICE && d > 0 && d < 2 * BALL + 0.01) {
    const k = (2 * BALL + 0.01) / d;
    pos[part.agent] = { x: v.x + (s.x - v.x) * k, y: v.y + (s.y - v.y) * k };
  }
  const balls = () => {
    for (const o of voices) {
      const edge = o.light && tone.edge ? R * 0.022 : 0;
      g.beginPath(); g.arc(...at(pos[o.id]), BALL * R - edge / 2, 0, 7);
      g.fillStyle = o.light ? '#fff' : '#000'; g.fill();
      if (edge) { g.lineWidth = edge; g.strokeStyle = tone.edge; g.stroke(); }
    }
  };
  if (!names) return balls();
  const labels = [];
  const size = Math.max(R * 0.1, 16 * (window.devicePixelRatio || 1));
  g.font = `700 ${size}px "Noto Sans Hebrew", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
  const ringed = new Set(tl.steps.filter((q) => q.motion === 'enclose' && (past.has(q.id) || q.id === part.step)).map((q) => q.patient));
  for (const o of voices) {
    const name = o.id.startsWith('stam:') ? 'קול הגמרא' : o.name;
    const [x, y] = at(pos[o.id]), w = g.measureText(name).width / 2 + size * 0.2, up = o.light ? -1 : 1;
    const inRing = ringed.has(o.id) && Math.hypot(pos[o.id].x - tl.home[o.id].x, pos[o.id].y - tl.home[o.id].y) < 0.01;
    const ty = y + up * ((inRing ? 0.17 + LINE / 2 : BALL) * R + size * 0.62), half = Math.sqrt(Math.max(0, (R * 0.94) ** 2 - (Math.abs(ty - c) + size / 2) ** 2));
    const tx = Math.max(c - half + w, Math.min(c + half - w, x));
    g.lineWidth = size * 0.5; g.strokeStyle = tone.disc; g.strokeText(name, tx, ty);
    labels.push([name, tx, ty]);
  }
  // the balls go over the names' outline, so that no ball looks bitten
  balls();
  g.fillStyle = tone.name;
  for (const l of labels) g.fillText(...l);
}

let run = 0;
function play(key, then) {
  const id = ++run, from = turn, start = performance.now();
  const spin = Math.abs(from - key.turn) > 1 ? 900 : 300;
  shown = { key, time: 0, names: false };
  const frame = (now) => {
    if (id !== run) return;
    const ms = Math.max(0, now - start), u = Math.min(1, ms / spin);
    turn = from + (key.turn - from) * easeInOut(u);
    shown.time = Math.min(key.length, Math.max(0, ((ms - spin) / 1000) * RATE));
    draw();
    if (shown.time < key.length) requestAnimationFrame(frame); else then?.();
  };
  requestAnimationFrame(frame);
}
function still(key, names) { run++; turn = key.turn; shown = { key, time: key.length, names }; draw(); }

// ---------- the visit
const groups = [...new Set(keys.map((k) => k.start))].map((start) => ({ start, keys: keys.filter((k) => k.start === start) }));
const pages = groups.flatMap((q, n) => [...q.keys.map((k, i) => ({ n, i, key: k, at: q.start + i })), { n, sum: true }]);
// a random mark joins the two sendings of one visit; it says nothing about the visitor
const mark = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => (x % 36).toString(36)).join('');
const fresh = () => ({ visit: mark(), at: -1, answers: [], tones: [], sent: [], told: false });
const STORE = 'batkol-2';
let state = (() => { try { return JSON.parse(sessionStorage.getItem(STORE)); } catch { return null; } })() || fresh();
const keep = () => { try { sessionStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private window */ } };
const panel = (html) => { $('#panel').innerHTML = html; };
const on = (sel, f) => $(sel).addEventListener('click', f);

function go(at, told = false) {
  state.at = at; state.told = told; keep();
  const page = pages[at], group = groups[page?.n ?? 0];
  const now = page ? page.sum ? group.keys.length : page.i : -1;
  $('#dots').innerHTML = group.keys.map((_, i) => `<li class="${i < now ? 'done' : i === now ? 'now' : ''}"${i === now ? ' aria-current="step"' : ''}><span hidden>${i + 1}</span></li>`).join('');
  document.body.classList.toggle('told', told || at < 0);
  $('#board').hidden = !!page?.sum;
  window.scrollTo(0, 0);
  if (!page) return welcome();
  if (page.sum) return summary(page.n);
  if (told) { still(page.key, true); return explain(page); }
  return page.key.before ? doorway(page) : watch(page);
}

function welcome() {
  run++; turn = keys[0].turn; shown = { key: keys[0], time: 0, names: false }; draw();
  panel(`<h1 class="title">כוריאוגרפיה של שיח</h1><p>שתי סוגיות מהתלמוד, בתנועות קצרות. אחרי כל תנועה נעצור ונשאל שאלה אחת. אין תשובה נכונה, וזה לא מבחן שלך אלא שלנו. אפשר לשלוח לנו בסוף, וגם כבר אחרי הסוגיה הראשונה.</p>
    <p><b>תודה מראש, יוסף והקלוד שלו</b></p>
    <div class="row"><button class="main" id="next">התחלה</button></div>`);
  on('#next', () => go(0));
}
function doorway(page) {
  const k = page.key;
  run++; turn = k.turn; shown = { key: k, time: 0, names: false }; draw();
  panel(`<h2>${esc(k.before)}</h2><p>${esc(k.beforeText)}</p><div class="row"><button class="main" id="next">להמשיך</button></div>`);
  on('#next', () => watch(page));
}
function watch(page) {
  panel(`<h2>תנועה ${page.i + 1}</h2><p>להסתכל עד שהכדורים נעצרים.</p>`);
  play(page.key, () => ask(page));
}
function ask(page) {
  panel(`<h2><label for="answer">${esc(page.key.ask)}</label></h2><textarea id="answer" maxlength="400" placeholder="במילים שלך"></textarea>
    <div class="row"><button class="main" id="send" disabled>המשך</button><button id="unsure">${UNSURE}</button><button id="again">שוב</button></div>`);
  const box = $('#answer');
  box.value = state.draft || '';
  const ready = () => { $('#send').disabled = !box.value.trim(); };
  box.addEventListener('input', () => { state.draft = box.value; keep(); ready(); });
  ready();
  const done = (text) => { state.answers[page.at] = text; (state.tones ??= [])[page.at] = tone.title; state.draft = ''; go(state.at, true); };
  on('#send', () => done(box.value.trim()));
  on('#unsure', () => done(UNSURE));
  on('#again', () => watch(page));
}
function explain(page) {
  const k = page.key;
  panel(`<p class="quote">${esc(k.words)}</p><p class="ref">${esc(k.ref)}</p>
    <dl><dt>מה קרה</dt><dd>${esc(k.happened)}</dd><dt>מה נעשה</dt><dd>${esc(k.done)}</dd></dl>
    <div class="row"><button class="main" id="next">${pages[state.at + 1].sum ? 'לסיכום' : 'לתנועה הבאה'}</button></div>`);
  on('#next', () => go(state.at + 1));
}
function summary(n) {
  const { start, keys: own } = groups[n];
  panel(`<h1>מה ראית</h1><div id="deliver"></div><ol class="sum">${own.map((k, i) => `<li><p class="quote">${esc(k.words)}</p><p><b>${esc(k.ask)}</b> ${esc(state.answers[start + i])}</p><p><b>קרה:</b> ${esc(k.happened)}</p></li>`).join('')}</ol>
    ${n + 1 < groups.length ? '' : '<p class="small"><a href="vocab.html">לאוצר התנועות המלא</a></p>'}`);
  deliver(n);
}
// The answers go to the sheet behind `collect`, with no name and nothing that identifies the visitor.
// "Sent" is shown only once the sheet has confirmed the row; until then the answers stay here.
function deliver(n, failed = false) {
  const { start, keys: own } = groups[n], more = n + 1 < groups.length, sent = !!state.sent[n];
  const text = ['כוריאוגרפיה של שיח, מה ראיתי:', ...own.map((k, i) => `${i + 1}. ${k.ask} ${state.answers[start + i]}`)].join('\n');
  const on_ = more ? `<button${sent ? ' class="main"' : ''} id="onward">${sent || !collect ? 'לסוגיה השנייה' : 'להמשיך בלי לשלוח'}</button>` : '<button id="reset">מבקר חדש</button>';
  const row = (...x) => `<div class="row">${x.join('')}${on_}</div>`;
  $('#deliver').innerHTML = sent ? `<p class="quote">התשובות נשלחו, תודה</p>${row()}`
    : collect && !failed ? `<p class="small">נשמרות רק התשובות והצבע שבחרת, בלי שם. מספר אקראי מחבר בין שתי השליחות.</p>${row('<button class="main" id="send">שליחה</button>')}`
    : collect ? `<p><b>התשובות לא נשלחו.</b> הן עדיין בטלפון הזה.</p>${row('<button class="main" id="send">לנסות שוב</button>', '<button id="copy">העתקה</button>')}`
    : `<p class="small">התשובות נמצאות רק בטלפון הזה.</p>${row('<button id="copy">העתקה</button>')}`;
  const when = (sel, f) => { if ($(sel)) on(sel, f); };
  when('#send', async (e) => {
    const b = e.currentTarget, mine = state;
    b.disabled = true; b.textContent = 'שולח';
    let ok = false;
    try {
      // a plain text body keeps this a simple request, which the script can answer across sites
      const post = (from, cells) => fetch(collect, { method: 'POST', body: JSON.stringify({ visit: mine.visit, start: from, answers: cells }), signal: AbortSignal.timeout?.(20000) });
      const res = await post(start, own.map((_, i) => mine.answers[start + i]));
      ok = res.ok && (await res.json()).saved === true;
      // the colours the answers were given in go to the column after the last question; nice to have, never waited for
      if (ok) post(keys.length, [[...new Set((mine.tones || []).filter(Boolean))].join(', ')]).catch(() => {});
    } catch { /* told to the visitor below */ }
    if (ok) { mine.sent[n] = true; keep(); }
    // the visitor may have moved on while the answers were on their way
    if (state === mine && pages[state.at]?.sum && pages[state.at].n === n) deliver(n, !ok);
  });
  when('#copy', async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(text); b.textContent = 'הועתק'; } catch { b.textContent = 'ההעתקה נחסמה'; }
  });
  when('#onward', () => go(state.at + 1));
  when('#reset', () => { state = fresh(); go(-1); });
}

// ---------- the ground
function paint(name) {
  const id = TONES[name] ? name : 'pink';
  tone = TONES[id];
  document.documentElement.dataset.tone = id;
  $('meta[name="theme-color"]').content = tone.page;
  for (const b of document.querySelectorAll('#tones [data-tone]')) b.setAttribute('aria-pressed', b.dataset.tone === id);
  draw();
}
for (const b of document.querySelectorAll('#tones [data-tone]')) b.addEventListener('click', () => {
  paint(b.dataset.tone);
  try { localStorage.setItem('batkol-tone', b.dataset.tone); } catch { /* private window */ }
});
paint(document.documentElement.dataset.tone);

// ---------- a new visit, on the newest version of the page
async function restart() {
  state = fresh(); keep();
  // the page is taken from the server past the browser's own copy; scripts and styles carry their version
  try { await fetch(location.pathname, { cache: 'reload', signal: AbortSignal.timeout?.(5000) }); } catch { /* offline: the copy will do */ }
  location.reload();
}
const unsent = () => !!state.draft || groups.some((q, n) => !state.sent[n] && q.keys.some((_, i) => state.answers[q.start + i]));
$('#restart').addEventListener('click', () => {
  if (!unsent()) return restart();
  $('#sure').returnValue = 'no';
  $('#sure').showModal();
});
$('#sure').addEventListener('close', (e) => { if (e.currentTarget.returnValue === 'yes') restart(); });

window.addEventListener('resize', draw);
await Promise.race([document.fonts?.load('700 20px "Noto Sans Hebrew"', 'אבג'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
go(state.at < pages.length ? state.at : -1, state.told);
