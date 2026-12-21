// Timeline of the sages: every authority in Waxman's sage graph, placed by the generation he gives
// (D18), with Sefaria's approximate years per generation as a separate layer (D19), region colour
// read only from his own note (D20), his graph's relations drawn for the selected sage, and the
// Hyman-based bio record shown verbatim beside it. Proposed matches to Sefaria and Wikidata (D21)
// add a cross-check and, where a source gives a year, a place on a decade scale inside each
// generation (D22, D23). Nothing is invented: what is missing is shown as missing, and every value
// carries its source and the kind of knowledge it is.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plain = (s) => String(s ?? '').replace(/[\u0591-\u05C7]/g, '').replace(/['"׳״]/g, '').toLowerCase().trim();
const bare = (s) => String(s ?? '').replace(/[\u0591-\u05C7]/g, '');

const [data, xw, sdh] = await Promise.all([
  fetch('data/people/sages.json').then((r) => r.json()),
  fetch('data/people/crosswalk.json').then((r) => r.json()).catch(() => null),
  fetch('data/people/seder-hadorot.json').then((r) => r.json()).catch(() => null),
]);
let decisions = null;
try { decisions = await (await fetch('data/decisions.json')).json(); } catch {}
let bio = null; // loaded on first open
const loadBio = async () => bio ??= (await (await fetch('data/people/bio.json')).json()).entries;

const SAGES = data.sages;
const BY_ID = new Map(SAGES.map((s) => [s.id, s]));
const PERIODS = data.sefariaPeriods;
const XW = xw?.byAuthority || {};
const best = (s, src) => (XW[s.id]?.[src] || []).find((r) => r.best) || null;

// ---- slots (D18) ----
// p = -1: Sefaria's Zugot (years only); 0-5 tannaim 1-6; 6-13 amoraim 1-8; 14 gap; 15 no generation.
const NT = 6, NA = 8, NOGEN = NT + NA + 1, PMIN = -1, PMAX = NOGEN;
const posOfGen = (at, n) => at === 'tanna' ? n - 1 : NT + n - 1;
// Placement is one source's claim, switchable (D26): Waxman is the coding reference (ids, names, the
// key every source is matched on), not the truth about when a sage lived.
const sefGen = (s) => best(s, 'sefaria')?.generation || null;
function pOfCode(code) {
  const ps = code.split('/').map((c) => c[0] === 'Z' ? -1 : c === 'TA' ? 5.5 : c[0] === 'T' ? +c.slice(1) - 1 : c[0] === 'A' ? NT + +c.slice(1) - 1 : null);
  if (ps.some((x) => x == null || Number.isNaN(x))) return NOGEN;
  return (Math.min(...ps) + Math.max(...ps)) / 2;
}
const hollowOf = (s) => opts.place === 'sefaria' ? /\//.test(sefGen(s) || '') : s.genKind === 'range' || s.genKind === 'either';
function slotOf(s) {
  if (opts.place === 'sefaria') { const c = sefGen(s); return c ? pOfCode(c) : NOGEN; }
  if (!s.gens.length || (s.at !== 'tanna' && s.at !== 'amora')) return NOGEN;
  const ps = s.gens.map((n) => posOfGen(s.at, n));
  return (Math.min(...ps) + Math.max(...ps)) / 2;
}
const isHalf = (p) => p % 1 !== 0;
const codeOf = (at, n) => (at === 'tanna' ? 'T' : 'A') + n;

