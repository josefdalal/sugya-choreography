// A closed vocabulary of six motions (D33). The motion of an edge follows from its predicate alone,
// through the table in data/vocab/vocab.json; nothing here knows which sugya it is staging.
// Positions are fractions of the board radius, centre at the origin, x to the right, y down.
import { samplePath, polar, add, sub, mul, norm, perp, dist, len } from './geometry.js';

export const BALL = 0.0625;              // 150 mm ball on a board of 1200 mm radius
const TOUCH = BALL * 2 + 0.012;          // two balls that all but touch
const CLEAR = BALL * 2 + 0.004;          // no passing ball comes nearer than this
const GAP = 0.3;                         // where an address stops
const BESIDE = 0.3;                      // how far from the centre whoever ruled stands
const RIM = 0.82;
const SEATS = 0.7;                       // the circle everyone stands on when the whole sugya is staged
const SPEED = 0.3;                       // board radii per second, the same for every motion
const CENTRE = { x: 0, y: 0 };
// `plain` (D41, the printed look) draws the same acts with simpler ways: the same two always share one
// line, whoever pushes only touches, and whoever rules stops on a line already made. Off by default,
// so the pages that came before stage exactly as they did.
const VOICE = 'unnamed:בת קול';
const SLOTS = [[0, 0.8], [-0.62, 0.56], [0.62, 0.56], [-0.62, -0.56], [0.62, -0.56], [-0.32, 0.76], [0.32, 0.76], [-0.36, -0.76], [0.36, -0.76], [-0.84, 0], [0.84, 0]];

// ---------- the table: longest prefix wins, null when the vocabulary has no motion for it
export function motionOf(predicate, vocab) {
  const parts = predicate.split('.');
  while (parts.length) {
    const key = parts.join('.');
    if (vocab.none.predicates.includes(key)) return null;
    const m = vocab.motions.find((x) => x.predicates.includes(key));
    if (m) return m.id;
    parts.pop();
  }
  return null;
}

// ---------- who stands on the board, which edges are staged, and what stays outside
export function stage(scene, vocab, { plain = false, all = false, ball = BALL } = {}) {
  const edges = [];
  const extra = [...(vocab.additions[scene.id] || [])];
  // one Bat Kol, however the coding spells her (chullin.87a has her without the "unnamed:" mark)
  const id = (x) => (x === 'בת קול' ? VOICE : x);
  const own = (a) => ({ ...a, by: 'אנחנו', index: null, segmentIds: [a.segment] });
  for (const e of scene.waxman.edges) {
    edges.push({ ...e, agent: id(e.agent), patient: id(e.patient), by: 'ווקסמן', line: e.certainty === 'explicit' ? 'explicit' : 'interpretation', note: '' });
    for (const a of extra) if (a.after === e.index) edges.push(own(a));
  }
  const segs = scene.waxman.segments.map((s) => s.id);
  const segOf = (e) => e.segmentIds.filter((s) => segs.includes(s)).pop();
  if (all) return everyone(edges, segs, segOf, scene, vocab, ball);
  const on = new Set([VOICE]);
  const meets = edges.filter((e) => e.agent === VOICE || e.patient === VOICE);
  for (const e of meets) { on.add(e.agent); on.add(e.patient); }
  const near = new Set(on);
  const against = (e) => ['circle', 'touch', 'push'].includes(motionOf(e.predicate, vocab));
  const last = Math.max(...meets.map((e) => segs.indexOf(segOf(e))));
  const inside = (e) => segs.indexOf(segOf(e)) <= last;
  for (const e of edges) if (against(e) && inside(e)) {
    if (near.has(e.agent) && e.agent !== VOICE) on.add(e.patient);
    if (near.has(e.patient) && e.patient !== VOICE) on.add(e.agent);
  }
  const acts = [], off = [];
  for (const e of edges) {
    const motion = motionOf(e.predicate, vocab);
    const why = !on.has(e.agent) || !on.has(e.patient) ? 'voice' : !inside(e) ? 'window' : e.agent === e.patient ? 'self' : !motion ? 'motion' : null;
    if (why) off.push({ ...e, why });
    else acts.push({ ...e, motion, segment: segOf(e) });
  }
  return { voices: seat(on, acts, scene, plain), acts, off, segments: segs.slice(0, last + 1) };
}

