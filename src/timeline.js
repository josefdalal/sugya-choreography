// Timeline of the sages: every authority in Waxman's sage graph, placed by the generation he gives
// (D18), with Sefaria's approximate years per generation as a separate layer (D19), region colour
// read only from his own note (D20), his graph's relations drawn for the selected sage, and the
// Hyman-based bio record shown verbatim beside it. Nothing is invented: what is missing is shown
// as missing.
import { forceSimulation, forceX, forceY, forceCollide } from './vendor/d3-force.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plain = (s) => String(s ?? '').replace(/[\u0591-\u05C7]/g, '').replace(/['"׳״]/g, '').toLowerCase().trim();

const data = await (await fetch('data/people/sages.json')).json();
let decisions = null;
try { decisions = await (await fetch('data/decisions.json')).json(); } catch {}
let bio = null; // loaded on first open
const loadBio = async () => bio ??= (await (await fetch('data/people/bio.json')).json()).entries;

const SAGES = data.sages;
const BY_ID = new Map(SAGES.map((s) => [s.id, s]));
const PERIODS = data.sefariaPeriods;

// ---- slots (D18) ----
const NT = 6, NA = 8, GAP = 1;
const NOGEN = NT + NA + GAP;          // column of those with no generation in Waxman's data
const SLOTS = NOGEN + 1;
const W = 100;                         // world width of one slot
const posOfGen = (at, n) => at === 'tanna' ? n - 1 : NT + n - 1;
function slotOf(s) {
  if (!s.gens.length || (s.at !== 'tanna' && s.at !== 'amora')) return NOGEN;
  const ps = s.gens.map((n) => posOfGen(s.at, n));
  return (Math.min(...ps) + Math.max(...ps)) / 2;
}
const isHalf = (p) => p % 1 !== 0;
const codeOf = (at, n) => (at === 'tanna' ? 'T' : 'A') + n;

// Sefaria estimate for one sage, or null (D19)
function sefariaFor(s) {
  if (!s.gens.length || (s.at !== 'tanna' && s.at !== 'amora')) return null;
  const codes = [...new Set(s.gens.map((n) => codeOf(s.at, n)))];
  if (codes.length === 1) return PERIODS[codes[0]] ? { codes, p: [PERIODS[codes[0]]] } : { codes, missing: codes };
  const joint = PERIODS[codes.join('/')];
  if (joint) return { codes, p: [joint] };
  const ps = codes.map((c) => PERIODS[c]);
  if (ps.some((p) => !p)) return { codes, missing: codes.filter((c) => !PERIODS[c]), p: ps.filter(Boolean) };
  return { codes, p: ps };
}
const yr = (y) => y < 0 ? `${-y} לפנה"ס` : `${y}`;
const LRI = '\u2066', PDI = '\u2069'; // keep year ranges left-to-right inside Hebrew text
const span = (a, b) => `${LRI}${a}–${b}${PDI}`;
function sefariaText(est) {
  if (!est) return null;
  if (est.missing?.length && !(est.p?.length)) return `אין לספריא תקופה ל־${est.missing.join(', ')}`;
  const ys = est.p.map((p) => p.years).filter(Boolean);
  const a = Math.min(...ys.map((y) => y[0])), b = Math.max(...ys.map((y) => y[1]));
  const names = est.p.map((p) => p.name.he).join(' + ');
  return `בערך ${span(yr(a), yr(b))} לספירה · ${names}` + (est.missing?.length ? ` (אין לספריא ${est.missing.join(', ')})` : '');
}

