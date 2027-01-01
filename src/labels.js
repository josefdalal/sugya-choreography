// Words on the board of an open scene (D45): a name on every ball, and on every line the kind of relation
// it stands for. Short nouns for the predicates of the legend; a family stands for the ones not listed.
const KINDS = {
  'transmit.cites_source': 'ציטוט', transmit: 'מסירה', inquire: 'שאלה', respond: 'מענה', 'respond.defends_position_of': 'הגנה', 'respond.concedes_to': 'הודאה',
  challenge: 'קושיה', 'challenge.contradicts': 'סתירה', 'challenge.rejects_proposal_of': 'דחייה', 'challenge.refutes': 'דחייה', interpret: 'פירוש',
  'align.disputes_with': 'מחלוקת', 'align.rules_like': 'הכרעה', 'align.agrees_with': 'הסכמה', align: 'עמדה',
  'social.praised': 'שבח', 'social.rebuked': 'נזיפה', 'social.said_to': 'אמירה', social: 'מעשה',
};
export const kindOf = (predicate) => KINDS[predicate] || KINDS[predicate.split('.')[0]] || '';
// two voices the coding names only in English
const HEBREW = { 'elder with myrtle bundles': 'ההוא סבא', 'the Roman government': 'המלכות' };
// the two anonymous voices are not one: the Gemara's editorial layer and the Mishna without a named speaker
const STAM = { 'stam:gemara': 'סתמא דגמרא', 'stam:mishna': 'סתם משנה' };

const pen = document.createElement('canvas').getContext('2d');
const width = (text, weight) => { pen.font = `${weight} 100px "Noto Sans Hebrew", sans-serif`; return pen.measureText(text).width / 100; };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// the name in up to three lines, as large as the ball allows
export function nameOn(name, r, id) {
  const words = (STAM[id] || HEBREW[name] || name).split(' ');
  let best = { size: 0 };
  const split = (from, lines) => {
    if (from === words.length) {
      const w = lines.map((l) => width(l, 500));
      let size = r * 0.42;
      for (; size > 0.01; size *= 0.97) {
        const ok = w.every((x, i) => {
          const y = (Math.abs(i - (lines.length - 1) / 2) + 0.42) * size * 1.12;
          return y < r * 0.9 && (x * size) / 2 <= Math.sqrt((r * 0.92) ** 2 - y * y);
        });
        if (ok) break;
      }
      // a title or a "son of" stays with the word after it where there is room
      const torn = lines.slice(0, -1).filter((l) => /(^| )(ר׳|רב|רבי|רבן|בן|בר|בר׳|בריה)$/.test(l)).length;
      if (size * 0.84 ** torn > (best.score || 0) * 1.02) best = { size, lines, score: size * 0.84 ** torn };
      return;
    }
    if (lines.length < 3) for (let to = from + 1; to <= words.length; to++) split(to, [...lines, words.slice(from, to).join(' ')]);
  };
  split(0, []);
  const { size, lines } = best;
  return lines.map((l, i) => `<text y="${((i - (lines.length - 1) / 2) * 1.12 + 0.34) * size}" font-size="${size}">${esc(l)}</text>`).join('');
}