// ---- years inside generations (D23): piecewise scale, each slot calibrated to Sefaria's span ----
const SEG = [];
{
  const Z = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'].map((c) => PERIODS[c]?.years).filter(Boolean);
  // p ranges follow the blocks (see layout): a generation's years run across its own block and half of
  // the in-between block on each side, where the sages written as a range sit.
  if (Z.length) SEG.push({ y0: Math.min(...Z.map((y) => y[0])), y1: Math.max(...Z.map((y) => y[1])), p0: -1.4, p1: -0.6, code: 'Z' });
  for (let n = 1; n <= 6; n++) {
    const y = PERIODS['T' + n]?.years; if (!y) continue;
    SEG.push({ y0: y[0], y1: y[1], p0: n === 1 ? -0.4 : n - 1.5, p1: n === 6 ? 5.4 : n - 0.5, code: 'T' + n });
  }
  if (PERIODS.TA?.years) SEG.push({ y0: PERIODS.TA.years[0], y1: PERIODS.TA.years[1], p0: 5.4, p1: 5.6, code: 'TA' });
  for (let n = 1; n <= 8; n++) {
    const y = PERIODS['A' + n]?.years; if (!y) continue;
    SEG.push({ y0: y[0], y1: y[1], p0: n === 1 ? 5.6 : NT + n - 1.5, p1: NT + n - 0.5, code: 'A' + n });
  }
}
const Y_MIN = SEG[0]?.y0 ?? 0, Y_MAX = SEG[SEG.length - 1]?.y1 ?? 500;
function yearP(y) {
  if (y < Y_MIN) return { p: SEG[0].p0, out: 'before' };
  if (y > Y_MAX) return { p: SEG[SEG.length - 1].p1, out: 'after' };
  const s = SEG.find((g) => y >= g.y0 && y <= g.y1) || SEG[SEG.length - 1];
  return { p: s.p0 + (y - s.y0) / (s.y1 - s.y0) * (s.p1 - s.p0), seg: s.code };
}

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
function genSpan(s) {
  const e = sefariaFor(s); if (!e?.p?.length) return null;
  const ys = e.p.map((p) => p.years).filter(Boolean); if (!ys.length) return null;
  return [Math.min(...ys.map((y) => y[0])), Math.max(...ys.map((y) => y[1]))];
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
// Hebrew year (anno mundi = CE + 3760; no year 0) in letters, e.g. 240 -> ד'תתקא
function heYear(ce) {
  const am = ce + 3760 + (ce < 0 ? 1 : 0);
  const th = Math.floor(am / 1000); let r = am % 1000, s = '';
  for (const [v, l] of [[400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק']]) while (r >= v) { s += l; r -= v; }
  if (r === 15) s += 'טו'; else if (r === 16) s += 'טז';
  else {
    const T = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'], U = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
    s += T[Math.floor(r / 10)] + U[r % 10];
  }
  return `${'אבגדהוזחט'[th - 1] || ''}'${s}`;
}

// ---- documented and proposed years per sage (D22) ----
const PREC_HE = { 6: 'אלף', 7: 'מאה', 8: 'עשור', 9: 'שנה', 10: 'חודש', 11: 'יום' };
function wdYears(r, key) {
  return (r?.[key] || []).map((v) => {
    const [t, p] = v.split('|');
    const m = t.match(/^(-?)0*(\d+)-/);
    const y = m ? (m[1] ? -1 : 1) * parseInt(m[2], 10) : null;
    return { y, prec: +p, raw: v };
  }).filter((x) => x.y != null);
}
function hymanYear(ev) {
  const m = String(ev.ceDisplay || '').match(/(\d+)/);
  if (!m) return null;
  return /BCE/.test(ev.ceDisplay) ? -parseInt(m[1], 10) : parseInt(m[1], 10);
}
const datedOf = (s) => s.bio?.chronology?.datedEvents || [];

// Seder HaDorot (Heilprin), Almanac: the year is Heilprin's, the sage is a proposal (D25)
const SDH_BY = new Map();
for (const e of sdh?.entries || []) for (const id of e.proposal?.ids || []) {
  if (!SDH_BY.has(id)) SDH_BY.set(id, []);
  SDH_BY.get(id).push(e);
}
const sdhSure = (e) => e.proposal && !e.proposal.ambiguous && !e.proposal.partial;
const SDH_EV_HE = { death: 'פטירה', birth: 'לידה', reign: 'ראשות / מלכות', appointment: 'מינוי', received: 'קבלה', moved: 'מעבר', mentioned: 'נזכר בשנה זו' };

// Items for the year lane: Hyman's dated events (documented, via Waxman) and Wikidata lives (proposed match)
const LANE = [];
for (const s of SAGES) {
  for (const ev of datedOf(s)) {
    const y = hymanYear(ev); if (y == null) continue;
    LANE.push({ s, kind: 'hyman', y0: y, y1: y, lo: y, hi: y, ev });
  }
  for (const e of SDH_BY.get(s.id) || []) if (sdhSure(e)) LANE.push({ s, kind: 'sdh', y0: e.ce, y1: e.ce, lo: e.ce, hi: e.ce, e });
  const w = best(s, 'wikidata');
  if (w) {
    const b = wdYears(w, 'birth').filter((x) => x.prec >= 8), d = wdYears(w, 'death').filter((x) => x.prec >= 8);
    if (b.length || d.length) {
      const all = [...b, ...d].map((x) => x.y);
      LANE.push({ s, kind: 'wikidata', y0: b.length ? Math.min(...b.map((x) => x.y)) : null, y1: d.length ? Math.max(...d.map((x) => x.y)) : null, lo: Math.min(...all), hi: Math.max(...all), w });
    }
  }
}
for (const it of LANE) {
  const g = genSpan(it.s);
  it.mismatch = g ? (it.hi < g[0] - 10 || it.lo > g[1] + 10) : false; // a decade of slack
}

// ---- appearance ----
const COLORS = {
  region: { bavel: '#7fb0e0', ey: '#e0b36a', both: '#b49ce0', none: '#5f5c55' },
  type: { tanna: '#4fbf8a', amora: '#e9894a', unknown: '#5f5c55' },
  bio: { full: '#e9e5dc', hyman: '#9c978b', none: '#4a4842' },
  dated: { yes: '#ff8a6a', wd: '#7fc6e0', no: '#4a4842' },
  check: { same: '#5fc48a', overlap: '#e0b36a', different: '#e0605a', nomatch: '#4a4842', nogen: '#8d887d' },
};
const LEGEND = {
  region: [['bavel', 'בבל'], ['ey', 'ארץ ישראל'], ['both', 'בבל וארץ ישראל'], ['none', 'לא צוין בהערה שלו']],
  type: [['tanna', 'תנא'], ['amora', 'אמורא'], ['unknown', 'לא ידוע']],
  bio: [['full', 'כרטיס ביוגרפיה (היימן, אצל ווקסמן)'], ['hyman', 'ערך אצל היימן בלי כרטיס'], ['none', 'אין']],
  dated: [['yes', 'אירוע מתוארך אצל היימן'], ['wd', 'שנים בוויקידאטה (התאמה מוצעת)'], ['no', 'אין שנה']],
  check: [['same', 'הדור זהה לספריא'], ['overlap', 'חפיפה חלקית'], ['different', 'דור אחר בספריא'], ['nogen', 'הותאם, בלי בדיקת דור'], ['nomatch', 'אין התאמה לספריא']],
};
function colorKey(s, by) {
  if (by === 'region') return s.region || 'none';
  if (by === 'type') return s.at === 'tanna' || s.at === 'amora' ? s.at : 'unknown';
  if (by === 'bio') return s.bio ? 'full' : s.hyman ? 'hyman' : 'none';
  if (by === 'dated') return datedOf(s).length ? 'yes' : LANE.some((i) => i.s === s && i.kind === 'wikidata') ? 'wd' : 'no';
  const r = best(s, 'sefaria');
  if (!r) return 'nomatch';
  return ['same', 'overlap', 'different'].includes(r.generationCheck) ? r.generationCheck : 'nogen';
}
const ERA = [
  { p0: -1.4, p1: -0.6, he: 'זוגות (ספריא)', c: '#3d7fa6' },
  { p0: -0.4, p1: 5.4, he: 'תנאים', c: '#2f8f62' },
  { p0: 5.6, p1: 13.4, he: 'אמוראים', c: '#c8692e' },
];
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
const TYPE_HE = { tanna: 'תנא', amora: 'אמורא', unknown: 'לא ידוע' };
const KIND_HE = { single: '', sub: 'תת־דור', range: 'טווח דורות', either: 'ספק בין שני דורות', none: 'אין דור', unparsed: 'לא פוענח' };
const CHECK_HE = { same: 'זהה', overlap: 'חפיפה חלקית', different: 'שונה', waxman_no_generation: 'לווקסמן אין דור' };

// ---- adjacency from Waxman's graph ----
const OUT = new Map(), IN = new Map(), OTHER = new Map();
const push = (m, k, v) => (m.get(k) || m.set(k, []).get(k)).push(v);
for (const e of data.edges) { push(OUT, e[0], e); push(IN, e[1], e); }
for (const e of data.edgesOther) push(OTHER, e[0], e);

// ---- state ----
const opts = { place: 'waxman', color: 'region', size: 'degree', years: true, links: true, lane: true, wd: true, sdh: true };
let sel = null, hover = null, hoverItem = null, query = '', matches = null;
const canvas = $('#tl-board'), ctx = canvas.getContext('2d');
let dpr = 1, cw = 0, ch = 0;
const view = { k: 1, tx: 0, ty: 0 };
const HEAD = 92;        // screen px reserved for the axis at the top
const RULER = 48;       // ruler at the bottom
let FOOT = 58;          // controls bar (measured)
const radius = (s) => opts.size === 'uniform' ? 3.4 : Math.min(7, 2.4 + Math.sqrt(s.d || 0) * 0.32);

// ---- layout (D24): one readable name per cell. A generation's width follows how many sages it holds,
// not its length in years; inside it, sages fill rows from the right, the most connected first. ----
const ROWS = 26, CW = 126, CH = 21, PAD = 16;
let BLOCKS = [], WORLD_W = 0, TOP_D = 0;
function blockRange(p) {
  if (p === NT + NA) return [13.6, 14.4];
  return isHalf(p) ? [p - 0.1, p + 0.1] : [p - 0.4, p + 0.4];
}
function buildBlocks() {
  const groups = new Map();
  for (const s of SAGES) push(groups, slotOf(s), s);
  const ps = [];
  for (let p = PMIN; p <= NT + NA - 0.5; p += 0.5) ps.push(p);
  ps.push(NT + NA, NOGEN);
  BLOCKS = ps.map((p) => {
    const list = (groups.get(p) || []).slice().sort((a, b) => (b.d || 0) - (a.d || 0));
    const cols = Math.ceil(list.length / ROWS);
    let w;
    const hidden = p === NOGEN && opts.place !== 'waxman'; // sages with no claim from this source: a count, not dots
    if (hidden) w = 260;
    else if (p === -1) w = Math.max(3, cols) * CW;    // Sefaria's Zugot
    else if (p === NT + NA) w = 70;                   // gap before 'no generation'
    else if (p === 5.5) w = Math.max(90, cols * CW + PAD); // also holds Sefaria's transition period TA
    else if (isHalf(p)) w = list.length ? cols * CW + PAD : 22;
    else w = Math.max(cols, 1) * CW + 2 * PAD;
    const [pr0, pr1] = blockRange(p);
    return { p, list, cols, w, pr0, pr1, hidden };
  });
  WORLD_W = BLOCKS.reduce((a, b) => a + b.w, 0);
  let right = WORLD_W;                               // RTL: earliest on the right
  for (const b of BLOCKS) { b.x1 = right; b.x0 = right - b.w; right = b.x0; }
  const ds = SAGES.map((x) => x.d || 0).sort((a, b) => b - a);
  TOP_D = ds[Math.floor(ds.length * 0.04)] || 1;
}
const blockOf = (p) => BLOCKS.find((b) => b.p === p);
function pToX(p) {
  let b = BLOCKS.find((g) => p >= g.pr0 && p <= g.pr1);
  if (!b) { // in a hole between ranges: snap to the nearer edge
    let bd = Infinity;
    for (const g of BLOCKS) for (const e of [g.pr0, g.pr1]) if (Math.abs(e - p) < bd) { bd = Math.abs(e - p); b = g; p = e; }
  }
  return b.x1 - (p - b.pr0) / (b.pr1 - b.pr0) * b.w;
}
const xOf = pToX;

let nodes = [], laneTop = 0, cloudTop = 0, cloudBottom = 0, laneItems = [];
function layout() {
  buildBlocks();
  nodes = [];
  for (const s of SAGES) s._n = null;
  for (const b of BLOCKS) {
    if (b.hidden) continue;
    const pad = isHalf(b.p) ? PAD / 2 : PAD;
    b.list.forEach((s, i) => {
      const row = Math.floor(i / b.cols), col = i % b.cols;
      const right = b.x1 - pad - col * CW;
      nodes.push({ s, p: b.p, r: radius(s), x: right - 9, y: row * CH + CH / 2, right, hollow: hollowOf(s) });
    });
  }
  for (const n of nodes) n.s._n = n;
  cloudTop = 0; cloudBottom = ROWS * CH;
  layoutLane();
}
// year lane rows above the clouds: greedy rows by x extent, leaving room for the name on the left
function layoutLane() {
  const items = LANE.filter((i) => (opts.wd || i.kind !== 'wikidata') && (opts.sdh || i.kind !== 'sdh'));
  for (const it of items) {
    const a = yearP(it.lo), b = yearP(it.hi);
    it.xa = xOf(a.p); it.xb = xOf(b.p); it.out = a.out || b.out;
  }
  items.sort((u, v) => Math.max(v.xa, v.xb) - Math.max(u.xa, u.xb)); // from the right (earliest)
  const rows = [];
  for (const it of items) {
    const right = Math.max(it.xa, it.xb) + 6, left = Math.min(it.xa, it.xb) - (it.kind === 'wikidata' ? 190 : 90);
    let r = rows.findIndex((end) => end > right);
    if (r < 0) { rows.push(left); r = rows.length - 1; } else rows[r] = left;
    it.row = r;
  }
  const ROW = 14;
  laneTop = cloudTop - 34 - rows.length * ROW;
  for (const it of items) it.wy = cloudTop - 34 - it.row * ROW;
  laneItems = items;
}

function fit(all = true) {
  const top = opts.lane ? laneTop - 24 : cloudTop - 10, bottom = cloudBottom + 10;
  const availH = ch - HEAD - RULER - FOOT, wh = bottom - top;
  const kH = availH / wh, kW = (cw - 20) / WORLD_W;
  view.k = all ? Math.min(kH, kW) : Math.min(1.05, kH); // reading view: names at full size, start at the earliest
  view.ty = HEAD + (availH - wh * view.k) / 2 - top * view.k;
  view.tx = all ? (cw - WORLD_W * view.k) / 2 : cw - WORLD_W * view.k - 10;
}
const sx = (x) => x * view.k + view.tx, sy = (y) => y * view.k + view.ty;

function resize() {
  dpr = window.devicePixelRatio || 1;
  FOOT = ($('#tl-ctl')?.offsetHeight || 40) + 18;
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
const FONT = (px, w = 400) => `${w} ${px}px system-ui, Segoe UI, Arial`;

function drawAxis() {
  // era ribbons
  for (const e of ERA) {
    const xa = sx(xOf(e.p0)), xb = sx(xOf(e.p1));
    if (xa < 0 || xb > cw) { if (xa < 0 && xb < 0) continue; if (xa > cw && xb > cw) continue; }
    ctx.fillStyle = e.c; ctx.globalAlpha = 0.9;
    ctx.fillRect(xb + 2, HEAD - 80, xa - xb - 4, 17);
    ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.font = FONT(12, 600); ctx.textAlign = 'center';
    const lo = Math.max(xb + 50, 50), hi = Math.min(xa - 50, cw - 50);
    if (hi >= lo) ctx.fillText(e.he, (lo + hi) / 2, HEAD - 67);
  }
  // generation labels and block separators
  ctx.font = FONT(12); ctx.textAlign = 'center';
  for (const b of BLOCKS) {
    const x0 = sx(b.x1), x1 = sx(b.x0), xm = (x0 + x1) / 2;
    if (!isHalf(b.p)) {
      ctx.strokeStyle = '#26241f'; ctx.lineWidth = 1;
      for (const x of [x0, x1]) { ctx.beginPath(); ctx.moveTo(x, HEAD - 58); ctx.lineTo(x, ch - FOOT - RULER); ctx.stroke(); }
    }
    if (x0 < -40 || x1 > cw + 40 || b.p === NT + NA) continue;
    const room = x0 - x1 - 8; // labels only where the block is wide enough on screen (D24)
    const lab = (t, y, c, f, short) => {
      ctx.fillStyle = c; ctx.font = f;
      let w = ctx.measureText(t).width;
      if (w > room && short) { t = short; w = ctx.measureText(t).width; }
      if (w > room) return;
      const half = w / 2 + 6;
      ctx.fillText(t, Math.min(Math.max(xm, Math.max(x1, 0) + half), Math.min(x0, cw) - half), y);
    };
    if (isHalf(b.p)) {
      if (b.list.length && x0 - x1 > 30) lab('בין הדורות', HEAD - 44, '#6d6a63', FONT(10));
      if (b.p === 5.5 && opts.years && PERIODS.TA?.years) { ctx.direction = 'ltr'; lab(`${PERIODS.TA.years[0]}–${PERIODS.TA.years[1]}`, HEAD - 29, '#8a7444', FONT(10.5)); ctx.direction = 'rtl'; lab('מעבר', HEAD - 44, '#8a7444', FONT(10.5)); }
      continue;
    }
    if (b.p === NOGEN) { lab(opts.place === 'waxman' ? `ללא דור אצל ווקסמן · ${b.list.length}` : `אין דור בספריא · ${b.list.length}`, HEAD - 44, '#e9e5dc', FONT(12.5, 600), 'ללא דור'); if (b.hidden) lab('לא מוצגים: למקור הזה אין טענה עליהם', HEAD - 29, '#8d887d', FONT(11)); continue; }
    if (b.p === -1) { lab('לפני תנאים 1', HEAD - 44, '#8d887d', FONT(12), 'זוגות'); lab('לנתיב השנים בלבד', HEAD - 29, '#6d6a63', FONT(11)); continue; }
    const at = b.p < NT ? 'tanna' : 'amora', n = b.p < NT ? b.p + 1 : b.p - NT + 1;
    lab(`דור ${n} · ${b.list.length}`, HEAD - 44, '#e9e5dc', FONT(12.5, 600), String(n));
    if (opts.years) {
      const per = PERIODS[codeOf(at, n)];
      ctx.direction = per?.years ? 'ltr' : 'rtl';
      lab(per?.years ? `${yr(per.years[0])}–${yr(per.years[1])}` : 'אין שנים בספריא', HEAD - 29, per ? '#c9a75a' : '#5f5c55', FONT(11.5), per?.years ? '' : null);
      ctx.direction = 'rtl';
    }
  }
  if (opts.years) {
    ctx.fillStyle = '#6d6a63'; ctx.textAlign = 'right'; ctx.font = FONT(11);
    ctx.fillText('שנים: שיעור לפי ספריא · קנה המידה משתנה מדור לדור', cw - 14, HEAD - 11); ctx.textAlign = 'center';
  }
}

function drawRuler() {
  if (!opts.years) return;
  const y0 = ch - FOOT - RULER;
  ctx.fillStyle = '#0e0e0d'; ctx.fillRect(0, y0, cw, RULER);
  SEG.forEach((g, i) => {
    const xa = sx(xOf(g.p0)), xb = sx(xOf(g.p1));
    ctx.fillStyle = g.code === 'Z' ? '#3d7fa6' : g.code === 'TA' ? '#7a8a50' : g.code[0] === 'T' ? '#2f8f62' : '#c8692e';
    ctx.globalAlpha = i % 2 ? 0.5 : 0.8;
    ctx.fillRect(xb, y0, xa - xb, 14);
    ctx.globalAlpha = 1;
  });
  // decade ticks; centuries and period edges stronger; labels where there is room (CE + Hebrew year)
  ctx.textAlign = 'center';
  const ticks = [];
  for (const g of SEG) for (let d = Math.ceil(g.y0 / 10) * 10; d <= g.y1; d += 10) ticks.push({ d, x: sx(xOf(yearP(d).p)), edge: d === g.y0 || d === g.y1 });
  ticks.sort((a, b) => b.x - a.x);
  let lastX = Infinity;
  for (const t of ticks) {
    if (t.x < -20 || t.x > cw + 20) continue;
    const century = t.d % 100 === 0;
    ctx.strokeStyle = century || t.edge ? '#cfc9bd' : '#6d6a63'; ctx.lineWidth = century ? 1.4 : 1;
    ctx.beginPath(); ctx.moveTo(t.x, y0 + 14); ctx.lineTo(t.x, y0 + (century || t.edge ? 22 : 18)); ctx.stroke();
    ctx.font = FONT(10.5, century ? 600 : 400);
    const w = Math.max(ctx.measureText(yr(t.d)).width, 34);
    if (t.x + w / 2 + 8 < lastX) {
      ctx.fillStyle = century ? '#e9e5dc' : '#a9a397';
      ctx.direction = 'ltr'; ctx.fillText(yr(t.d), t.x, y0 + 33); ctx.direction = 'rtl';
      ctx.fillStyle = '#7d796f'; ctx.font = FONT(9.5); ctx.fillText(heYear(t.d), t.x, y0 + 45);
      lastX = t.x - w / 2;
    }
  }
}

function drawLane(dim) {
  if (!opts.lane) return;
  ctx.font = FONT(10.5);
  const yl = sy(laneTop) - 8;
  if (yl > HEAD + 4) { ctx.fillStyle = '#6d6a63'; ctx.textAlign = 'right'; ctx.fillText('נתיב השנים: אירועים מתוארכים (היימן) ושנות חיים (ויקידאטה, התאמה מוצעת)', cw - 14, yl); }
  for (const it of laneItems) {
    const y = sy(it.wy), xa = sx(it.xa), xb = sx(it.xb);
    if (Math.max(xa, xb) < -100 || Math.min(xa, xb) > cw + 100 || y < HEAD) continue;
    const faded = dim(it.s) && it !== hoverItem;
    ctx.globalAlpha = faded ? 0.18 : 1;
    const c = it.kind === 'hyman' ? '#ff8a6a' : it.kind === 'sdh' ? '#d9b85c' : '#7fc6e0';
    if (it.kind === 'sdh') {
      ctx.fillStyle = c; ctx.fillRect(xa - 3.5, y - 3.5, 7, 7);
    } else if (it.kind === 'hyman') {
      ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(xa, y - 4.5); ctx.lineTo(xa + 4.5, y); ctx.lineTo(xa, y + 4.5); ctx.lineTo(xa - 4.5, y); ctx.fill();
    } else {
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.setLineDash(it.y0 != null && it.y1 != null ? [] : [3, 3]);
      ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(Math.abs(xa - xb) < 2 ? xa - 2 : xb, y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = c;
      if (it.y0 != null) { ctx.beginPath(); ctx.arc(sx(xOf(yearP(it.y0).p)), y, 2.6, 0, 7); ctx.fill(); }
      if (it.y1 != null) { ctx.beginPath(); ctx.arc(sx(xOf(yearP(it.y1).p)), y, 2.6, 0, 7); ctx.fill(); }
    }
    if (it.mismatch) { ctx.strokeStyle = '#e0605a'; ctx.lineWidth = 1.2; ctx.strokeRect(Math.min(xa, xb) - 6, y - 6.5, Math.abs(xa - xb) + 12, 13); }
    if (view.k > 0.85 || it === hoverItem || it.s === sel) {
      // name + the years the line stands for; if the line's end is off screen, the label rides on the
      // visible part of the line so every line on screen says whose it is
      const yrs = it.kind === 'sdh' ? ` · ${heYear(it.e.ce)} (סדר הדורות)` : it.kind === 'wikidata' ? ` · \u2066${it.y0 != null ? yr(it.y0) : '?'}–${it.y1 != null ? yr(it.y1) : '?'}\u2069 (ויקידאטה)` : '';
      const label = bare(it.s.l) + yrs, w = ctx.measureText(label).width;
      let lx = Math.min(xa, xb) - 8;
      if (lx - w < 0) {
        const segR = Math.min(Math.max(xa, xb), cw - 6);
        lx = Math.min(segR, Math.max(w + 6, Math.min(xa, xb) - 8));
        if (lx - w > Math.min(xa, xb) - 8 || it.kind !== 'hyman') { ctx.fillStyle = '#0b0b0a'; ctx.fillRect(lx - w - 4, y - 7, w + 8, 14); }
      }
      ctx.fillStyle = faded ? '#8d887d' : '#d8d3c8'; ctx.textAlign = 'right'; ctx.direction = 'rtl';
      ctx.fillText(label, lx, y + 3.5);
    }
    if (it === hoverItem || it.s === sel || it.s === hover) {
      const n = it.s._n; if (!n) continue;
      ctx.strokeStyle = c; ctx.globalAlpha = 0.7; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo((xa + xb) / 2, y + 5); ctx.lineTo(sx(n.x), sy(n.y)); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  ctx.globalAlpha = 1;
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = '#0b0b0a'; ctx.fillRect(0, 0, cw, ch);
  drawAxis();

  ctx.save();
  ctx.beginPath(); ctx.rect(0, HEAD, cw, ch - HEAD - FOOT - RULER); ctx.clip();
  if (opts.years) { // faint decade lines through the field
    ctx.strokeStyle = '#141413'; ctx.lineWidth = 1;
    for (const g of SEG) for (let d = Math.ceil(g.y0 / 10) * 10; d <= g.y1; d += 10) {
      const x = sx(xOf(yearP(d).p)); if (x < 0 || x > cw) continue;
      ctx.strokeStyle = d % 100 === 0 ? '#1d1c1a' : '#141413';
      ctx.beginPath(); ctx.moveTo(x, HEAD); ctx.lineTo(x, ch - FOOT - RULER); ctx.stroke();
    }
  }
  const rel = sel ? related(sel.id) : null;
  const dim = (s) => (matches && !matches.has(s.id)) || (sel && s !== sel && !rel.has(s.id));
  drawLane(dim);
  if (sel && sel._n && opts.links) {
    const a = sel._n;
    for (const [id, fam] of rel) {
      const b = BY_ID.get(id)?._n; if (!b) continue;
      const x0 = sx(a.x), y0 = sy(a.y), x1 = sx(b.x), y1 = sy(b.y);
      const mx = (x0 + x1) / 2, my = Math.min(y0, y1) - Math.min(70, Math.abs(x1 - x0) * 0.12) - 8;
      ctx.strokeStyle = FAMILY_COLOR[fam]; ctx.globalAlpha = 0.4; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // D24: one sage = one cell (dot + name). Names appear once the cell is wide enough to read.
  const k = view.k, cellW = (CW - 24) * k, fs = Math.min(13, 11.5 * Math.min(k, 1.15));
  const showAll = cellW >= 60;
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl';
  for (const n of nodes) {
    const s = n.s, x = sx(n.x), y = sy(n.y), r = Math.max(1.2, n.r * Math.min(k, 1.3));
    if (x < -CW * k || x > cw + 20 || y < HEAD - 20 || y > ch + 20) continue;
    const c = COLORS[opts.color][colorKey(s, opts.color)];
    const dm = dim(s);
    ctx.globalAlpha = dm ? 0.14 : 1;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (n.hollow) { ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, r * 0.35); ctx.stroke(); }
    else { ctx.fillStyle = c; ctx.fill(); }
    if (s === sel || s === hover) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.stroke(); }
    const forced = s === sel || s === hover || (rel && rel.has(s.id)) || (matches && matches.has(s.id) && matches.size < 60);
    if (!(showAll || forced)) continue;
    const top = s.d >= TOP_D;
    ctx.font = FONT(forced && !showAll ? 11.5 : fs, top ? 700 : 400);
    let t = bare(s.l) || s.en || '';
    if (showAll && !(s === sel || s === hover)) {
      if (ctx.measureText(t).width > cellW) { while (t.length > 1 && ctx.measureText(t + '…').width > cellW) t = t.slice(0, -1); t += '…'; }
    }
    const tx = x - r - 5;
    if (!showAll || s === sel || s === hover) { ctx.lineWidth = 3; ctx.strokeStyle = '#0b0b0a'; ctx.strokeText(t, tx, y); }
    ctx.fillStyle = s === sel ? '#fff' : dm ? '#6d6a64' : top ? '#f1ece2' : '#c9c3b8';
    ctx.fillText(t, tx, y);
  }
  ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic'; ctx.direction = 'inherit';
  ctx.restore();
  drawRuler();
}

// ---- interaction ----
function pick(mx, my) { // D24: the whole cell (dot + name) is the hit area
  const k = view.k;
  for (const n of nodes) {
    const x1 = sx(n.right), x0 = sx(n.right - CW + 8), y = sy(n.y);
    if (mx >= x0 && mx <= x1 + 4 && Math.abs(my - y) <= Math.max(3, CH * k / 2)) return n.s;
  }
  return null;
}
function pickLane(mx, my) {
  if (!opts.lane) return null;
  for (const it of laneItems) {
    const y = sy(it.wy), xa = Math.min(sx(it.xa), sx(it.xb)), xb = Math.max(sx(it.xa), sx(it.xb));
    if (Math.abs(my - y) < 6.5 && mx > xa - 80 && mx < xb + 6) return it;
  }
  return null;
}
let drag = null;
canvas.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false }; });
window.addEventListener('mouseup', (e) => {
  if (drag && !drag.moved && e.target === canvas) {
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const it = pickLane(mx, my);
    select(it ? it.s : pick(mx, my));
  }
  drag = null;
});
function tipFor(s, it) {
  const est = sefariaText(sefariaFor(s));
  let h = `<b>${esc(s.l)}</b> <span class="s">${esc(s.en || '')}</span><br>`
    + `${TYPE_HE[s.at] || s.at}${s.ag ? ` · דור ${esc(s.ag)}` : ' · אין דור'}${s.genKind && KIND_HE[s.genKind] ? ` (${KIND_HE[s.genKind]})` : ''} <span class="s">(ווקסמן)</span>`
    + (s.g ? `<br><span class="s">${esc(s.g)}</span>` : '')
    + (est && opts.years ? `<br><span class="s">שיעור לפי ספריא: ${esc(est)}</span>` : '');
  if (it?.kind === 'sdh') h += `<br><span class="hy">${esc(heYear(it.e.ce))} · ${esc(SDH_EV_HE[it.e.proposal.event] || '')} (סדר הדורות, היילפרין)<br>${esc(it.e.text.slice(0, 140))}${it.e.text.length > 140 ? '…' : ''}</span>`;
  if (it?.kind === 'hyman') h += `<br><span class="hy"><bdi>${esc(it.ev.ceDisplay)}</bdi> · ${esc(it.ev.eventKind || '')} · ${esc(cert(it.ev.certainty))} (היימן)</span>`;
  if (it?.kind === 'wikidata') h += `<br><span class="wd">${it.y0 != null ? `נולד ${yr(it.y0)}` : ''}${it.y0 != null && it.y1 != null ? ' · ' : ''}${it.y1 != null ? `נפטר ${yr(it.y1)}` : ''} (ויקידאטה, התאמה מוצעת לפי שם)</span>`;
  if (it?.mismatch) h += `<br><span class="bad">השנה נופלת מחוץ לטווח הדור שווקסמן נתן לו (לפי שיעור ספריא)</span>`;
  return h;
}
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    view.tx = drag.tx + dx; view.ty = drag.ty + dy; draw(); return;
  }
  const it = pickLane(mx, my);
  const s = it ? it.s : pick(mx, my);
  if (s !== hover || it !== hoverItem) { hover = s; hoverItem = it; draw(); }
  const tip = $('#tl-tip');
  if (!s) { tip.hidden = true; canvas.style.cursor = 'grab'; return; }
  canvas.style.cursor = 'pointer';
  tip.innerHTML = tipFor(s, it);
  tip.hidden = false;
  const tw = tip.offsetWidth;
  tip.style.left = Math.max(8, Math.min(cw - tw - 8, mx + 14)) + 'px';
  tip.style.top = Math.min(ch - tip.offsetHeight - 70, my + 14) + 'px';
});
canvas.addEventListener('mouseleave', () => { hover = null; hoverItem = null; $('#tl-tip').hidden = true; draw(); });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { view.tx -= (e.deltaX || e.deltaY); draw(); return; }
  const f = Math.exp(-e.deltaY * 0.0015), k = Math.max(0.15, Math.min(14, view.k * f));
  view.tx = mx - (mx - view.tx) * (k / view.k); view.ty = my - (my - view.ty) * (k / view.k); view.k = k;
  draw();
}, { passive: false });

