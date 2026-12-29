// The page behind the poster's QR (D35). Four moments; each one plays, stops, and asks what the
// visitor saw. The explanation and the names come only after an answer, or the test tests nothing.
import { stage, compile } from './vocab-motion.js';
import { ballAt } from './pair-motion.js';
import { easeInOut } from './geometry.js';

const $ = (s) => document.querySelector(s);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const json = async (u) => (await fetch(u)).json();
const VOICE = 'unnamed:בת קול';
const RATE = 1.7, BALL = 0.083, LINE = 0.062;
const UNSURE = 'לא הבנתי';

const [vocab, { keys, collect }] = await Promise.all([json('data/vocab/vocab.json'), json('data/vocab/keys.json')]);
const scenes = {};
for (const id of new Set(keys.map((k) => k.scene))) {
  const staged = stage(await json(`data/scenes/${id}.json`), vocab);
  scenes[id] = { ...staged, tl: compile(staged) };
}
// A key is a few stretches of its scene's timeline, one after the other. A step that was left out
// begins and ends with everyone in place, so the cut does not show.
for (const [i, k] of keys.entries()) {
  const { tl } = scenes[k.scene];
  let at = 0;
  k.parts = k.steps.map((n) => {
    const s = tl.steps[n];
    const pushed = s.motion === 'push' ? tl.moves.filter((m) => m.step === n && m.who !== s.agent).at(-1) : null;
    const part = { step: n, agent: s.agent, t0: s.t0, t1: pushed ? pushed.t1 : s.t1, at };
    at += part.t1 - part.t0 + 0.7;
    return part;
  });
  k.length = at - 0.7;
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
  g.beginPath(); g.arc(c, c, R, 0, 7); g.fillStyle = '#d82e84'; g.fill();
  g.lineCap = g.lineJoin = 'round'; g.lineWidth = LINE * R;
  const past = new Set([...key.before_, ...key.parts.filter((p) => p.at < part.at).map((p) => p.step)]);
  const lines = tl.moves.filter((m) => m.line && (past.has(m.step) || (m.step === part.step && t > m.t0)));
  for (const lit of [false, true]) for (const m of lines) if ((m.who === VOICE) === lit) {
    const u = past.has(m.step) || t >= m.t1 ? 1 : easeInOut((t - m.t0) / (m.t1 - m.t0));
    const n = Math.max(1, Math.round((m.pts.length - 1) * u));
    g.beginPath();
    for (let i = 0; i <= n; i++) g[i ? 'lineTo' : 'moveTo'](...at(m.pts[i]));
    g.strokeStyle = lit ? '#000' : '#f2b7c1'; g.stroke();
  }
  g.beginPath(); g.arc(c, c, R * 0.985, 0, 7); g.lineWidth = R * 0.045; g.strokeStyle = '#000'; g.stroke();

  const pos = Object.fromEntries(voices.map((v) => [v.id, { ...ballAt(tl, v.id, t) }]));
  // balls are drawn larger than they roll, so whoever touches the voice keeps a ball's width away
  const s = pos[part.agent], v = pos[VOICE], d = Math.hypot(s.x - v.x, s.y - v.y);
  if (part.agent !== VOICE && d > 0 && d < 2 * BALL + 0.01) {
    const k = (2 * BALL + 0.01) / d;
    pos[part.agent] = { x: v.x + (s.x - v.x) * k, y: v.y + (s.y - v.y) * k };
  }
  for (const o of voices) {
    g.beginPath(); g.arc(...at(pos[o.id]), BALL * R, 0, 7);
    g.fillStyle = o.light ? '#fff' : '#000'; g.fill();
  }
  if (!names) return;
  const size = Math.max(R * 0.125, 17 * (window.devicePixelRatio || 1));
  g.font = `700 ${size}px "Karantina", "Heebo", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
  const ringed = new Set(tl.steps.filter((q) => q.motion === 'enclose' && (past.has(q.id) || q.id === part.step)).map((q) => q.patient));
  for (const o of voices) {
    const name = o.id.startsWith('stam:') ? 'קול הגמרא' : o.name;
    const [x, y] = at(pos[o.id]), w = g.measureText(name).width / 2 + size * 0.2, up = o.light ? -1 : 1;
    const inRing = ringed.has(o.id) && Math.hypot(pos[o.id].x - tl.home[o.id].x, pos[o.id].y - tl.home[o.id].y) < 0.01;
    const ty = y + up * ((inRing ? 0.17 + LINE / 2 : BALL) * R + size * 0.62), half = Math.sqrt(Math.max(0, (R * 0.94) ** 2 - (Math.abs(ty - c) + size / 2) ** 2));
    const tx = Math.max(c - half + w, Math.min(c + half - w, x));
    g.lineWidth = size * 0.3; g.strokeStyle = '#d82e84'; g.strokeText(name, tx, ty);
    g.fillStyle = '#fff'; g.fillText(name, tx, ty);
  }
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
const saved = (() => { try { return JSON.parse(sessionStorage.getItem('batkol')); } catch { return null; } })();
const state = saved?.answers ? saved : { at: -1, answers: [], told: false };
const keep = () => { try { sessionStorage.setItem('batkol', JSON.stringify(state)); } catch { /* private window */ } };
const panel = (html) => { $('#panel').innerHTML = html; };
const on = (sel, f) => $(sel).addEventListener('click', f);

function go(at, told = false) {
  state.at = at; state.told = told; keep();
  $('#dots').innerHTML = keys.map((_, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}><span hidden>${i + 1}</span></li>`).join('');
  $('#board').hidden = at >= keys.length;
  window.scrollTo(0, 0);
  if (at < 0) return welcome();
  if (at >= keys.length) return summary();
  if (told) { still(keys[at], true); return explain(at); }
  return keys[at].before ? doorway(at) : watch(at);
}

