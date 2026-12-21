// The entity reading: one voice across the whole corpus. Bat Kol stands at the centre;
// every coded event is a ray out to the one it speaks to (or who speaks to it), placed on
// the ring of that person's generation and in the sector of its tractate. Mentions that
// Waxman's coding left without an edge sit on the rim. Parallels (ours) are joined by arcs.
import { ROLE_LABELS, STANCE_LABELS } from './scene.js';
import { FAMILIES } from './legend.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Bavli order
const ORDER = ['berakhot', 'shabbat', 'eruvin', 'pesachim', 'yoma', 'rosh_hashanah', 'taanit', 'megillah', 'moed_katan',
  'chagigah', 'yevamot', 'ketubot', 'sotah', 'gittin', 'bava_metzia', 'bava_batra', 'sanhedrin', 'makkot',
  'avodah_zarah', 'horayot', 'menachot', 'chullin', 'keritot'];
const FAMILY_HUE = { social: 330, align: 45, challenge: 0, inquire: 200, respond: 140, transmit: 270, interpret: 175 };
const FUNCTION_HUE = { doctrine: 60, announce: 330, recurring: 290, heard: 250, ruling: 45, epoch: 20, evidence: 95, succession: 190, other: 0 };
const FUNCTION_HE = {};
// Waxman's discourse-role families (dr-tax-1)
const DR_HUE = { probe: 0, respond: 140, assert: 45, adduce: 200 };
const DR_FAMILY_HE = { probe: 'בירור', respond: 'מענה', assert: 'קביעה', adduce: 'הבאה' };

const ent = await (await fetch('data/entities/bat-kol/entity.json')).json();
let findings = [], decisions = null;
try { decisions = await (await fetch('data/decisions.json')).json(); } catch {}
try { findings = await (await fetch('data/entities/bat-kol/findings.json')).json(); } catch {}
for (const x of [...ent.events, ...ent.mentions]) FUNCTION_HE[x.function] = x.function_he;

const ringKey = (e) => {
  if (e.counterpartType === 'text') return 16;
  if (String(e.counterpartLabel || '').startsWith('stam:')) return 15;
  if (e.era === 'tanna' && e.generation) return e.generation;
  if (e.era === 'amora' && e.generation) return 6 + e.generation;
  if (e.era === 'tanna' || e.era === 'amora') return 14; // generation unknown, not 'no generation' (D28)
  return 0;
};
const ringLabel = (k) => k === 0 ? 'ללא דור בנתונים' : k === 14 ? 'דור לא ידוע' : k === 15 ? 'סתמא' : k === 16 ? 'מקור כתוב'
  : k <= 6 ? `תנאים, דור ${k}` : `אמוראים, דור ${k - 6}`;
const dafKey = (d) => parseInt(d, 10) * 2 + (d.endsWith('b') ? 1 : 0);

const canvas = $('#ent-board');
const ctx = canvas.getContext('2d');
let W, H, cx, cy, R, dpr, items = [], hover = null;
const opts = { mentions: true, parallels: true, colorBy: 'family' };
const drHue = (x) => (x.drFamily ? DR_HUE[x.drFamily] ?? 300 : null);