// ---- appearance ----
const COLORS = {
  region: { bavel: '#7fb0e0', ey: '#e0b36a', both: '#b49ce0', none: '#5f5c55' },
  type: { tanna: '#e0b36a', amora: '#7fb0e0', unknown: '#5f5c55' },
  bio: { full: '#e9e5dc', hyman: '#9c978b', none: '#4a4842' },
  dated: { yes: '#ff8a6a', no: '#4a4842' },
};
const LEGEND = {
  region: [['bavel', 'בבל'], ['ey', 'ארץ ישראל'], ['both', 'בבל וארץ ישראל'], ['none', 'לא צוין בהערה שלו']],
  type: [['tanna', 'תנא'], ['amora', 'אמורא'], ['unknown', 'לא ידוע']],
  bio: [['full', 'כרטיס ביוגרפיה (היימן, אצל ווקסמן)'], ['hyman', 'ערך אצל היימן בלי כרטיס'], ['none', 'אין']],
  dated: [['yes', 'אירוע מתוארך (מניין שטרות)'], ['no', 'אין תאריך']],
};
const datedOf = (s) => s.bio?.chronology?.datedEvents || [];
function colorKey(s, by) {
  if (by === 'region') return s.region || 'none';
  if (by === 'type') return s.at === 'tanna' || s.at === 'amora' ? s.at : 'unknown';
  if (by === 'bio') return s.bio ? 'full' : s.hyman ? 'hyman' : 'none';
  return datedOf(s).length ? 'yes' : 'no';
}
const PRED_HE = {
  studentOf: 'תלמיד של', teacherOf: 'רבו של', transmitsFrom: 'מוסר בשם', transmitsTo: 'נמסר ממנו אל',
  colleagueOf: 'חבר של', contemporaryOf: 'בן דורו של', disputesWith: 'חולק עם',
  hasFather: 'אביו', hasSon: 'בנו', hasBrother: 'אחיו', hasDaughter: 'בתו', hasFatherInLaw: 'חמיו',
  hasGrandfather: 'סבו', hasGrandson: 'נכדו', hasHusband: 'בעלה', hasMother: 'אמו', hasNephew: 'אחיינו',
  hasSister: 'אחותו', hasUncle: 'דודו', hasWife: 'אשתו', descendantOf: 'צאצא של', relatedTo: 'קרוב של',
  activeIn: 'פעל ב', bornInPlace: 'נולד ב', burialPlace: 'נקבר ב', cameFrom: 'בא מ', diedInPlace: 'נפטר ב',
  residedIn: 'ישב ב', headedAcademy: 'עמד בראש ישיבה ב', heldOffice: 'נשא במשרה', memberOfAcademy: 'חבר בישיבה ב',
};
const FAMILY_OF = (p) => /^(studentOf|teacherOf|transmits)/.test(p) ? 'learn'
  : /^(has|descendantOf|relatedTo)/.test(p) ? 'kin' : /^(colleagueOf|contemporaryOf)$/.test(p) ? 'peer'
  : p === 'disputesWith' ? 'dispute' : 'other';
const FAMILY_COLOR = { learn: '#ffe9c7', kin: '#c49ae0', peer: '#7fb0e0', dispute: '#e07a6a', other: '#8d887d' };
const FAMILY_HE = { learn: 'לימוד ומסירה', kin: 'משפחה', peer: 'חברים ובני דור', dispute: 'מחלוקת', other: 'אחר' };
const TYPE_HE = { tanna: 'תנא', amora: 'אמורא', unknown: 'לא ידוע' };
const KIND_HE = { single: '', sub: 'תת־דור', range: 'טווח דורות', either: 'ספק בין שני דורות', none: 'אין דור', unparsed: 'לא פוענח' };

// ---- adjacency from Waxman's graph ----
const OUT = new Map(), IN = new Map(), OTHER = new Map();
for (const e of data.edges) {
  (OUT.get(e[0]) || OUT.set(e[0], []).get(e[0])).push(e);
  (IN.get(e[1]) || IN.set(e[1], []).get(e[1])).push(e);
}
for (const e of data.edgesOther) (OTHER.get(e[0]) || OTHER.set(e[0], []).get(e[0])).push(e);

// ---- state ----
const opts = { color: 'region', size: 'degree', years: true, links: true };
let sel = null, hover = null, query = '', matches = null;
const canvas = $('#tl-board'), ctx = canvas.getContext('2d');
let dpr = 1, cw = 0, ch = 0;
const view = { k: 1, tx: 0, ty: 0 };
const HEAD = 96; // screen px reserved for the axis

const radius = (s) => opts.size === 'uniform' ? 3.2 : Math.min(10, 2.2 + Math.sqrt(s.d || 0) * 0.42);