// The whole sugya (D42): everyone the coding names is on the board, and every edge between two of them is
// staged. People stand on one circle, so a straight line between any two passes nobody; a cited text is a
// dot on the rim beside whoever cites it first.
function everyone(edges, segs, segOf, scene, vocab, ball) {
  const texts = new Set(scene.voices.filter((v) => v.type === 'text').flatMap((v) => [v.id, v.name]));
  const isText = (id) => id.startsWith('text:') || texts.has(id);
  const acts = [], off = [];
  for (const e of edges) {
    const motion = motionOf(e.predicate, vocab), why = e.agent === e.patient ? 'self' : !motion ? 'motion' : null;
    if (why) off.push({ ...e, why }); else acts.push({ ...e, motion, segment: segOf(e) });
  }
  const ids = [...new Set([VOICE, ...edges.flatMap((e) => [e.agent, e.patient])])];
  const people = ids.filter((id) => !isText(id)), n = people.length;
  const between = {};
  for (const a of acts) if (!isText(a.agent) && !isText(a.patient)) {
    const k = [people.indexOf(a.agent), people.indexOf(a.patient)].sort((x, y) => x - y).join();
    between[k] = { ends: k.split(',').map(Number), rivals: between[k]?.rivals || a.motion === 'circle' };
  }
  const pairs = Object.values(between);
  // whoever is enclosed gets room on both sides for the other to pass around; the rest share what is left
  const enclosed = [...new Set(acts.filter((a) => a.motion === 'enclose').map((a) => people.indexOf(a.patient)))].filter((i) => i >= 0);
  const seats = (order) => {
    const held = new Set(enclosed.map((i) => order[i]));
    const wide = Array.from({ length: n }, (_, k) => held.has(k) || held.has((k + 1) % n));
    const even = (Math.PI * 2) / n, need = 0.85, w = wide.filter(Boolean).length;
    const rest = w && w < n && even < need ? Math.max(0.43, (Math.PI * 2 - w * need) / (n - w)) : even;
    let at = -Math.PI / 2;
    return wide.map((x) => { const a = at; at += rest === even ? even : x ? (Math.PI * 2 - rest * (n - w)) / w : rest; return a; });
  };
  // A ball on its way to another passes nobody at arm's length: two balls that brush read as an act (D50).
  const lanes = [...new Map(acts.filter((a) => a.motion !== 'circle' && !isText(a.agent) && !isText(a.patient)).map((a) => [`${a.agent}|${a.patient}`, [people.indexOf(a.agent), people.indexOf(a.patient)]])).values()];
  const brushes = (order) => {
    const angles = seats(order), p = people.map((_, i) => polar(i ? SEATS : RIM, angles[order[i]]));
    let c = 0;
    for (const [i, j] of lanes) {
      const d = sub(p[j], p[i]), l = len(d);
      for (let k = 0; k < n; k++) if (k !== i && k !== j) {
        const u = Math.max(0, Math.min(1, ((p[k].x - p[i].x) * d.x + (p[k].y - p[i].y) * d.y) / (l * l)));
        c += Math.max(0, ball * 2 + 0.03 - dist(p[k], add(p[i], mul(d, u)))) * 60;
      }
    }
    return c;
  };
  // order[i] is the seat of person i; Bat Kol keeps the first. Nobody brushed on the way, fewest crossings,
  // rivals face to face, whoever meets Bat Kol across the board from her, and lines long enough to be seen.
  const cost = (order) => {
    const ends = pairs.map((p) => p.ends.map((i) => order[i]).sort((x, y) => x - y));
    let c = brushes(order);
    ends.forEach(([a, b], i) => {
      const apart = Math.min(b - a, n - b + a);
      if (pairs[i].rivals) c += 1.5 * (Math.floor(n / 2) - apart);
      if (apart === 1 && n > 3) c += 0.8;
      if (pairs[i].ends[0] === 0) c += 1.2 * (Math.floor(n / 2) - apart);
      for (const [x, y] of ends.slice(i + 1)) if ((a < x && x < b && b < y) || (x < a && a < y && y < b)) c += 1;
    });
    return c;
  };
  let best = null;
  for (let turn = 0; turn < Math.max(1, n - 1); turn++) {
    const order = people.map((_, i) => (i ? 1 + ((i - 1 + turn) % (n - 1)) : 0));
    let c = cost(order);
    for (let again = true; again;) {
      again = false;
      for (let i = 1; i < n; i++) for (let j = i + 1; j < n; j++) {
        [order[i], order[j]] = [order[j], order[i]];
        const k = cost(order);
        if (k < c - 1e-9) { c = k; again = true; } else [order[i], order[j]] = [order[j], order[i]];
      }
    }
    if (!best || c < best.c - 1e-9) best = { c, order };
  }
  const angles = seats(best.order), angle = (i) => angles[best.order[i]];
  const home = Object.fromEntries(people.map((id, i) => [id, polar(i ? SEATS : RIM, angle(i))]));
  const cited = {};
  for (const id of ids.filter(isText)) {
    const near = (t) => acts.filter((x) => x.patient === t || x.agent === t).map((x) => (x.agent === t ? x.patient : x.agent));
    const by = near(id).find((x) => home[x]) || near(id).flatMap(near).find((x) => home[x]); // a text cited only by a text
    if (by) (cited[by] ||= []).push(id);
  }
  for (const [by, list] of Object.entries(cited)) {
    const a0 = angle(people.indexOf(by)), step = Math.min(0.17, (Math.PI * 1.7) / n / list.length);
    list.forEach((id, i) => {
      // Bat Kol stands at the rim herself, so her texts go to her sides
      const turn = by === VOICE ? (i % 2 ? -1 : 1) * (0.27 + (i >> 1) * 0.13) : (i - (list.length - 1) / 2) * step;
      home[id] = polar(0.93, a0 + turn);
    });
  }
  const name = (id) => (id === VOICE ? 'בת קול' : id.startsWith('stam:') ? 'סתמא' : scene.voices.find((v) => v.name === id || v.id === id)?.name || id);
  return { all: true, acts, off, segments: segs, voices: ids.filter((id) => home[id]).map((id) => ({ id, name: name(id), home: home[id], light: id === VOICE, text: isText(id) })) };
}

