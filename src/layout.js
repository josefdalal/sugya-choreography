// Three readings of the board: what a ball's place means.
// Each returns home positions (where a voice stands), parking spots on the rim,
// and guides to draw under the balls. Terms follow the seminar paper
// ("מעץ גנאולוגי למרחב ידע", Yosef Dalal, HIT 2026).
import { polar } from './geometry.js';
import { forceSimulation, forceLink, forceManyBody, forceCollide, forceRadial } from './vendor/d3-force.js';
import { chronoIndex } from './scene.js';

export const MODES = {
  time: {
    title: 'זמן: טבעות הגזע',
    text: [
      'הלוח הוא חתך של גזע. במרכז הדור המוקדם ביותר, וכל טבעת החוצה היא דור מאוחר יותר. הסתמא, שכבת העריכה, יושב בטבעת מאוחרת. קולות שאין להם דור בנתונים של ווקסמן יושבים בטבעת החיצונית, והמקורות הכתובים עומדים על השפה.',
      'קו בתוך אותה טבעת הוא מסירה אופקית, בין עמיתים. קו בין טבעות סמוכות הוא מסירה אנכית, מרב לתלמיד. קו שמדלג על טבעות הוא מסירה אלכסונית: קשר עם מי שלא נפגש מעולם, דרך טקסט.',
    ],
    cite: 'קוואלי ספורצה ופלדמן, כפי שהותאם בסמינר, פרק ב; "טבעת אחת בגזע", סיכום.',
  },
  network: {
    title: 'רשת: מערכת הכוחות של ווקסמן',
    text: [
      'כאן המיקום מחושב במערכת הכוחות של ה־Sage graph בגריסולוגיה, עם הפרמטרים שלו: כל חכם נמשך בחוזקה לפס הדור שלו, כל קשר בסוגיה מושך את שני צדדיו זה לזה, כל החכמים דוחים זה את זה, ושני כדורים לא חופפים.',
      'אצלו פסי הדורות אופקיים. כאן הם הופכים לטבעות, ולכן הזמן קובע את המרחק מהמרכז והיחסים קובעים את הזווית: מי שקשור זה לזה מתקבץ לאותו צד של הלוח, גם כשהם בדורות שונים.',
    ],
    cite: 'Girsology, Sage graph · sugya (d3-force: link 130/0.2, charge −420, collide 49, generation 0.98); ווקסמן 2021; הסמינר, פרק ב.',
  },
  dispute: {
    title: 'מחלוקת: הכרעה עם שימור',
    text: [
      'המחלוקת עצמה הופכת לישות: נקודה במרכז הלוח, ושני הצדדים כקטבים משני צדיה.',
      'הכרעה אינה קשר בין שני אנשים אלא קשר אל המחלוקת. לכן קו ההכרעה לא פוגש את הצד שזכה אלא את נקודת המחלוקת: קשר מסדר גבוה, שקצהו הוא קשר אחר. הצד שזכה עולה אל המחלוקת, והצד שלא התקבל נשאר בקוטב שלו, בגודלו המלא ועם העקבות שלו. הכרעה שנדחתה נשארת על הלוח כקו מנוקד עם איקס, והצד שעלה חוזר לקוטב.',
      'מי שמוסרים את המחלוקת עומדים מעליה, והסתמא ששואל עליה עומד מתחתיה, מחוץ לציר.',
    ],
    cite: 'Higher Order Relation והכרעה עם שימור, הסמינר, פרק ב; פרק ה.',
  },
};

const ringLabel = (v) => v.era === 'stam' ? 'סתמא'
  : v.genUnknown ? 'דור לא ידוע'
  : (v.era === 'tanna' || v.era === 'amora') && v.generation ? (v.era === 'tanna' ? 'תנאים' : 'אמוראים') + `, דור ${v.generation}`
  : 'ללא דור בנתונים';