// ---- layout: each sage held inside its slot, packed by collision; well-connected ones toward the middle ----
let nodes = [];
function layout() {
  const groups = new Map();
  for (const s of SAGES) {
    const p = slotOf(s);
    (groups.get(p) || groups.set(p, []).get(p)).push(s);
  }
  nodes = [];
  for (const [p, list] of groups) {
    list.sort((a, b) => (b.d || 0) - (a.d || 0));
    const cx = (SLOTS - p - 0.5) * W; // RTL: earliest on the right
    const half = (p === NOGEN ? 0.42 : isHalf(p) ? 0.09 : 0.38) * W;
    list.forEach((s, i) => {
      const j = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
      nodes.push({ s, p, cx, half, r: radius(s), x: cx + ((i * 37) % 11 - 5), y: j * 2.2, hollow: s.genKind === 'range' || s.genKind === 'either' });
    });
  }
  const sim = forceSimulation(nodes)
    .force('x', forceX((n) => n.cx).strength(0.6))
    .force('y', forceY(0).strength(0.035))
    .force('c', forceCollide((n) => n.r + 0.9).iterations(2))
    .stop();
  for (let i = 0; i < 260; i++) {
    sim.tick();
    for (const n of nodes) n.x = Math.max(n.cx - n.half, Math.min(n.cx + n.half, n.x));
  }
  for (const n of nodes) n.s._n = n;
}

function fit() {
  let y0 = Infinity, y1 = -Infinity;
  for (const n of nodes) { y0 = Math.min(y0, n.y - n.r); y1 = Math.max(y1, n.y + n.r); }
  const ww = SLOTS * W, wh = y1 - y0;
  const k = Math.min((cw - 30) / ww, (ch - HEAD - 50) / wh);
  view.k = k; view.tx = (cw - ww * k) / 2; view.ty = HEAD + 10 + (ch - HEAD - 50 - wh * k) / 2 - y0 * k;
}
const sx = (x) => x * view.k + view.tx, sy = (y) => y * view.k + view.ty;

function resize() {
  dpr = window.devicePixelRatio || 1;
  const r = canvas.getBoundingClientRect();
  cw = r.width; ch = r.height;
  canvas.width = cw * dpr; canvas.height = ch * dpr;
}