function layout() {
  dpr = window.devicePixelRatio || 1;
  const r = canvas.getBoundingClientRect();
  W = canvas.width = r.width * dpr; H = canvas.height = r.height * dpr;
  cx = W / 2; cy = H / 2 + 10 * dpr; R = Math.min(W, H) * 0.4;
  // sectors: width by how much each tractate holds (events + mentions), with a floor
  const all = [...ent.events, ...ent.mentions];
  const mas = ORDER.filter((m) => all.some((x) => x.masechet === m));
  const weight = Object.fromEntries(mas.map((m) => [m, 1.2 + all.filter((x) => x.masechet === m).length]));
  const total = Object.values(weight).reduce((a, b) => a + b, 0);
  const gap = 0.012;
  let a = -Math.PI / 2;
  const sectors = {};
  for (const m of mas) {
    const w = (weight[m] / total) * (Math.PI * 2 - gap * mas.length);
    sectors[m] = { a0: a, a1: a + w, he: all.find((x) => x.masechet === m).masechet_he };
    a += w + gap;
  }
  const rings = [...new Set(ent.events.map(ringKey))].sort((x, y) => x - y);
  const ringR = (k) => R * (0.2 + (0.68 * (rings.indexOf(k) + 0.5)) / rings.length);
  items = [];
  for (const m of mas) {
    const s = sectors[m];
    const own = all.filter((x) => x.masechet === m).sort((x, y) => dafKey(x.daf) - dafKey(y.daf) || x.segment.localeCompare(y.segment));
    own.forEach((x, i) => {
      const ang = s.a0 + ((i + 0.5) / own.length) * (s.a1 - s.a0);
      const coded = !!x.scene;
      const rr = coded ? ringR(ringKey(x)) : R * 1.0;
      items.push({ x, coded, ang, p: { x: cx + Math.cos(ang) * rr, y: cy + Math.sin(ang) * rr } });
    });
  }
  return { sectors, rings, ringR };
}