function focusOn(s) {
  const n = s._n; if (!n) return;
  const k = Math.min(1.3, Math.max(view.k, 0.95)); // reading size, not a magnifier (D24)
  view.k = k; view.tx = cw / 2 - n.x * k; view.ty = (HEAD + ch - FOOT - RULER) / 2 - n.y * k;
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
  const b = [...matches].map((id) => BY_ID.get(id)).sort((a, c) => (c.d || 0) - (a.d || 0))[0];
  select(b, { focus: true });
});
$('#tl-color').addEventListener('change', (e) => { opts.color = e.target.value; draw(); if (!sel) renderSide(); });
$('#tl-place').addEventListener('change', (e) => { opts.place = e.target.value; layout(); if (sel?._n) focusOn(sel); else fit(false); draw(); renderSide(); });
$('#tl-size').addEventListener('change', (e) => { opts.size = e.target.value; layout(); draw(); });
$('#tl-years').addEventListener('change', (e) => { opts.years = e.target.checked; draw(); renderSide(); });
$('#tl-links').addEventListener('change', (e) => { opts.links = e.target.checked; draw(); });
$('#tl-lane').addEventListener('change', (e) => { opts.lane = e.target.checked; draw(); });
$('#tl-wd').addEventListener('change', (e) => { opts.wd = e.target.checked; layoutLane(); draw(); });
$('#tl-sdh').addEventListener('change', (e) => { opts.sdh = e.target.checked; layoutLane(); draw(); });
$('#tl-reset').addEventListener('click', () => { fit(true); draw(); });
$('#tl-wide').addEventListener('click', () => { fit(false); draw(); });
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
  }).join('')}<li><span class="sw hollow"></span>דור כתוב כטווח או כספק, מוצב בין הדורות <span class="s">${SAGES.filter((s) => s.genKind === 'range' || s.genKind === 'either').length}</span></li>
  <li><span class="sw sq"></span>נתיב השנים: שנה אצל סדר הדורות (היילפרין), הצעה <span class="s">${LANE.filter((i) => i.kind === 'sdh').length}</span></li>
  <li><span class="sw dia"></span>נתיב השנים: אירוע מתוארך אצל היימן <span class="s">${LANE.filter((i) => i.kind === 'hyman').length}</span></li>
  <li><span class="sw bar"></span>נתיב השנים: לידה–פטירה בוויקידאטה; מקווקו כשיש רק אחד מהם <span class="s">${LANE.filter((i) => i.kind === 'wikidata').length}</span></li>
  <li><span class="sw box"></span>השנה מחוץ לטווח הדור לפי ספריא <span class="s">${LANE.filter((i) => i.mismatch).length}</span></li></ul>`;
}
const cert = (c) => c === 'reported' ? 'מדווח' : c === 'inferred' ? 'מוסק' : c;
function datedList() {
  const rows = [];
  for (const s of SAGES) for (const ev of datedOf(s)) rows.push({ s, ev });
  rows.sort((a, b) => (a.ev.yearNumeric ?? 0) - (b.ev.yearNumeric ?? 0));
  return `<ul class="ev">${rows.map(({ s, ev }) => {
    const meta = [ev.yearLabelHebrew && `${ev.yearLabelHebrew} לשטרות`, ev.eventKind, cert(ev.certainty), ev.source].filter(Boolean).map(esc).join(' · ');
    return `<li>${sageLink(s.id)}${ev.ceDisplay ? ` · <bdi>${esc(ev.ceDisplay)}</bdi>` : ''}<br><span class="s">${meta}</span></li>`;
  }).join('')}</ul>`;
}
function crossHtml() {
  if (!xw) return '<p class="s">קובץ ההצלבה לא נטען.</p>';
  const st = xw.stats, gc = xw.generationCheck || {};
  const sum = (pre) => Object.entries(st).filter(([k]) => k.startsWith(pre)).reduce((a, [, v]) => a + v, 0);
  const dis = xw.generationDisagreements || [];
  return `<p>מספריא נבדקו ${sum('sefaria_').toLocaleString()} דמויות תלמודיות ומוויקידאטה ${sum('wikidata_')} פריטים. הותאמו לחכם של ווקסמן ${xw.bestMatches?.sefaria ?? '?'} מספריא ו־${xw.bestMatches?.wikidata ?? '?'} מוויקידאטה. ההתאמה לפי שם עברי בלבד, ולכן היא הצעה ולא זיהוי (D21).</p>
    <table class="mx"><tr><th>הדור אצל ווקסמן מול ספריא</th><td class="n">${gc.same || 0}</td><td>זהה</td></tr>
    <tr><th></th><td class="n">${gc.overlap || 0}</td><td>חפיפה חלקית</td></tr>
    <tr><th></th><td class="n">${gc.different || 0}</td><td>שונה</td></tr></table>
    <p class="s">אי־ההתאמות הן ממצא, לא תיקון. חלקן מחלוקת על הדור, חלקן התאמה לאדם אחר באותו שם, וחלקן הבדל בחלוקה (אצל ווקסמן "תנאים 1" כולל גם את הזוגות).</p>
    <ul class="ev">${dis.map((d) => `<li>${sageLink(d.id)} · ווקסמן: ${esc(TYPE_HE[d.waxmanType] || d.waxmanType)} ${esc(d.waxman || 'בלי דור')} · ספריא: <a href="https://www.sefaria.org/topics/${encodeURIComponent(d.slug)}" target="_blank" rel="noopener">${esc(d.sefaria)}</a> <span class="s">(${CHECK_HE[d.check] || d.check})</span></li>`).join('')}</ul>`;
}

function renderHome() {
  const c = data.counts, noGen = SAGES.filter((s) => slotOf(s) === NOGEN).length;
  const decs = (decisions?.decisions || []).filter((d) => ['D18', 'D19', 'D20', 'D21', 'D22', 'D23', 'D24', 'D25', 'D26'].includes(d.id));
  $('#tl-side').innerHTML = `
    <h1>ציר הזמן של החכמים</h1>
    <p>כל ${c.sages.toLocaleString()} הדמויות שבגרף החכמים של ווקסמן, מסודרות לפי הדור שהוא נותן להן ולא לפי מסכת או דף. מימין התנאים הקדומים, משמאל האמוראים האחרונים, ובקצה עמודה של ${noGen} דמויות שאין להן דור בנתונים שלו. אף דמות לא הושמטה.</p>
    <p>כל חכם הוא תא אחד: נקודה ושם. רוחב כל דור נקבע לפי מספר החכמים שבו ולא לפי משך הזמן, ובתוך הדור הם מסודרים לפי מספר הקשרים אצל ווקסמן. במבט מלא רואים נקודות; בקירוב השמות נפתחים. בתוך כל דור מסומנים עשורים לפי טווח השנים שספריא נותנת לדור, בשנה לספירה ובשנה העברית. מעל הרצועה עובר נתיב השנים: מי שיש לו שנה במקור כלשהו מופיע שם בעשור שלו, וקו מקווקו מקשר אותו לדורו. גלגלת מקרבת, Shift עם גלגלת או גרירה מזיזים.</p>
    <h2>רבדים ומקורות</h2>
    <p class="layer"><b>דור, תנא/אמורא, כינויים, הערה</b> · ווקסמן, kg/explorerGraph.json. ווקסמן הוא מקור הייחוס לקידוד: המזהים, השמות והמפתח שכל מקור אחר מותאם אליו. הדור שלו הוא טענה אחת מכמה, לא האמת; אפשר למקם לפי ספריא במתג "מיקום" (D26).</p>
    <p class="layer"><b>קשרים</b> (${c.edges.toLocaleString()} בין חכמים, ${c.edgesOther.toLocaleString()} למקומות, משרות ודמויות לא מזוהות) · הגרף של ווקסמן.</p>
    <p class="layer"><b>סדר הדורות</b> · יחיאל היילפרין, חלק "סדר ימות עולם", דרך ה־API של ספריא (מהדורת ורשה). ${sdh ? `${sdh.counts.paragraphs} פסקאות ב־${sdh.counts.years} שנים; ל־${sdh.counts.proposed} הוצע חכם לפי פתיחת הפסקה, ${LANE.filter((i) => i.kind === 'sdh').length} חד־משמעיות מוצגות בנתיב השנים` : 'לא נטען'}. השנה היא של היילפרין, החכם הוא הצעה.</p>
    <p class="layer"><b>ביוגרפיה, מקומות, תאריכים מתועדים</b> · היימן, תולדות תנאים ואמוראים, כפי שווקסמן חילץ (bio/, hyman/). כל תאריך מסומן מדווח או מוסק, עם המקור.</p>
    <p class="layer"><b>שנים משוערות לכל דור</b> · ספריא, תקופות הזמן. שיעור בלבד, שכבה שאפשר לכבות ולהחליף (data/people/sefaria-periods.json). לאמוראים דור 8 אין תקופה בספריא.</p>
    <p class="layer"><b>הצלבה</b> · ספריא (דור, תיאור, קישורי ויקיפדיה ואנציקלופדיה) וויקידאטה (לידה ופטירה עם דיוק, מקומות, רבנים ותלמידים), בהתאמה מוצעת לפי שם.</p>
    <p class="layer"><b>סדר הדורות</b> · יש אצל ווקסמן 3,601 ערכים, אבל בנתונים שפרסם הם לא מקושרים למזהי החכמים, ולכן לא חוברו כאן.</p>
    <h2>מקרא</h2>${legendHtml()}
    <p class="s">${matches ? `${matches.size} תוצאות לחיפוש. Enter פותח את הבולטת שבהן.` : ''}</p>
    <h2>הצלבה בין המקורות</h2>${crossHtml()}
    <h2>אירועים מתוארכים אצל היימן (${SAGES.reduce((n, s) => n + datedOf(s).length, 0)})</h2>
    <p class="s">התאריכים היחידים בנתונים של ווקסמן שאינם שיעור: שנה במניין שטרות, עם המקור ומידת הוודאות שהוא מציין.</p>
    ${datedList()}
    <h2>החלטות שלנו בדף הזה</h2>
    ${decs.map((d) => `<div class="finding"><b>${d.id}</b> ${esc(d.what)}<span class="src">${esc(d.keeps || '')}</span></div>`).join('')}
    <p class="s">Girsology, פרופ' יהושע ווקסמן, שימוש אקדמי. Sefaria. Wikidata (CC0). נוצר ${esc(data.generated)}.</p>`;
}