const isFree = (v) => v.kind !== 'text';
// Ring order: the generation placed by D27. A tanna or amora whose generation no source gives has
// its own ring 'דור לא ידוע', after the known generations (D28); voices with no generation at all
// share the ring 'ללא דור בנתונים' (D16).
const UNKNOWN_GEN = 17, NO_GEN = 20;
const ringOf = (v) => (v.era === 'stam' ? 99 : v.genUnknown ? UNKNOWN_GEN : chronoIndex(v) ?? NO_GEN);

// Written sources: fixed anchors along the lower rim, in every mode.
function placeTexts(scene, R, homes, parks) {
  const texts = scene.voices.filter((v) => v.kind === 'text');
  texts.forEach((v, i) => {
    const ang = Math.PI / 2 + (i - (texts.length - 1) / 2) * 0.32;
    homes[v.id] = parks[v.id] = polar(R * 0.95, ang);
  });
}

function parkFor(p, R) {
  const l = Math.hypot(p.x, p.y);
  const ang = l < 1 ? Math.PI / 2 + 0.25 : Math.atan2(p.y, p.x);
  return polar(R * 0.86, ang);
}

// ---- time: concentric rings by generation, earliest at the centre
function timeLayout(scene, R) {
  const homes = {}, parks = {}, guides = [];
  placeTexts(scene, R, homes, parks);
  const free = scene.voices.filter(isFree);
  const rings = [...new Set(free.map(ringOf))].sort((a, b) => a - b);
  const radius = (k) => R * (0.12 + (0.66 * (k + 0.5)) / rings.length);
  rings.forEach((g, k) => {
    const members = free.filter((v) => ringOf(v) === g).sort((a, b) => a.id.localeCompare(b.id));
    const r = members.length === 1 && k === 0 ? R * 0.08 : radius(k);
    members.forEach((v, i) => {
      const ang = -Math.PI / 2 + (i / members.length) * Math.PI * 2 + k * 0.9;
      homes[v.id] = polar(r, ang);
    });
    const sample = members[0];
    const label = ringLabel(sample);
    guides.push({ type: 'ring', r: radius(k), label });
  });
  for (const v of scene.voices) parks[v.id] ??= parkFor(homes[v.id], R);
  return { homes, parks, guides };
}

// ---- network: Waxman's own force model from the Girsology sage graph, bent onto the circle.
// His sugya graph (d3-force): link distance 130 / strength 0.2, charge -420, collide 49,
// a "generation" force pinning each sage to its generation band (strength 0.98, ±38px),
// alphaDecay 0.035. Here the bands become rings, so forceY becomes forceRadial.
function networkLayout(scene, R, radii) {
  const homes = {}, parks = {}, guides = [];
  placeTexts(scene, R, homes, parks);
  const s = R / 480; // his canvas is centred at x=480 px
  const free = scene.voices.filter((v) => v.kind !== 'text');
  const rings = [...new Set(free.map(ringOf))].sort((a, b) => a - b);
  const ringR = (k) => R * (0.12 + (0.66 * (k + 0.5)) / rings.length);
  const nodes = free.map((v, o) => {
    const k = rings.indexOf(ringOf(v)), r = ringR(k);
    const p = polar(r, 2.399 * o); // golden-angle seeding, as in his code
    return { id: v.id, x: p.x, y: p.y, homeR: r, rad: radii[v.id] || 30 };
  });
  rings.forEach((g, k) => {
    const v = free.find((x) => ringOf(x) === g);
    const label = ringLabel(v);
    guides.push({ type: 'ring', r: ringR(k), label });
  });
  const ids = new Set(nodes.map((n) => n.id));
  const seen = new Set(), links = [];
  for (const b of scene.beats) for (const to of b.to || []) {
    const key = [b.speaker, to].sort().join('|');
    if (ids.has(b.speaker) && ids.has(to) && b.speaker !== to && !seen.has(key)) { seen.add(key); links.push({ source: b.speaker, target: to }); }
  }
  const sim = forceSimulation(nodes)
    .force('link', forceLink(links).id((d) => d.id).distance(130 * s).strength(0.2))
    .force('charge', forceManyBody().strength(-420 * s))
    .force('collide', forceCollide((d) => Math.max(d.rad + 10, 49 * s * 0.6)).iterations(2))
    .force('generation', forceRadial((d) => d.homeR).strength(0.98))
    .alphaDecay(0.035)
    .stop();
  for (let i = 0; i < 300; i++) {
    sim.tick();
    for (const n of nodes) { // his band clamp: stay within ±38px of the band
      const l = Math.hypot(n.x, n.y) || 1, lo = n.homeR - 38 * s, hi = n.homeR + 38 * s;
      const c = Math.max(lo, Math.min(hi, l));
      n.x *= c / l; n.y *= c / l;
    }
  }
  for (const n of nodes) homes[n.id] = { x: n.x, y: n.y };
  for (const v of scene.voices) parks[v.id] ??= parkFor(homes[v.id], R);
  return { homes, parks, guides };
}