function welcome() {
  run++; turn = keys[0].turn; shown = { key: keys[0], time: 0, names: false }; draw();
  panel(`<h1>כוריאוגרפיה של שיח</h1><p>ארבע תנועות קצרות. אחרי כל אחת נעצור ונשאל שאלה אחת. אין תשובה נכונה, וזה לא מבחן שלך אלא שלנו.</p>
    <div class="row"><button class="main" id="next">התחלה</button></div>`);
  on('#next', () => go(0));
}
function doorway(at) {
  const k = keys[at];
  run++; turn = k.turn; shown = { key: k, time: 0, names: false }; draw();
  panel(`<h2>${esc(k.before)}</h2><p>${esc(k.beforeText)}</p><div class="row"><button class="main" id="next">להמשיך</button></div>`);
  on('#next', () => watch(at));
}
function watch(at) {
  panel(`<h2>תנועה ${at + 1}</h2><p>להסתכל עד שהכדורים נעצרים.</p>`);
  play(keys[at], () => ask(at));
}
function ask(at) {
  panel(`<h2><label for="answer">${esc(keys[at].ask)}</label></h2><textarea id="answer" maxlength="400" placeholder="במילים שלך"></textarea>
    <div class="row"><button class="main" id="send" disabled>המשך</button><button id="unsure">${UNSURE}</button><button id="again">שוב</button></div>`);
  const box = $('#answer');
  box.value = state.draft || '';
  const ready = () => { $('#send').disabled = !box.value.trim(); };
  box.addEventListener('input', () => { state.draft = box.value; keep(); ready(); });
  ready();
  const done = (text) => { state.answers[at] = text; state.draft = ''; go(at, true); };
  on('#send', () => done(box.value.trim()));
  on('#unsure', () => done(UNSURE));
  on('#again', () => watch(at));
}
const what = (k) => `<p class="quote">${esc(k.words)}</p><p class="ref">${esc(k.ref)}</p>
  <dl><dt>מה קרה</dt><dd>${esc(k.happened)}</dd><dt>מה נעשה</dt><dd>${esc(k.done)}</dd></dl>`;
function explain(at) {
  panel(`${what(keys[at])}<div class="row"><button class="main" id="next">${at + 1 < keys.length ? 'לתנועה הבאה' : 'לסיכום'}</button></div>`);
  on('#next', () => go(at + 1));
}
function summary() {
  const text = ['כוריאוגרפיה של שיח, מה ראיתי:', ...keys.map((k, i) => `${i + 1}. ${k.ask} ${state.answers[i]}`)].join('\n');
  panel(`<h1>מה ראית</h1><ol class="sum">${keys.map((k, i) => `<li><p class="quote">${esc(k.words)}</p><p><b>${esc(k.ask)}</b> ${esc(state.answers[i])}</p><p><b>קרה:</b> ${esc(k.happened)}</p></li>`).join('')}</ol>
    <div id="deliver"></div><p class="small"><a href="vocab.html">לאוצר התנועות המלא</a></p>`);
  deliver(text);
}
// The answers go to the sheet behind `collect`, with no name and nothing that identifies the visitor.
// "Sent" is shown only once the sheet has confirmed the row; until then the answers stay here.
function deliver(text, failed = false) {
  const reset = '<button id="reset">מבקר חדש</button>';
  const share = `${navigator.share ? '<button class="main" id="share">שליחת התשובות</button>' : ''}<button id="copy"${navigator.share ? '' : ' class="main"'}>העתקה</button>`;
  $('#deliver').innerHTML = state.sent ? `<h2 class="quote">התשובות נשלחו, תודה</h2><div class="row">${reset}</div>`
    : collect && !failed ? `<p class="small">נשמרות רק התשובות, בלי שם.</p><div class="row"><button class="main" id="send">שליחה</button></div>`
    : collect ? `<p><b>התשובות לא נשלחו.</b> הן עדיין בטלפון הזה.</p><div class="row"><button class="main" id="send">לנסות שוב</button><button id="copy">העתקה</button></div>`
    : `<p class="small">התשובות נמצאות רק בטלפון הזה. הן יגיעו אלינו רק אם תבחרו לשלוח אותן.</p><div class="row">${share}${reset}</div>`;
  const when = (sel, f) => { if ($(sel)) on(sel, f); };
  when('#send', async (e) => {
    const b = e.currentTarget;
    b.disabled = true; b.textContent = 'שולח';
    try {
      // a plain text body keeps this a simple request, which the script can answer across sites
      const res = await fetch(collect, { method: 'POST', body: JSON.stringify({ answers: state.answers }), signal: AbortSignal.timeout?.(20000) });
      if (!res.ok || !(await res.json()).saved) throw new Error('not saved');
      state.sent = true; keep(); deliver(text);
    } catch { deliver(text, true); }
  });
  when('#share', () => navigator.share({ text }).catch(() => {}));
  when('#copy', async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(text); b.textContent = 'הועתק'; } catch { b.textContent = 'ההעתקה נחסמה'; }
  });
  when('#reset', () => { state.answers = []; state.draft = ''; state.sent = false; go(-1); });
}

window.addEventListener('resize', draw);
await Promise.race([document.fonts?.load('700 20px "Karantina"', 'אבג'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
go(Math.min(state.at, keys.length), state.told);