// ---- drawing ----
function related(id) {
  const set = new Map();
  for (const e of OUT.get(id) || []) set.set(e[1], FAMILY_OF(e[2]));
  for (const e of IN.get(id) || []) if (!set.has(e[0])) set.set(e[0], FAMILY_OF(e[2]));
  return set;
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = '#0b0b0a'; ctx.fillRect(0, 0, cw, ch);

  // slot separators and axis
  ctx.font = '12px system-ui, Segoe UI, Arial';
  ctx.textAlign = 'center';
  for (let p = 0; p < SLOTS; p++) {
    if (p === NT + NA) continue;
    const x0 = sx((SLOTS - p) * W), x1 = sx((SLOTS - p - 1) * W), xm = (x0 + x1) / 2;
    ctx.strokeStyle = '#1d1c1a'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x1, HEAD - 30); ctx.lineTo(x1, ch); ctx.stroke();
    if (x0 < -40 || x1 > cw + 40) continue;
    ctx.fillStyle = '#e9e5dc';
    if (p === NOGEN) { ctx.fillText('ללא דור', xm, HEAD - 38); ctx.fillStyle = '#8d887d'; ctx.fillText('אצל ווקסמן', xm, HEAD - 22); continue; }
    const at = p < NT ? 'tanna' : 'amora', n = p < NT ? p + 1 : p - NT + 1;
    ctx.fillText(`דור ${n}`, xm, HEAD - 38);
    if (opts.years) {
      const per = PERIODS[codeOf(at, n)];
      ctx.fillStyle = per ? '#c9a75a' : '#5f5c55';
      ctx.direction = per?.years ? 'ltr' : 'rtl';
      ctx.fillText(per?.years ? `${yr(per.years[0])}–${yr(per.years[1])}` : 'אין שנים בספריא', xm, HEAD - 22);
      ctx.direction = 'rtl';
    }
  }
  // era bands
  const band = (p0, p1, label) => {
    const xa = sx((SLOTS - p0) * W), xb = sx((SLOTS - p1) * W);
    ctx.strokeStyle = '#3a3833'; ctx.beginPath(); ctx.moveTo(xa - 4, HEAD - 64); ctx.lineTo(xb + 4, HEAD - 64); ctx.stroke();
    ctx.fillStyle = '#ffe9c7'; ctx.font = '600 13px system-ui, Segoe UI, Arial';
    ctx.fillText(label, (xa + xb) / 2, HEAD - 70); ctx.font = '12px system-ui, Segoe UI, Arial';
  };
  band(0, NT, 'תנאים'); band(NT, NT + NA, 'אמוראים');
  if (opts.years) {
    const ta = PERIODS.TA;
    if (ta?.years) {
      const xb = sx((SLOTS - NT) * W);
      ctx.fillStyle = '#8a7444'; ctx.font = '10.5px system-ui, Segoe UI, Arial';
      ctx.fillText(`מעבר ${span(ta.years[0], ta.years[1])}`, xb, HEAD - 8); ctx.font = '12px system-ui, Segoe UI, Arial';
    }
    ctx.fillStyle = '#6d6a63'; ctx.textAlign = 'right'; ctx.font = '11px system-ui, Segoe UI, Arial';
    ctx.fillText('שנים: שיעור לפי ספריא', cw - 14, HEAD - 8); ctx.textAlign = 'center';
  }

  ctx.save();
  ctx.beginPath(); ctx.rect(0, HEAD, cw, ch - HEAD); ctx.clip();

  const rel = sel ? related(sel.id) : null;
  // links of the selected sage
  if (sel && opts.links) {
    const a = sel._n;
    for (const [id, fam] of rel) {
      const b = BY_ID.get(id)?._n; if (!b) continue;
      const x0 = sx(a.x), y0 = sy(a.y), x1 = sx(b.x), y1 = sy(b.y);
      const mx = (x0 + x1) / 2, my = Math.min(y0, y1) - Math.abs(x1 - x0) * 0.25 - 10;
      ctx.strokeStyle = FAMILY_COLOR[fam]; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const dim = (s) => (matches && !matches.has(s.id)) || (sel && s !== sel && !rel.has(s.id));
  for (const n of nodes) {
    const s = n.s, x = sx(n.x), y = sy(n.y), r = Math.max(1.2, n.r * view.k);
    if (x < -20 || x > cw + 20 || y < HEAD - 20 || y > ch + 20) continue;
    const c = COLORS[opts.color][colorKey(s, opts.color)];
    ctx.globalAlpha = dim(s) ? 0.14 : 1;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (n.hollow) { ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, r * 0.35); ctx.stroke(); }
    else { ctx.fillStyle = c; ctx.fill(); }
    if (s === sel || s === hover) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  // names: when there is room, or for the selected sage and its relations
  ctx.font = '11.5px system-ui, Segoe UI, Arial'; ctx.textAlign = 'center';
  for (const n of nodes) {
    const s = n.s, r = n.r * view.k;
    const show = s === sel || s === hover || (rel && rel.has(s.id) && view.k > 0.9) || (r > 6.5 && !dim(s)) || (matches && matches.has(s.id) && matches.size < 40);
    if (!show) continue;
    const x = sx(n.x), y = sy(n.y) - r - 4;
    if (x < 0 || x > cw || y < HEAD) continue;
    const t = plain(s.l) ? s.l.replace(/[\u0591-\u05C7]/g, '') : s.en;
    ctx.lineWidth = 3; ctx.strokeStyle = '#0b0b0a'; ctx.strokeText(t, x, y);
    ctx.fillStyle = s === sel ? '#fff' : '#d8d3c8'; ctx.fillText(t, x, y);
  }
  ctx.restore();
}

// ---- interaction ----
function pick(mx, my) {
  let best = null, bd = Infinity;
  for (const n of nodes) {
    const dx = sx(n.x) - mx, dy = sy(n.y) - my, d = Math.hypot(dx, dy);
    const r = Math.max(4, n.r * view.k + 2);
    if (d < r && d < bd) { best = n.s; bd = d; }
  }
  return best;
}
let drag = null;
canvas.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false }; });
window.addEventListener('mouseup', (e) => {
  if (drag && !drag.moved) {
    const r = canvas.getBoundingClientRect();
    const s = pick(e.clientX - r.left, e.clientY - r.top);
    if (e.target === canvas) select(s);
  }
  drag = null;
});
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    view.tx = drag.tx + dx; view.ty = drag.ty + dy; draw(); return;
  }
  const s = pick(mx, my);
  if (s !== hover) { hover = s; draw(); }
  const tip = $('#tl-tip');
  if (!s) { tip.hidden = true; canvas.style.cursor = 'grab'; return; }
  canvas.style.cursor = 'pointer';
  const est = sefariaText(sefariaFor(s));
  tip.innerHTML = `<b>${esc(s.l)}</b> <span class="s">${esc(s.en || '')}</span><br>`
    + `${TYPE_HE[s.at] || s.at}${s.ag ? ` · דור ${esc(s.ag)}` : ' · אין דור'}${s.genKind && KIND_HE[s.genKind] ? ` (${KIND_HE[s.genKind]})` : ''}`
    + (s.g ? `<br><span class="s">${esc(s.g)}</span>` : '')
    + (est && opts.years ? `<br><span class="s">שיעור לפי ספריא: ${esc(est)}</span>` : '');
  tip.hidden = false;
  const tw = tip.offsetWidth;
  tip.style.left = Math.min(cw - tw - 8, mx + 14) + 'px'; tip.style.top = (my + 14) + 'px';
});
canvas.addEventListener('mouseleave', () => { hover = null; $('#tl-tip').hidden = true; draw(); });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  const f = Math.exp(-e.deltaY * 0.0015), k = Math.max(0.2, Math.min(12, view.k * f));
  view.tx = mx - (mx - view.tx) * (k / view.k); view.ty = my - (my - view.ty) * (k / view.k); view.k = k;
  draw();
}, { passive: false });