// Where the kind can be written on a line: a straight enough stretch that no ball covers, as near the
// middle as the labels already placed allow. What is too short gets its word beside it.
export function placeKinds(groups, balls, texts, { ball, turn }) {
  const SIZE = 0.047, placed = [], out = [];
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const upright = (a) => { const s = ((((a + turn) % 180) + 180) % 180); return a + (s > 90 && s <= 180 && ((((a + turn) % 360) + 360) % 360) < 180 ? 180 : 0) + (s <= 90 && ((((a + turn) % 360) + 360) % 360) >= 180 ? 180 : 0); };
  // the best stretch of a line for a word, or nothing
  const along = (word, ways, sizes, clear) => {
    for (const size of sizes) {
      const w = width(word, 700) * size + 0.02;
      let found = null;
      for (const pts of ways) {
        const at = [0];
        for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + gap(pts[i], pts[i - 1]));
        const free = pts.map((p) => balls.every((b) => gap(p, b) > ball + 0.008) && clear(p));
        for (let i = 0; i < pts.length; i++) {
          let a = i, b = i;
          while (a > 0 && at[i] - at[a] < w / 2) a--;
          while (b < pts.length - 1 && at[b] - at[i] < w / 2) b++;
          if (at[i] - at[a] < w / 2 - 1e-9 || at[b] - at[i] < w / 2 - 1e-9) continue;
          if (!free.slice(a, b + 1).every(Boolean)) continue;
          const A = pts[a], B = pts[b], l = gap(A, B) || 1;
          const bend = Math.abs((B.x - A.x) * (A.y - pts[i].y) - (A.x - pts[i].x) * (B.y - A.y)) / l;
          if (bend > 0.012 || l < w * 0.9) continue;
          const near = crowd(pts[i], deg(A, B), w);
          if (near > 0.006) continue;
          const cost = near * 6 + Math.abs(at[i] / at.at(-1) - 0.5) * 0.3;
          if (!found || cost < found.cost) found = { cost, x: pts[i].x, y: pts[i].y, angle: deg(A, B), size, w, on: true };
        }
      }
      if (found) return found;
    }
    return null;
  };
  const deg = (A, B) => Math.atan2(B.y - A.y, B.x - A.x) * 180 / Math.PI;
  // how much a word here would run into the words already placed
  const row = (p, angle, w) => [-0.5, -0.25, 0, 0.25, 0.5].map((e) => ({ x: p.x + Math.cos(angle * Math.PI / 180) * w * e, y: p.y + Math.sin(angle * Math.PI / 180) * w * e }));
  const crowd = (p, angle, w) => {
    const mine = row(p, angle, w);
    return placed.reduce((s, q) => {
      if (gap(p, q) > (w + q.w) / 2 + 0.06) return s;
      const theirs = row(q, q.angle, q.w);
      return s + Math.max(0, 0.058 - Math.min(...mine.flatMap((a) => theirs.map((b) => gap(a, b)))));
    }, 0);
  };
  const put = (found, word, g, only) => { placed.push(found); out.push({ ...found, angle: upright(found.angle), word, g, only, also: [] }); };
  const dark = groups.filter((g) => g.voice).flatMap((g) => g.ways.flat()).filter((_, i) => i % 2 === 0);
  const SIZES = [SIZE, SIZE * 0.86, SIZE * 0.74];
  // long lines first: they have the least choice of a clear stretch
  const long = (g) => Math.max(...g.ways.map((p) => p.slice(1).reduce((s, q, i) => s + gap(q, p[i]), 0)));
  for (const g of [...groups].sort((a, b) => b.kinds.length - a.kinds.length)) {
    const word = g.kinds.join(' · ');
    if (!word) continue;
    if (g.cites && long(g) < 0.4) { // beyond the rim, once for all that one voice cites side by side
      const t = texts[g.cites], a0 = Math.atan2(t.y, t.x), r = 1.075;
      const size = SIZE * 0.9, w = width(word, 700) * size;
      // at its text, or a little along the rim where another word already stands there
      const spots = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5].map((k) => a0 + k * 0.07).map((a) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r, angle: a * 180 / Math.PI + 90 }));
      const spot = spots.find((p) => !crowd(p, p.angle, w)) || spots[0];
      const twin = out.find((o) => o.rim && o.word === word && gap(o, spots[0]) < 0.4);
      if (twin) twin.also.push(g); else put({ ...spot, size, w, rim: true }, word, g);
      continue;
    }
    const clear = (p) => g.voice || dark.every((q) => gap(p, q) > 0.062); // Bat Kol's lines run over the others
    const whole = along(word, g.ways, SIZES, clear);
    if (whole) { put(whole, word, g); continue; }
    for (const kind of g.kinds) { // each kind on a stretch of its own, and what is left beside the line
      const one = along(kind, g.ways, SIZES, clear);
      if (one) { put(one, kind, g, kind); continue; }
      const size = SIZE * 0.86, w = width(kind, 700) * size;
      let best = null;
      for (const pts of g.ways) for (let i = 2; i < pts.length - 2; i += 2) for (const side of [1, -1]) for (const far of [0.07, 0.1, 0.15, 0.2, 0.25]) {
        const A = pts[i - 2], B = pts[i + 2], l = gap(A, B) || 1, dx = (B.x - A.x) / l, dy = (B.y - A.y) / l;
        const p = { x: pts[i].x - dy * far * side, y: pts[i].y + dx * far * side };
        let hit = crowd(p, deg(A, B), w) * 20 + Math.max(0, Math.hypot(p.x, p.y) + w / 2 - 0.97) * 8 + far;
        if (!clear(p)) hit += 1;
        for (const e of [-0.5, -0.25, 0, 0.25, 0.5]) for (const b of balls) hit += Math.max(0, ball + 0.02 - gap(b, { x: p.x + dx * w * e, y: p.y + dy * w * e })) * 10;
        if (!best || hit < best.hit) best = { ...p, hit, angle: deg(A, B), size, w };
      }
      if (best) put(best, kind, g, kind);
    }
  }
  return out;
}
export const wordWidth = (word, size) => width(word, 700) * size + 0.02;