const PLACE_HE = { cameFrom: 'בא מ', residedIn: 'ישב ב', activeIn: 'פעל ב', bornInPlace: 'נולד ב', diedInPlace: 'נפטר ב', burialPlace: 'נקבר ב' };

function relationsHtml(s) {
  const short = esc(bare(s.l));
  const group = (list) => {
    const g = new Map();
    for (const e of list) push(g, e[2], e);
    return [...g].sort((a, b) => b[1].length - a[1].length);
  };
  const out = group(OUT.get(s.id) || []), inn = group(IN.get(s.id) || []);
  const oth = OTHER.get(s.id) || [];
  if (!out.length && !inn.length && !oth.length) return '<p class="s">אין קשרים לדמות הזאת בגרף של ווקסמן.</p>';
  const sw = (p) => `<span class="sw" style="background:${FAMILY_COLOR[FAMILY_OF(p)]}"></span>`;
  const kin = (p) => /^has/.test(p);
  const outLab = (p) => kin(p) ? `${PRED_HE[p]} של ${short}` : `${short} ${PRED_HE[p] || p}`;
  const inLab = (p) => kin(p) ? `${short} ${PRED_HE[p]} של` : `${PRED_HE[p] || p} ${short}`;
  let h = '<ul class="rel">';
  for (const [p, es] of out) h += `<li>${sw(p)}<b>${outLab(p)}:</b> ${es.map((e) => `<span title="ערך רביעי בקשת אצל ווקסמן: ${e[3]}">${sageLink(e[1])}</span>`).join(', ')}</li>`;
  for (const [p, es] of inn) h += `<li>${sw(p)}<b>${inLab(p)}:</b> ${es.map((e) => `<span title="ערך רביעי בקשת אצל ווקסמן: ${e[3]}">${sageLink(e[0])}</span>`).join(', ')}</li>`;
  const og = new Map();
  for (const e of oth) push(og, `${e[1]}|${e[2]}`, e);
  for (const [k, es] of og) {
    const [dir, p] = k.split('|');
    const lab = dir === 'out' ? outLab(p) : inLab(p);
    h += `<li>${sw(p)}<b>${lab}:</b> ${es.map((e) => `<span class="other" title="${esc(e[6] === 'p' ? 'מקום' : e[6] === 'o' ? 'משרה או מוסד' : e[6] === 'a' ? 'ישיבה' : 'דמות בגרף שאינה מזוהה כחכם')} · ${esc(e[4])}">${esc(e[5])}</span>`).join(', ')}</li>`;
  }
  return h + '</ul>';
}