function focusOn(s) {
  const n = s._n, k = Math.max(view.k, 2.2);
  view.k = k; view.tx = cw / 2 - n.x * k; view.ty = (HEAD + ch) / 2 - n.y * k;
}
function select(s, { focus = false } = {}) {
  sel = s || null;
  if (sel && focus) focusOn(sel);
  history.replaceState(null, '', sel ? `#id=${sel.id}` : location.pathname);
  draw(); renderSide();
}

$('#tl-search').addEventListener('input', (e) => {
  query = plain(e.target.value);
  matches = query.length < 2 ? null : new Set(SAGES.filter((s) =>
    plain(s.l).includes(query) || (s.en || '').toLowerCase().includes(query) || s.al.some((a) => plain(a).includes(query))).map((s) => s.id));
  draw(); if (!sel) renderSide();
});
$('#tl-search').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !matches?.size) return;
  const best = [...matches].map((id) => BY_ID.get(id)).sort((a, b) => (b.d || 0) - (a.d || 0))[0];
  select(best, { focus: true });
});
$('#tl-color').addEventListener('change', (e) => { opts.color = e.target.value; draw(); if (!sel) renderSide(); });
$('#tl-size').addEventListener('change', (e) => { opts.size = e.target.value; layout(); draw(); });
$('#tl-years').addEventListener('change', (e) => { opts.years = e.target.checked; draw(); renderSide(); });
$('#tl-links').addEventListener('change', (e) => { opts.links = e.target.checked; draw(); });
$('#tl-reset').addEventListener('click', () => { fit(); draw(); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.activeElement?.id !== 'tl-search') select(null); });

// ---- side panel ----
const sageLink = (id, label) => {
  const s = BY_ID.get(id);
  return s ? `<a href="#id=${esc(id)}" data-id="${esc(id)}">${esc(s.l)}</a>` : esc(label || id);
};
$('#tl-side').addEventListener('click', (e) => {
  const a = e.target.closest('a[data-id]');
  if (!a) return;
  e.preventDefault();
  select(BY_ID.get(a.dataset.id), { focus: true });
});

function legendHtml() {
  return `<ul class="lg">${LEGEND[opts.color].map(([k, t]) => {
    const n = SAGES.filter((s) => colorKey(s, opts.color) === k).length;
    return `<li><span class="sw" style="background:${COLORS[opts.color][k]}"></span>${t} <span class="s">${n}</span></li>`;
  }).join('')}<li><span class="sw hollow"></span>דור כתוב כטווח או כספק, מוצב בין הדורות <span class="s">${SAGES.filter((s) => s.genKind === 'range' || s.genKind === 'either').length}</span></li></ul>`;
}