// Bat Kol comes from above. The first two who dispute face each other, the side it rules for (or
// the first named) on the right. Everyone else is seated from the bottom, in order of appearance.
function seat(on, acts, scene, plain) {
  const home = { [VOICE]: { x: 0, y: -RIM } };
  const pair = acts.find((a) => a.motion === 'circle' && a.agent !== VOICE && a.patient !== VOICE);
  if (pair) {
    const ruled = acts.find((a) => a.motion === 'raise' && a.agent === VOICE)?.patient;
    const right = ruled === pair.patient ? pair.patient : pair.agent;
    home[right] = { x: 0.5, y: 0 };
    home[right === pair.agent ? pair.patient : pair.agent] = { x: -0.5, y: 0 };
  }
  const left = [...on].filter((id) => !home[id]).length;
  const sides = SLOTS.slice(1, 3).reverse();
  const free = plain && left > 1 ? [...sides, ...SLOTS.filter((s) => !SLOTS.slice(1, 3).includes(s))] : [...SLOTS];
  for (const id of new Set([...acts.flatMap((a) => [a.agent, a.patient]), ...on])) {
    if (home[id]) continue;
    const s = free.shift();
    if (s) home[id] = { x: s[0], y: s[1] };
  }
  const name = (id) => (id === VOICE ? 'בת קול' : id.startsWith('stam:') ? 'סתמא' : scene.voices.find((v) => v.name === id || v.id === id)?.name || id);
  return [...on].filter((id) => home[id]).map((id) => ({ id, name: name(id), home: home[id], light: id === VOICE }));
}

// ---------- the timeline
const strip = (x) => (x || '').replace(/[\u0591-\u05C7]/g, '').replace(/[^\u05D0-\u05EA ]/g, ' ').replace(/\s+/g, ' ').trim();
const length = (pts) => pts.reduce((s, p, i) => (i ? s + dist(p, pts[i - 1]) : 0), 0);