let geo;
function hueOf(x) {
  if (opts.colorBy === 'role') return drHue(x);
  return opts.colorBy === 'family' && x.family ? FAMILY_HUE[x.family] ?? 0 : FUNCTION_HUE[x.function] ?? 0;
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0b0b0a'; ctx.fillRect(0, 0, W, H);
  // rings
  ctx.font = `${11 * dpr}px system-ui`; ctx.textAlign = 'center';
  for (const k of geo.rings) {
    const r = geo.ringR(k);
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.setLineDash([3 * dpr, 5 * dpr]); ctx.lineWidth = dpr;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,.32)'; ctx.fillText(ringLabel(k), cx, cy + r - 4 * dpr);
  }
  // rim and sectors
  ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.2 * dpr;
  ctx.beginPath(); ctx.arc(cx, cy, R * 1.0, 0, Math.PI * 2); ctx.stroke();
  for (const [, s] of Object.entries(geo.sectors)) {
    ctx.strokeStyle = 'rgba(255,255,255,.07)';
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(s.a0) * R * 0.16, cy + Math.sin(s.a0) * R * 0.16);
    ctx.lineTo(cx + Math.cos(s.a0) * R * 1.0, cy + Math.sin(s.a0) * R * 1.0); ctx.stroke();
    const am = (s.a0 + s.a1) / 2, lr = R * 1.1;
    ctx.save(); ctx.translate(cx + Math.cos(am) * lr, cy + Math.sin(am) * lr);
    let rot = am + Math.PI / 2; if (Math.sin(am) > 0) rot += Math.PI;
    ctx.rotate(rot); ctx.fillStyle = 'rgba(233,229,220,.7)'; ctx.font = `${12 * dpr}px system-ui`;
    ctx.fillText(s.he, 0, 4 * dpr); ctx.restore();
  }
  // parallels
  if (opts.parallels) {
    const groups = {};
    for (const it of items) if (it.x.parallelGroup && (opts.mentions || it.coded)) (groups[it.x.parallelGroup] ||= []).push(it);
    ctx.lineWidth = 1 * dpr; ctx.strokeStyle = 'rgba(255,233,199,.35)'; ctx.setLineDash([2 * dpr, 4 * dpr]);
    for (const g of Object.values(groups)) {
      for (let i = 1; i < g.length; i++) {
        const a = g[i - 1].p, b = g[i].p;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(cx + (a.x + b.x - 2 * cx) * 0.25, cy + (a.y + b.y - 2 * cy) * 0.25, b.x, b.y); ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }
  // rays (coded events)
  ctx.globalCompositeOperation = 'lighter';
  for (const it of items.filter((i) => i.coded)) {
    const x = it.x, h = hueOf(x), on = hover === it;
    const dash = x.stance === 'reported' ? [6, 4] : x.stance === 'implicit' ? [1.5, 4] : [];
    ctx.setLineDash(dash.map((d) => d * dpr));
    ctx.strokeStyle = h == null ? `rgba(200,200,200,${on ? 0.95 : 0.45})` : `hsla(${h},100%,65%,${on ? 0.95 : 0.55})`;
    ctx.lineWidth = (x.stance === 'direct_address' ? 2.4 : 1.3) * dpr * (on ? 1.6 : 1);
    const c0 = { x: cx + Math.cos(it.ang) * R * 0.1, y: cy + Math.sin(it.ang) * R * 0.1 };
    ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(it.p.x, it.p.y); ctx.stroke();
    ctx.setLineDash([]);
    // direction: Bat Kol acts (outwards) or is acted on (inwards)
    const from = x.batKolIs === 'agent' ? c0 : it.p, to = x.batKolIs === 'agent' ? it.p : c0;
    const ang = Math.atan2(to.y - from.y, to.x - from.x), tip = { x: from.x + (to.x - from.x) * 0.62, y: from.y + (to.y - from.y) * 0.62 }, k = 6 * dpr;
    ctx.fillStyle = h == null ? 'rgba(220,220,220,.9)' : `hsla(${h},100%,70%,.9)`;
    ctx.beginPath(); ctx.moveTo(tip.x + Math.cos(ang) * k, tip.y + Math.sin(ang) * k);
    ctx.lineTo(tip.x + Math.cos(ang + 2.5) * k, tip.y + Math.sin(ang + 2.5) * k);
    ctx.lineTo(tip.x + Math.cos(ang - 2.5) * k, tip.y + Math.sin(ang - 2.5) * k); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  // event dots, marks on edges toward Bat Kol (D29)
  for (const it of items.filter((i) => i.coded)) {
    const x = it.x, r = (hover === it ? 7 : 5) * dpr;
    ctx.fillStyle = '#efeae0'; ctx.beginPath(); ctx.arc(it.p.x, it.p.y, r, 0, Math.PI * 2); ctx.fill();
    // marks sit on the edge itself that challenges or questions Bat Kol, not on her words (D29)
    if (x.towardBatKol === 'challenge') {
      ctx.strokeStyle = '#ff8a7a'; ctx.lineWidth = 1.6 * dpr; const k = 6 * dpr;
      ctx.beginPath(); ctx.moveTo(it.p.x - k, it.p.y - k); ctx.lineTo(it.p.x + k, it.p.y + k); ctx.moveTo(it.p.x + k, it.p.y - k); ctx.lineTo(it.p.x - k, it.p.y + k); ctx.stroke();
    } else if (x.towardBatKol === 'inquire') {
      ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1.3 * dpr; ctx.beginPath(); ctx.arc(it.p.x, it.p.y, r + 4 * dpr, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // mentions on the rim
  if (opts.mentions) {
    for (const it of items.filter((i) => !i.coded)) {
      const h = opts.colorBy === 'function' ? FUNCTION_HUE[it.x.function] ?? 0 : drHue(it.x), on = hover === it;
      const a = it.ang, r0 = R * 0.965, r1 = R * (on ? 1.06 : 1.035);
      ctx.strokeStyle = h == null ? `rgba(200,200,200,${on ? 1 : 0.5})` : `hsla(${h},90%,65%,${on ? 1 : 0.75})`; ctx.lineWidth = (on ? 3 : 2) * dpr;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke();
    }
  }
  // the entity
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * dpr;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.085, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = `600 ${14 * dpr}px system-ui`; ctx.fillText('בת קול', cx, cy + 5 * dpr);
}

function nearest(mx, my) {
  let best = null, bd = 14 * dpr;
  for (const it of items) {
    if (!it.coded && !opts.mentions) continue;
    const p = it.coded ? it.p : { x: cx + Math.cos(it.ang) * R, y: cy + Math.sin(it.ang) * R };
    const d = Math.hypot(p.x - mx, p.y - my);
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}

canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  const it = nearest((e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
  if (it !== hover) { hover = it; draw(); }
  const tip = $('#ent-tip');
  if (!it) { tip.hidden = true; canvas.style.cursor = 'default'; return; }
  const x = it.x;
  canvas.style.cursor = it.coded ? 'pointer' : 'default';
  tip.innerHTML = it.coded
    ? `<b>${esc(x.masechet_he)} ${esc(x.daf)}</b> · ${x.batKolIs === 'agent' ? 'בת קול ← ' + esc(x.counterpart) : esc(x.counterpart) + ' ← בת קול'}<br>
       ${esc(ROLE_LABELS[x.predicate] || x.predicate)} · ${esc(STANCE_LABELS[x.stance] || x.stance)} · ${esc(x.sceneFinding)}<br>
       ${x.proposed ? `<span class="s">הערת המקודד: ${esc(x.proposed)}</span><br>` : ''}<span class="s">${esc(ringLabel(ringKey(x)))} · ${drLine(x)} · מילות מפתח (שלנו): ${esc(x.function_he)}${x.parallelGroup ? ' · מקבילה ' + x.parallelGroup : ''}</span><br>${esc(x.cue || x.text)}<br><span class="s">לחיצה פותחת את הסצנה</span>`
    : `<b>${esc(x.masechet_he)} ${esc(x.daf)}</b> · לא קודדה כצד<br><span class="s">${drLine(x)} · מילות מפתח (שלנו): ${esc(x.function_he)}${x.parallelGroup ? ' · מקבילה ' + x.parallelGroup : ''}</span><br>${esc(x.text)}`;
  tip.hidden = false;
  const tx = e.clientX - r.left, ty = e.clientY - r.top;
  tip.style.left = Math.min(r.width - 350, tx + 14) + 'px'; tip.style.top = Math.min(r.height - 140, ty + 14) + 'px';
});
canvas.addEventListener('mouseleave', () => { hover = null; $('#ent-tip').hidden = true; draw(); });
canvas.addEventListener('click', () => { if (hover?.coded) location.href = `index.html#s=${hover.x.scene}&m=dispute`; });
$('#show-mentions').addEventListener('change', (e) => { opts.mentions = e.target.checked; draw(); });
$('#show-parallels').addEventListener('change', (e) => { opts.parallels = e.target.checked; draw(); });
$('#color-by').addEventListener('change', (e) => { opts.colorBy = e.target.value; draw(); renderSide(); });
window.addEventListener('resize', () => { geo = layout(); draw(); });

// ---- side: counts first (data / ours kept apart), then findings, then every row
const drLine = (x) => x.drRole ? `תפקיד אצל ווקסמן: ${esc(x.drRole_he)} <bdi>${esc(x.drRole)}</bdi>${x.drReviewed === false ? ' (לא נבדק)' : ''}` : 'אין תפקיד אצל ווקסמן';
const count = (arr, f) => arr.reduce((m, x) => ((m[f(x)] = (m[f(x)] || 0) + 1), m), {});
function renderSide() {
  const E = ent.events, M = ent.mentions;
  const fam = count(E, (x) => x.family);
  const fnE = count(E, (x) => x.function), fnM = count(M, (x) => x.function);
  const drKey = (x) => x.drRole || '—';
  const drE = count(E, drKey), drM = count(M, drKey);
  const drKeys = [...new Set([...Object.keys(drE), ...Object.keys(drM)])].sort((a, b) => ((drE[b] || 0) + (drM[b] || 0)) - ((drE[a] || 0) + (drM[a] || 0)));
  const drHe = Object.fromEntries([...E, ...M].filter((x) => x.drRole).map((x) => [x.drRole, x.drRole_he]));
  const drFam = Object.fromEntries([...E, ...M].filter((x) => x.drRole).map((x) => [x.drRole, x.drFamily]));
  const types = count(E, (x) => `${x.batKolLabel} · ${x.batKolType}`);
  const out = count(E, (x) => x.sceneFinding);
  const ring = count(E.filter((x) => x.batKolIs === 'agent'), (x) => ringLabel(ringKey(x)));
  const legendHue = (h) => `<span class="sw" style="background:hsl(${h},100%,65%)"></span>`;
  const fnKeys = [...new Set([...Object.keys(fnE), ...Object.keys(fnM)])].sort((a, b) => ((fnE[b] || 0) + (fnM[b] || 0)) - ((fnE[a] || 0) + (fnM[a] || 0)));
  $('#ent-side').innerHTML = `
    <h1>בת קול: ישות לאורך הבבלי</h1>
    <p>${ent.counts.sugyot_coded} סוגיות שבהן ווקסמן קודד את בת הקול כצד (${ent.counts.events} קשתות, ${ent.counts.scenes} סצנות), ו־${ent.counts.sugyot_uncoded} סוגיות נוספות שבהן היא מופיעה בטקסט בלי קשת. ${ent.counts.mentions} קטעים אומרים "בת קול" בלי קשת שלה באותו קטע, גם בתוך סוגיות מקודדות (D30). לכל מספר יחידה משלו: סוגיה, סצנה, קשת, קטע. אין לחבר או לחלק ביניהם. מרכז הלוח הוא הישות; כל קרן היא אירוע; הטבעת היא הדור של מי שמולה; הגזרה היא המסכת, לפי סדר הבבלי.</p>
    <p class="dl"><a href="data/entities/bat-kol/events.csv" download>events.csv</a><a href="data/entities/bat-kol/mentions.csv" download>mentions.csv</a><a href="data/entities/bat-kol/entity.json">entity.json</a></p>
    ${findings.length ? `<h2>ממצאים</h2>${findings.map((f) => `<div class="finding"><p><b>${esc(f.title)}</b> <span class="src" style="display:inline">${f.kind === 'view' ? '· עולה מהתצוגה' : '· עולה כבר מהטבלה'}</span></p><p>${esc(f.text)}</p><span class="src">${esc(f.basis)}</span></div>`).join('')}` : ''}
    <h2>מהנתונים של ווקסמן</h2>
    <table class="mx"><tr><th>משפחת הפועל</th><th>קשתות</th></tr>${Object.entries(fam).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<tr><td>${legendHue(FAMILY_HUE[k])}${esc(FAMILIES[k]?.he || k)}</td><td class="n">${n}</td></tr>`).join('')}</table>
    <table class="mx"><tr><th>כשבת הקול פועלת, מולה</th><th>קשתות</th></tr>${Object.entries(ring).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<tr><td>${esc(k)}</td><td class="n">${n}</td></tr>`).join('')}</table>
    <table class="mx"><tr><th>מה נמצא בחלון הסצנה כלפיה (רק קשתות מפורשות; לא תוצאה)</th><th>סצנות</th></tr>${Object.entries(count(ent.events.filter((x, i, a) => a.findIndex((y) => y.scene === x.scene) === i), (x) => x.sceneFinding)).map(([k, n]) => `<tr><td>${esc(k)}</td><td class="n">${n}</td></tr>`).join('')}</table>
    <h2>תפקיד השיח של המשפט, אצל ווקסמן</h2>
    <table class="mx"><tr><th>תפקיד (dr-tax-1)</th><th>מקודד</th><th>לא מקודד</th></tr>${drKeys.map((k) => `<tr><td>${k === '—' ? '<span class="sw" style="background:#888"></span>אין תפקיד מסומן' : `${legendHue(DR_HUE[drFam[k]] ?? 300)}${esc(drHe[k] || k)} <bdi class="s">${esc(k)}</bdi>`}</td><td class="n">${drE[k] || 0}</td><td class="n">${drM[k] || 0}</td></tr>`).join('')}</table>
    <p class="note">מתוך discourse_roles של ווקסמן: התפקיד של המשפט שבו נאמרת בת הקול. אצלו השכבה הזאת סומנה אוטומטית ולא נבדקה (D17).</p>
    <table class="mx"><tr><th>איך ווקסמן מסווג את בת הקול (תווית · סוג)</th><th>קשתות</th></tr>${Object.entries(types).map(([k, n]) => `<tr><td><bdi>${esc(k)}</bdi></td><td class="n">${n}</td></tr>`).join('')}</table>
    <h2>שלנו, משני: תפקיד לפי מילות מפתח</h2>
    <table class="mx"><tr><th>תפקיד</th><th>מקודד</th><th>לא מקודד</th></tr>${fnKeys.map((k) => `<tr><td>${legendHue(FUNCTION_HUE[k])}${esc(FUNCTION_HE[k] || k)}</td><td class="n">${fnE[k] || 0}</td><td class="n">${fnM[k] || 0}</td></tr>`).join('')}</table>
    <p class="note">הקו בשפה הוא הופעה שלא קודדה, בצבע תפקיד השיח אצל ווקסמן (או מילות המפתח, כשזה הצבע שנבחר). קו מקווקו בהיר בין נקודות: מקבילה (דמיון טקסט, שלנו). איקס: הקשת עצמה היא קושיה אל בת הקול. טבעת צהובה: הקשת היא שאלה אליה. קושיה אינה דחייה (D29).</p>
    <h2>כל האירועים המקודדים</h2>
    <ul class="ev">${E.map((x) => `<li><a href="index.html#s=${x.scene}&m=dispute">${esc(x.masechet_he)} ${esc(x.daf)}</a> · ${x.batKolIs === 'agent' ? 'בת קול ← ' + esc(x.counterpart) : esc(x.counterpart) + ' ← בת קול'}<br><span class="s">${esc(ROLE_LABELS[x.predicate] || x.predicate)} · ${esc(x.drRole_he || 'אין תפקיד')}</span> ${esc(x.cue)}</li>`).join('')}</ul>
    <h2>הופעות שלא קודדו</h2>
    <ul class="ev">${M.map((x) => `<li><b>${esc(x.masechet_he)} ${esc(x.daf)}</b>${x.inSceneWindow ? ` <a class="s" href="index.html#s=${encodeURIComponent(x.inSceneWindow)}">בתוך סצנה, בלי קשת</a>` : ''} <span class="s">${esc(x.drRole_he || 'אין תפקיד')} · ${esc(x.function_he)}${x.parallelGroup ? ' · ' + x.parallelGroup : ''}</span><br>${esc(x.text)}</li>`).join('')}</ul>
    <p class="note">${esc(ent.sources.coded)} ${esc(ent.sources.mentions)} שלנו: ${esc(ent.sources.ours)}</p>
    ${decisions ? `<h2>יומן ההחלטות</h2><p>${esc(decisions.principle)}</p><ul class="ev">${decisions.decisions.map((d) => `<li${d.superseded ? ' class="old"' : ''}><b>${d.id}</b>${d.superseded ? ` <span class="s">בוטלה, הוחלפה ב־${esc(d.superseded.by)}: ${esc(d.superseded.why)}</span><br>` : ' '}${esc(d.what)}<br><span class="s">למה: ${esc(d.why)} · נשמר: ${esc(d.keeps)} · <bdi>${esc(d.code)}</bdi></span></li>`).join('')}</ul><p class="dl"><a href="data/decisions.json">decisions.json</a></p>` : ''}`;
}

geo = layout(); draw(); renderSide();
window.__ent = { ent, items };