function datedList() {
  const rows = [];
  for (const s of SAGES) for (const ev of datedOf(s)) rows.push({ s, ev });
  rows.sort((a, b) => (a.ev.yearNumeric ?? 0) - (b.ev.yearNumeric ?? 0));
  const cert = (c) => c === 'reported' ? 'מדווח' : c === 'inferred' ? 'מוסק' : c;
  return `<ul class="ev">${rows.map(({ s, ev }) => {
    const meta = [ev.yearLabelHebrew && `${ev.yearLabelHebrew} לשטרות`, ev.eventKind, cert(ev.certainty), ev.source].filter(Boolean).map(esc).join(' · ');
    return `<li>${sageLink(s.id)}${ev.ceDisplay ? ` · <bdi>${esc(ev.ceDisplay)}</bdi>` : ''}<br><span class="s">${meta}</span></li>`;
  }).join('')}</ul>`;
}

function renderHome() {
  const c = data.counts, noGen = SAGES.filter((s) => slotOf(s) === NOGEN).length;
  const decs = (decisions?.decisions || []).filter((d) => ['D18', 'D19', 'D20'].includes(d.id));
  $('#tl-side').innerHTML = `
    <h1>ציר הזמן של החכמים</h1>
    <p>כל ${c.sages.toLocaleString()} הדמויות שבגרף החכמים של ווקסמן, מסודרות לפי הדור שהוא נותן להן ולא לפי מסכת או דף. מימין התנאים הקדומים, משמאל האמוראים האחרונים, ובקצה עמודה של ${noGen} דמויות שאין להן דור בנתונים שלו. אף דמות לא הושמטה.</p>
    <p>לחיצה על כדור פותחת את כל מה שיש עליו: הדור כפי שנכתב, ההערה של ווקסמן, השיעור של ספריא, תאריכים מתועדים, מקומות, הקשרים בגרף, והביוגרפיה מתוך היימן עם המקורות. גלגלת מקרבת, גרירה מזיזה.</p>
    <h2>רבדים ומקורות</h2>
    <p class="layer"><b>דור, תנא/אמורא, כינויים, הערה</b> · ווקסמן, kg/explorerGraph.json. המקור הקובע.</p>
    <p class="layer"><b>קשרים</b> (${c.edges.toLocaleString()} בין חכמים, ${c.edgesOther.toLocaleString()} למקומות, משרות ודמויות לא מזוהות) · הגרף של ווקסמן.</p>
    <p class="layer"><b>ביוגרפיה, מקומות, תאריכים</b> · היימן, תולדות תנאים ואמוראים, כפי שווקסמן חילץ (bio/, hyman/).</p>
    <p class="layer"><b>סדר הדורות</b> · יש אצל ווקסמן 3,601 ערכים, אבל בנתונים שפרסם הם לא מקושרים למזהי החכמים, ולכן לא חוברו כאן. לא נעשתה התאמה שמית משלנו.</p>
    <p class="layer"><b>שנים משוערות לכל דור</b> · ספריא. שיעור בלבד, שכבה נפרדת שאפשר לכבות ולהחליף (data/people/sefaria-periods.json). לאמוראים דור 8 אין תקופה בספריא, ולכן אין שם שנים.</p>
    <h2>מקרא</h2>${legendHtml()}
    <p class="s">${matches ? `${matches.size} תוצאות לחיפוש. Enter פותח את הבולטת שבהן.` : ''}</p>
    <h2>אירועים מתוארכים אצל היימן (${SAGES.reduce((n, s) => n + datedOf(s).length, 0)})</h2>
    <p class="s">התאריכים היחידים בנתונים שאינם שיעור: שנה במניין שטרות, עם המקור ומידת הוודאות שהוא מציין.</p>
    ${datedList()}
    <h2>החלטות שלנו בדף הזה</h2>
    ${decs.map((d) => `<div class="finding"><b>${d.id}</b> ${esc(d.what)}<span class="src">${esc(d.keeps || '')}</span></div>`).join('')}
    <p class="s">Girsology, פרופ' יהושע ווקסמן, שימוש אקדמי. נתונים שנגזרו מעותק מקומי, נוצר ${esc(data.generated)}.</p>`;
}

const PLACE_HE = { cameFrom: 'בא מ', residedIn: 'ישב ב', activeIn: 'פעל ב', bornInPlace: 'נולד ב', diedInPlace: 'נפטר ב', burialPlace: 'נקבר ב' };