function matchNote(r) {
  const on = (r.matchedOn || []).map(bare).join(' / ');
  return `התאמה מוצעת לפי ${r.tier === 'label' ? 'השם הראשי של ווקסמן' : 'כינוי אצל ווקסמן (חלשה)'}: "${esc(on)}"${r.shared ? ' · כמה ישויות נפלו על אותו חכם' : ''}${r.unique ? '' : ' · השם מתאים לכמה חכמים של ווקסמן'}`;
}
function sourcesHtml(s) {
  const m = XW[s.id];
  if (!m || (!m.sefaria.length && !m.wikidata.length)) return '<p class="s">לא נמצאה התאמה לפי שם בספריא או בוויקידאטה.</p>';
  let h = '';
  for (const r of m.sefaria) {
    const tp = r.timePeriod;
    h += `<div class="xs ${r.best ? '' : 'weak'}"><b>ספריא</b> · <a href="https://www.sefaria.org/topics/${encodeURIComponent(r.slug)}" target="_blank" rel="noopener">${esc(r.he?.[0] || r.slug)}</a>${r.best ? '' : ' <span class="s">(מועמד, לא נבחר)</span>'}<br>
      ${r.generation ? `דור: ${esc(r.generation)}${tp ? ` · ${esc(tp.name?.he)} <bdi>${esc(tp.yearRange?.en || '')}</bdi>` : ''}${r.generationCheck ? ` · <span class="${r.generationCheck === 'same' ? 'ok' : 'bad'}">מול ווקסמן: ${CHECK_HE[r.generationCheck] || r.generationCheck}</span>` : ''}` : '<span class="s">אין דור בספריא</span>'}
      ${r.description ? `<br><span class="s">${esc(String(r.description).slice(0, 400))}</span>` : ''}
      ${Object.keys(r.links || {}).length ? `<br>${Object.entries(r.links).map(([k, v]) => `<a href="${esc(v)}" target="_blank" rel="noopener">${esc({ heWikiLink: 'ויקיפדיה', enWikiLink: 'Wikipedia', jeLink: 'Jewish Encyclopedia' }[k] || k)}</a>`).join(' · ')}` : ''}
      <br><span class="s">${matchNote(r)}</span></div>`;
  }
  for (const r of m.wikidata) {
    const yrs = (k) => wdYears(r, k).map((x) => `${yr(x.y)} <span class="s">(דיוק: ${PREC_HE[x.prec] || x.prec})</span>`).join(', ');
    const f = (k, lab) => r[k]?.length ? `<br>${lab}: ${r[k].map(esc).join(', ')}` : '';
    h += `<div class="xs ${r.best ? '' : 'weak'}"><b>ויקידאטה</b> · <a href="https://www.wikidata.org/wiki/${esc(r.qid)}" target="_blank" rel="noopener">${esc(r.he?.[0] || r.qid)}</a> <span class="s">${esc(r.qid)}</span>${r.best ? '' : ' <span class="s">(מועמד, לא נבחר)</span>'}
      ${r.birth?.length ? `<br>לידה: ${yrs('birth')}` : ''}${r.death?.length ? `<br>פטירה: ${yrs('death')}` : ''}
      ${f('occupation', 'עיסוק')}${f('birthPlace', 'מקום לידה')}${f('deathPlace', 'מקום פטירה')}${f('workPlace', 'מקום פעילות')}${f('teacher', 'רבותיו')}${f('student', 'תלמידיו')}${f('father', 'אביו')}
      ${r.hewiki?.length ? `<br><a href="${esc(r.hewiki[0])}" target="_blank" rel="noopener">ויקיפדיה</a>` : ''}
      <br><span class="s">${matchNote(r)}</span></div>`;
  }
  return h;
}