// ---- dispute: the dispute is an entity at the centre, its sides are poles
function disputeLayout(scene, R) {
  const homes = {}, parks = {}, guides = [];
  placeTexts(scene, R, homes, parks);
  const d = scene.beats.find((b) => b.role === 'align.disputes_with' && b.to?.length);
  if (!d) return timeLayout(scene, R);
  const [A, B] = [d.speaker, d.to[0]];
  const ruled = scene.beats.find((b) => b.role === 'align.rules_like' && [A, B].includes(b.to?.[0]));
  homes[A] = { x: R * 0.5, y: 0 };   // right side (reads first in Hebrew)
  homes[B] = { x: -R * 0.5, y: 0 };
  guides.push({ type: 'axis', a: homes[A], b: homes[B] });
  guides.push({ type: 'dispute', p: { x: 0, y: 0 }, label: 'המחלוקת' });
  // who touches the dispute from outside: transmitters above, the anonymous Gemara below,
  // others beside the pole they are linked with most
  const above = [], below = [];
  const pull = {};
  // whoever rules on the dispute (align.rules_like in Waxman's edges) stands above it
  const rulers = new Set(scene.beats.filter((b) => b.role === 'align.rules_like' && [A, B].includes(b.to?.[0])).map((b) => b.speaker));
  let k = 0;
  for (const b of scene.beats) {
    for (const to of b.to || []) {
      for (const [x, y] of [[b.speaker, to], [to, b.speaker]]) {
        if (x === A || x === B) continue;
        pull[x] ??= { [A]: 0, [B]: 0 };
        if (y === A || y === B) pull[x][y] += 1;
      }
    }
  }
  for (const v of scene.voices) {
    if (homes[v.id] || v.kind === 'text') continue;
    if (rulers.has(v.id)) { const j = k++; homes[v.id] = { x: (j % 2 ? 1 : -1) * Math.ceil(j / 2) * R * 0.3, y: -R * 0.72 }; continue; }
    if (v.era === 'stam') { below.push(v.id); continue; }
    const p = pull[v.id];
    if (p && (p[A] || p[B])) homes[v.id] = { x: (p[A] >= p[B] ? 1 : -1) * R * 0.5, y: R * 0.38 };
    else above.push(v.id);
  }
  above.forEach((id, i) => { homes[id] = { x: (i - (above.length - 1) / 2) * R * 0.32, y: -R * 0.42 }; });
  below.forEach((id, i) => { homes[id] = { x: (i - (below.length - 1) / 2) * R * 0.3, y: R * 0.62 }; });
  for (const v of scene.voices) parks[v.id] ??= parkFor(homes[v.id], R);
  return { homes, parks, guides, disputeCenter: { x: 0, y: 0 }, disputeSides: [A, B], ruledSide: ruled?.to?.[0] };
}

export function layout(scene, mode, radii) {
  const R = scene.board.radius_mm;
  if (mode === 'network') return networkLayout(scene, R, radii);
  if (mode === 'dispute') return disputeLayout(scene, R);
  return timeLayout(scene, R);
}