function relationsHtml(s) {
  const short = esc(s.l.replace(/[\u0591-\u05C7]/g, ''));
  const group = (list, keyIdx, otherIdx) => {
    const g = new Map();
    for (const e of list) (g.get(e[2]) || g.set(e[2], []).get(e[2])).push(e);
    return [...g].sort((a, b) => b[1].length - a[1].length);
  };
  const out = group(OUT.get(s.id) || []), inn = group(IN.get(s.id) || []);
  const oth = OTHER.get(s.id) || [];
  if (!out.length && !inn.length && !oth.length) return '<p class="s">אין קשרים לדמות הזאת בגרף של ווקסמן.</p>';
  const sw = (p) => `<span class="sw" style="background:${FAMILY_COLOR[FAMILY_OF(p)]}"></span>`;
  let h = '<ul class="rel">';
  const kin = (p) => /^has/.test(p);
  const outLab = (p) => kin(p) ? `${PRED_HE[p]} של ${short}` : `${short} ${PRED_HE[p] || p}`;
  const inLab = (p) => kin(p) ? `${short} ${PRED_HE[p]} של` : `${PRED_HE[p] || p} ${short}`;
  for (const [p, es] of out) h += `<li>${sw(p)}<b>${outLab(p)}:</b> ${es.map((e) => `<span title="ערך רביעי בקשת אצל ווקסמן: ${e[3]}">${sageLink(e[1])}</span>`).join(', ')}</li>`;
  for (const [p, es] of inn) h += `<li>${sw(p)}<b>${inLab(p)}:</b> ${es.map((e) => `<span title="ערך רביעי בקשת אצל ווקסמן: ${e[3]}">${sageLink(e[0])}</span>`).join(', ')}</li>`;
  const og = new Map();
  for (const e of oth) { const k = `${e[1]}|${e[2]}`; (og.get(k) || og.set(k, []).get(k)).push(e); }
  for (const [k, es] of og) {
    const [dir, p] = k.split('|');
    const lab = dir === 'out' ? `${short} ${PRED_HE[p] || p}` : `${PRED_HE[p] || p} ${short}`;
    h += `<li>${sw(p)}<b>${lab}:</b> ${es.map((e) => `<span class="other" title="${esc(e[6] === 'p' ? 'מקום' : e[6] === 'o' ? 'משרה או מוסד' : e[6] === 'a' ? 'ישיבה' : 'דמות בגרף שאינה מזוהה כחכם')} · ${esc(e[4])}">${esc(e[5])}</span>`).join(', ')}</li>`;
  }
  return h + '</ul>';
}