// The generation as claims, one per source (D26). None is the default truth; disagreement is shown, not resolved.
const CHECK_TXT = { same: 'זהה לווקסמן', overlap: 'חופף חלקית לווקסמן', different: 'שונה מווקסמן' };
function genClaimRows(s) {
  const r = best(s, 'sefaria');
  if (!r) return `<tr><th>דור</th><td class="s">אין התאמה מוצעת בספריא</td><td class="src">ספריא</td></tr>`;
  if (!r.generation) return `<tr><th>דור</th><td class="s">יש התאמה מוצעת (${esc(r.en)}), אבל לספריא אין דור לדמות</td><td class="src">ספריא</td></tr>`;
  const ck = r.generationCheck, cls = ck === 'same' ? 'ok' : ck === 'different' ? 'bad' : '';
  return `<tr><th>דור</th><td>${esc(r.generation)} <span class="s">${esc(r.timePeriod?.name?.he || '')}</span>${CHECK_TXT[ck] ? ` · <span class="${cls}">${CHECK_TXT[ck]}</span>` : ''}<br><span class="s">התאמת שם מוצעת: ${esc(r.en)}</span></td><td class="src">ספריא</td></tr>`;
}

function sdhHtml(s) {
  const list = SDH_BY.get(s.id) || [];
  if (!list.length) return '';
  const flag = (p) => p.ambiguous ? `<span class="bad">השם מתאים לכמה חכמים אצל ווקסמן (${p.ids.map((id) => esc(bare(BY_ID.get(id)?.l || id))).join(' / ')})</span>`
    : p.partial ? `<span class="bad">הטקסט ממשיך ("${esc(p.nextWord)}"), אולי חכם אחר</span>` : '';
  return `<h2>סדר הדורות (היילפרין), סדר ימות עולם</h2>
    <p class="s">השנה היא של היילפרין. הקישור לחכם הוא הצעה לפי פתיחת הפסקה מול השמות של ווקסמן (D25).</p>
    <ul class="ev">${list.map((e) => `<li><b>${esc(heYear(e.ce))}</b> <span class="s">(${esc(yr(e.ce))} לספירה בערך)</span> · ${esc(SDH_EV_HE[e.proposal.event] || '')} ${flag(e.proposal)}<span class="s"><br>"${esc(e.text)}"<br><a href="https://www.sefaria.org/${encodeURIComponent(e.ref.replace(/ /g, '_'))}" target="_blank" rel="noopener">${esc(e.ref)}</a></span></li>`).join('')}</ul>`;
}