export function compile(staged, texts = {}, { audio = null, plain = false, ball = 0 } = {}) {
  const home = Object.fromEntries(staged.voices.map((v) => [v.id, v.home]));
  const place = { ...home };              // where a voice returns to after it acts
  const pos = { ...home };
  const text = new Set(staged.voices.filter((v) => v.text).map((v) => v.id));
  const raised = {};                      // whoever ruled -> whom it raised
  const used = {};                        // how many times a line between the same two was taken
  const rounds = {};                      // each pair that disputes has a circle of its own, when all are staged
  const ways = {};                        // the lines each voice has made, to stop on
  const moves = [], steps = [], segments = [], blocked = [];
  let t = 1.2, seg = null, at = 0;

  // everyone on one circle: a straight line passes nobody, until someone is raised to the centre
  const raisedAny = () => Object.keys(raised).length > 0;
  // A way from a to b that keeps clear of everyone who stands still. A repeated act takes a lane
  // of its own, so that two acts never hide in one groove.
  const route = (a, b, moving, lane = 0) => {
    if (staged.all && !raisedAny()) return samplePath([a, b], false, 90);
    const others = Object.keys(pos).filter((id) => !moving.includes(id) && !text.has(id)).map((id) => pos[id]);
    const n = perp(norm(sub(b, a))), first = (lane % 2 ? 1 : -1) * Math.ceil(lane / 2) * 0.16;
    const bends = [first, ...[0, 0.16, -0.16, 0.3, -0.3, 0.45, -0.45, 0.6, -0.6].map((k) => first + k)];
    let best = null;
    for (const k of bends) {
      const mid = add(mul(add(a, b), 0.5), mul(n, k));
      const pts = k ? samplePath([a, mid, b], true, 90) : samplePath([a, b], false, 90);
      if (pts.some((p) => len(p) > 1 - BALL)) continue;
      const room = Math.min(9, ...others.flatMap((o) => pts.map((p) => dist(p, o))));
      if (room >= CLEAR) return pts;
      if (!best || room > best.room) best = { pts, room };
    }
    blocked.push({ step: steps.length, room: best?.room ?? 0 });
    return best?.pts || samplePath([a, b], false, 90);
  };

  for (const [k, s] of staged.acts.entries()) {
    const { agent: S, patient: T } = s;
    if (!pos[S] || !pos[T]) { blocked.push({ step: k, room: 0 }); continue; }
    if (audio && s.segment !== seg?.id) {
      if (seg) t = Math.max(t, seg.t0 + seg.dur + 0.5);
      const from = seg ? staged.segments.indexOf(seg.id) + 1 : staged.segments.indexOf(s.segment);
      for (const id of staged.segments.slice(from, staged.segments.indexOf(s.segment) + 1)) {
        if (seg) t = Math.max(t, seg.t0 + seg.dur + 0.5);
        seg = { id, t0: t, dur: audio[id] || 0 }; segments.push(seg); at = 0;
      }
    }
    if (audio && seg) {
      const text = strip(texts[seg.id]), words = strip(s.cueHe).split(' ');
      let i = -1;
      for (let n = words.length; n && i < 0; n--) i = text.indexOf(words.slice(0, n).join(' '), at);
      if (i >= 0) { at = i; t = Math.max(t, seg.t0 + (i / text.length) * seg.dur); }
    }
    const t0 = t, key = `${s.motion}|${S}|${T}`, lane = used[key] = plain ? 0 : (used[key] ?? -1) + 1;
    const go = (who, pts, start, opts = {}) => {
      const dur = opts.dur ?? Math.max(0.6, length(pts) / SPEED);
      moves.push({ who, pts, t0: start, t1: start + dur, step: k, line: opts.quiet ? null : s.line, ...(opts.slide && { slide: true }) });
      pos[who] = pts[pts.length - 1];
      return start + dur;
    };
    // back to one's place: in the same groove when the act began there
    const back = (who, way, start) => {
      const same = dist(way[0], place[who]) < 1e-6;
      return go(who, same ? [...way].reverse() : route(pos[who], place[who], [who]), start, { quiet: same });
    };
    const towards = (gap) => {
      const near = route(pos[S], pos[T], [S, T], lane);
      const cut = near.findIndex((p) => dist(p, pos[T]) <= gap);
      return cut > 0 ? [...near.slice(0, cut), add(pos[T], mul(norm(sub(near[cut - 1], pos[T])), gap))] : near.slice(0, 2);
    };

    if (s.motion === 'circle') {
      const spin = (id, r) => {
        const a = Math.atan2(pos[id].y, pos[id].x), r0 = len(pos[id]);
        if (staged.all) {
          const way = samplePath([pos[id], polar(r, a)], false, 12);
          return [...way, ...Array.from({ length: 121 }, (_, i) => polar(r, a - (i / 120) * Math.PI * 2)), ...[...way].reverse()];
        }
        return Array.from({ length: 121 }, (_, i) => {
          const u = i / 120, w = Math.min(1, Math.min(u, 1 - u) / 0.12);
          return polar(r0 + (r - r0) * w * w * (3 - 2 * w), a - u * Math.PI * 2);
        });
      };
      const others = Object.keys(pos).filter((id) => id !== S && id !== T && !text.has(id)).map((id) => pos[id]);
      let best = null;
      const pairKey = [S, T].sort().join('|');
      if (!(pairKey in rounds)) rounds[pairKey] = Object.keys(rounds).length;
      for (const r of staged.all ? [Math.max(0.2, 0.42 - 0.11 * rounds[pairKey])] : [0.5, 0.42, 0.34, 0.62, 0.72]) {
        const A = spin(S, r), B = spin(T, r);
        const room = Math.min(...A.map((p, i) => Math.min(dist(p, B[i]), ...others.map((o) => Math.min(dist(p, o), dist(B[i], o))))));
        if (!best || room > best.room + 1e-9) best = { A, B, room };
        if (room >= CLEAR) { best = { A, B, room }; break; }
      }
      if (best.room < CLEAR) blocked.push({ step: k, room: best.room });
      const dur = Math.max(length(best.A), length(best.B)) / SPEED / 1.6;
      go(T, best.B, t, { dur }); t = go(S, best.A, t, { dur });
    } else if (s.motion === 'approach' || s.motion === 'touch') {
      const way = towards(s.motion === 'touch' ? TOUCH : text.has(T) ? 0.02 : staged.all ? Math.max(0.19, Math.min(0.24, dist(pos[S], pos[T]) * 0.45)) : GAP);
      t = back(S, way, go(S, way, t) + 0.5);
    } else if (s.motion === 'enclose') {
      const r = ball ? ball + 0.035 : 0.17, way = towards(r), a = Math.atan2(pos[T].y - way.at(-1).y, pos[T].x - way.at(-1).x) + Math.PI;
      const ring = Array.from({ length: 91 }, (_, i) => add(pos[T], polar(r, a - (i / 90) * Math.PI * 2)));
      const others = Object.keys(pos).filter((id) => id !== S && id !== T).map((id) => pos[id]);
      const room = Math.min(9, ...others.flatMap((o) => ring.map((p) => dist(p, o))));
      if (room < CLEAR) blocked.push({ step: k, room });
      t = go(S, ring, go(S, way, t));
      t = back(S, way, t);
    } else if (s.motion === 'raise') {
      const before = Object.keys(place).find((id) => id !== T && dist(place[id], CENTRE) < 1e-6);
      if (before) { place[before] = home[before]; t = go(before, route(pos[before], home[before], [before]), t, { quiet: true }); }
      // stands on its own side of the centre, or on the nearest free one
      const a0 = Math.atan2(pos[S].y, pos[S].x), others = Object.keys(pos).filter((id) => id !== S && id !== T).map((id) => pos[id]);
      const made = plain && (ways[S] || []).filter((w) => dist(w[0], pos[S]) < 1e-6).map((w) => w.find((p) => len(p) <= BESIDE))
        .find((p) => p && others.every((o) => dist(o, p) >= CLEAR));
      const spot = made || [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2].map((d) => polar(BESIDE, a0 + d)).find((p) => others.every((o) => dist(o, p) >= CLEAR));
      const up = route(pos[T], CENTRE, [S, T]);
      const end = go(T, up, t);
      place[T] = pos[T] = CENTRE;
      place[S] = spot || polar(BESIDE, a0);
      t = go(S, route(pos[S], place[S], [S]), end + 0.2);
      raised[S] = T;
    } else if (s.motion === 'push') {
      const centred = len(pos[T]) < 1e-6;
      const out = norm(centred ? home[T] : pos[T]);
      const hit = sub(pos[T], mul(out, TOUCH)), rim = mul(out, RIM);
      const way = plain ? towards(TOUCH) : route(pos[S], hit, [S], lane);
      (ways[S] ||= []).push(way);
      t = go(S, way, t);
      const from = pos[T], n = 60, slide = (a, b) => Array.from({ length: n + 1 }, (_, i) => add(a, mul(sub(b, a), i / n)));
      if (dist(from, rim) > 0.02) {
        const dur = Math.max(0.8, dist(from, rim) / SPEED);
        if (!plain) go(S, slide(hit, sub(rim, mul(out, TOUCH))), t, { dur, quiet: true });
        t = go(T, slide(from, rim), t, { dur, slide: plain });
      }
      place[T] = home[T];
      const x = raised[T];
      if (x && dist(place[x], CENTRE) < 1e-6) { place[x] = home[x]; t = go(x, route(pos[x], home[x], [x]), t + 0.2, { quiet: true }); }
      delete raised[T];
      // the way back runs over the push and then along the way that was made
      const same = dist(way[0], place[S]) < 1e-6;
      t = go(S, same ? [...(plain ? [] : slide(pos[S], hit)), ...[...way].reverse()] : route(pos[S], place[S], [S]), t + 0.4, { quiet: same });
    }
    steps.push({ ...s, id: k, who: [S, T], t0, t1: t });
    t += 0.7;
  }
  if (seg) t = Math.max(t, seg.t0 + seg.dur);
  return { moves, steps, segments, home, blocked, duration: t + 1.5 };
}