async function renderSage(s) {
  const est = sefariaFor(s), estText = sefariaText(est);
  const evs = datedOf(s), places = s.bio?.places || {};
  const placeRows = Object.entries(places).filter(([, v]) => v?.length);
  const side = $('#tl-side');
  side.innerHTML = `
    <p class="back"><a href="#" id="tl-home">כל החכמים</a></p>
    <h1>${esc(s.l)}</h1>
    <p class="s">${esc(s.en || '')} · מזהה ווקסמן ${esc(s.id)}</p>
    <table class="mx kv">
      <tr><th>סוג</th><td>${TYPE_HE[s.at] || esc(s.at)}</td><td class="src">ווקסמן</td></tr>
      <tr><th>דור</th><td>${s.ag ? esc(s.ag) : 'אין דור בנתונים'}${KIND_HE[s.genKind] ? ` <span class="s">(${KIND_HE[s.genKind]})</span>` : ''}</td><td class="src">ווקסמן</td></tr>
      ${s.g ? `<tr><th>הערה</th><td>${esc(s.g)}</td><td class="src">ווקסמן</td></tr>` : ''}
      <tr><th>שנים</th><td>${estText ? `<span class="est">שיעור: ${esc(estText)}</span>` : '<span class="s">אין שיעור: אין דור לחשב ממנו</span>'}</td><td class="src">ספריא</td></tr>
      ${s.al.length ? `<tr><th>כינויים</th><td>${s.al.map(esc).join(' · ')}</td><td class="src">ווקסמן</td></tr>` : ''}
      ${placeRows.map(([k, v]) => `<tr><th>${PLACE_HE[k] || esc(k)}</th><td>${v.map(esc).join(', ')}</td><td class="src">היימן</td></tr>`).join('')}
    </table>
    ${evs.length ? `<h2>תאריכים מתועדים</h2><ul class="ev">${evs.map((ev) => `<li><b>${esc(ev.ceDisplay || '')}</b> · ${esc(ev.yearLabelHebrew || '')} (${esc(ev.yearNumeric)}) לשטרות · ${esc(ev.eventKind || '')} · ${ev.certainty === 'reported' ? 'מדווח' : ev.certainty === 'inferred' ? 'מוסק' : esc(ev.certainty || '')}<span class="s"><br>מקור: ${esc(ev.source || '')}${ev.basisText ? `<br>"${esc(ev.basisText)}"` : ''}${ev.note ? `<br>${esc(ev.note)}` : ''}</span></li>`).join('')}</ul>` : ''}
    <p class="dl">${s.bio?.slug ? `<a href="https://www.girsology.com/bio/${encodeURIComponent(s.bio.slug)}" target="_blank" rel="noopener">הדף שלו ב־Girsology</a>` : ''}${s.hyman ? `<a href="https://he.wikisource.org/wiki/${encodeURIComponent('תולדות_תנאים_ואמוראים')}" target="_blank" rel="noopener" title="ערכים: ${esc(s.hyman.map((h) => h.name).join(' · '))}">היימן בוויקיטקסט</a>` : ''}</p>
    ${s.hyman ? `<p class="s">ערכים אצל היימן: ${s.hyman.map((h) => esc(h.name)).join(' · ')}</p>` : ''}
    <h2>קשרים בגרף של ווקסמן</h2>
    ${relationsHtml(s)}
    <div id="tl-bio"><h2>ביוגרפיה (היימן)</h2><p class="s">${s.bio ? 'טוען…' : 'אין כרטיס ביוגרפיה לדמות הזאת בנתונים של ווקסמן.'}</p></div>`;
  side.scrollTop = 0;
  $('#tl-home').addEventListener('click', (e) => { e.preventDefault(); select(null); });
  if (!s.bio) return;
  const entries = await loadBio();
  if (sel !== s) return;
  const b = entries[s.id];
  const box = $('#tl-bio');
  if (!b) { box.innerHTML = '<h2>ביוגרפיה (היימן)</h2><p class="s">אין רשומה מלאה.</p>'; return; }
  const kf = b.knownForDetail?.length ? b.knownForDetail : (b.knownFor || []).map((c) => ({ claim: c }));
  box.innerHTML = `<h2>ביוגרפיה (היימן, כפי שווקסמן חילץ)</h2>
    <p class="s">מצב המקור: ${esc(b.sourceStatus)}${b.extractionConfidence != null ? ` · ודאות החילוץ: ${esc(typeof b.extractionConfidence === 'object' ? JSON.stringify(b.extractionConfidence) : b.extractionConfidence)}` : ''}${b.generation ? ` · דור אצל היימן: ${esc(b.generation)}` : ''}</p>
    ${kf.length ? `<ul class="ev">${kf.map((k) => `<li>${esc(k.claim)}${k.source ? ` <span class="s">(${esc(k.source)})</span>` : ''}</li>`).join('')}</ul>` : ''}
    ${b.offices?.length ? `<p><b>משרות:</b> ${b.offices.map(esc).join(', ')}</p>` : ''}
    ${b.academies && (b.academies.headedAcademy?.length || b.academies.memberOfAcademy?.length) ? `<p><b>ישיבות:</b> ${[...(b.academies.headedAcademy || []).map((a) => `עמד בראש ${esc(a)}`), ...(b.academies.memberOfAcademy || []).map((a) => `חבר ב${esc(a)}`)].join(', ')}</p>` : ''}
    ${b.citations?.length ? `<p><b>מראי מקום (${b.citations.length}):</b> <span class="s">${b.citations.map(esc).join(' · ')}</span></p>` : ''}
    <details><summary>הרשומה המלאה, כפי שהיא</summary><pre>${esc(JSON.stringify(b, null, 1))}</pre></details>`;
}

function renderSide() { sel ? renderSage(sel) : renderHome(); }

// ---- start ----
resize(); layout(); fit();
const m = location.hash.match(/id=([^&]+)/);
if (m && BY_ID.has(decodeURIComponent(m[1]))) select(BY_ID.get(decodeURIComponent(m[1])), { focus: true });
else { draw(); renderSide(); }
window.addEventListener('resize', () => { resize(); fit(); draw(); });