async function renderSage(s) {
  const est = sefariaFor(s), estText = sefariaText(est);
  const evs = datedOf(s), places = s.bio?.places || {};
  const placeRows = Object.entries(places).filter(([, v]) => v?.length);
  const off = LANE.filter((i) => i.s === s && i.mismatch);
  const side = $('#tl-side');
  side.innerHTML = `
    <p class="back"><a href="#" id="tl-home">כל החכמים</a></p>
    <h1>${esc(s.l)}</h1>
    <p class="s">${esc(s.en || '')} · מזהה ווקסמן ${esc(s.id)}</p>
    <table class="mx kv">
      <tr><th>סוג</th><td>${TYPE_HE[s.at] || esc(s.at)}</td><td class="src">ווקסמן</td></tr>
      <tr><th>דור</th><td>${s.ag ? esc(s.ag) : 'אין דור בנתונים'}${KIND_HE[s.genKind] ? ` <span class="s">(${KIND_HE[s.genKind]})</span>` : ''}</td><td class="src">ווקסמן</td></tr>
      ${genClaimRows(s)}
      ${s.g ? `<tr><th>הערה</th><td>${esc(s.g)}</td><td class="src">ווקסמן</td></tr>` : ''}
      <tr><th>שנים</th><td>${estText ? `<span class="est">שיעור: ${esc(estText)}</span>` : '<span class="s">אין שיעור: אין דור לחשב ממנו</span>'}</td><td class="src">ספריא</td></tr>
      ${s.al.length ? `<tr><th>כינויים</th><td>${s.al.map(esc).join(' · ')}</td><td class="src">ווקסמן</td></tr>` : ''}
      ${placeRows.map(([k, v]) => `<tr><th>${PLACE_HE[k] || esc(k)}</th><td>${v.map(esc).join(', ')}</td><td class="src">היימן</td></tr>`).join('')}
    </table>
    ${off.length ? `<p class="bad">יש שנה במקור שנופלת מחוץ לטווח הדור שווקסמן נתן לו (לפי שיעור ספריא).</p>` : ''}
    ${evs.length ? `<h2>תאריכים מתועדים (היימן)</h2><ul class="ev">${evs.map((ev) => `<li><b><bdi>${esc(ev.ceDisplay || '')}</bdi></b> · ${esc(ev.yearLabelHebrew || '')} (${esc(ev.yearNumeric)}) לשטרות · ${esc(ev.eventKind || '')} · ${esc(cert(ev.certainty) || '')}<span class="s"><br>מקור: ${esc(ev.source || '')}${ev.basisText ? `<br>"${esc(ev.basisText)}"` : ''}${ev.note ? `<br>${esc(ev.note)}` : ''}</span></li>`).join('')}</ul>` : ''}
    <p class="dl">${s.bio?.slug ? `<a href="https://www.girsology.com/bio/${encodeURIComponent(s.bio.slug)}" target="_blank" rel="noopener">הדף שלו ב־Girsology</a>` : ''}${s.hyman ? `<a href="https://he.wikisource.org/wiki/${encodeURIComponent('תולדות_תנאים_ואמוראים')}" target="_blank" rel="noopener" title="ערכים: ${esc(s.hyman.map((h) => h.name).join(' · '))}">היימן בוויקיטקסט</a>` : ''}</p>
    ${s.hyman ? `<p class="s">ערכים אצל היימן: ${s.hyman.map((h) => esc(h.name)).join(' · ')}</p>` : ''}
    ${sdhHtml(s)}
    <h2>הצלבה: ספריא וויקידאטה</h2>
    ${sourcesHtml(s)}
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
resize(); layout(); fit(false);
const m = location.hash.match(/id=([^&]+)/);
if (m && BY_ID.has(decodeURIComponent(m[1]))) select(BY_ID.get(decodeURIComponent(m[1])), { focus: true });
else { draw(); renderSide(); }
window.addEventListener('resize', () => { resize(); fit(false); draw(); });
