// The Bat Kol pair (D31): one small motion grammar for both sugyot, so that a difference on the
// board comes only from a difference in the text. Positions are fractions of the board radius,
// centre at the origin, x to the right, y down. The side the voice rules for is always on the right.
import { samplePath, pointAt, easeInOut, polar, add, sub, mul, norm, perp, dist } from './geometry.js';

export const BALL = 0.0625;             // 150 mm ball on a board of 1200 mm radius
const TOUCH = BALL * 2 + 0.012;         // centre distance of two balls that all but touch
const CENTRE = { x: 0, y: 0 };
const BESIDE = { x: 0, y: -0.26 };      // where the voice stands after it has ruled
const OUT = { x: 0.6, y: -0.62 };       // where a rejected voice ends, on the rim
const P = (x, y) => ({ x, y });

// Each motion returns moves: {who, pts, from, to, line?, back?}. from/to are fractions of the step.
// back: the ball rolls back in a groove that is already there, so nothing new is drawn.
const MOTIONS = {
  // the two sides circle the dispute, each on its own side of it; one full circle per turn
  round({ who, turns }) {
    return who.map((id, i) => {
      const a0 = i ? Math.PI : 0, pts = [], N = 72 * turns;
      for (let k = 0; k <= N; k++) {
        const u = k / 72, turn = Math.min(turns - 1, Math.floor(u)), f = u - turn;
        const ease = (x) => easeInOut(Math.max(0, Math.min(1, x)));
        let r = 0.5 + 0.07 * turn;
        if (turn > 0) r -= 0.07 * (1 - ease(f / 0.12));
        if (turn === turns - 1) r += (0.5 - (0.5 + 0.07 * turn)) * ease((f - 0.88) / 0.12);
        pts.push(polar(r, a0 - u * Math.PI * 2));
      }
      return { who: id, pts, from: 0, to: 1, raw: true };
    });
  },
  // the voice goes around each side it speaks of, in one unbroken line, and leaves from above
  embrace({ who, pos }) {
    const [v, ...sides] = who, r = 0.17, pts = [pos[v]];
    sides.forEach((id, i) => {
      const c = pos[id], end = i < sides.length - 1 ? Math.PI / 2 : -Math.PI / 2;
      let a = tangentAngle(pts[pts.length - 1], c, r), stop = end;
      while (a - stop < Math.PI * 2 - 0.01) stop -= Math.PI * 2;
      for (let k = 0; k <= 90; k++) pts.push(add(c, polar(r, a + ((stop - a) * k) / 90)));
    });
    return [{ who: v, pts: samplePath(even(pts), false, 400), from: 0, to: 1, raw: true }];
  },
  // the side ruled for rises to the centre, the voice beside it
  rule({ who, pos }) {
    const [v, x] = who;
    return [
      { who: v, pts: [pos[v], BESIDE], from: 0, to: 0.7 },
      { who: x, pts: [pos[x], CENTRE], from: 0.25, to: 1 },
    ];
  },
  // comes near and stays at a distance
  ask({ who, pos }) { return [{ who: who[0], pts: [pos[who[0]], P(0, 0.4)], from: 0, to: 0.8 }]; },
  // from the centre to the other side and back in the same groove
  carry({ who, pos }) {
    const [x, y] = who, q = add(pos[y], P(TOUCH, 0));
    return [
      { who: x, pts: [pos[x], q], from: 0, to: 0.42 },
      { who: x, pts: [q, pos[x]], from: 0.56, to: 1, back: true },
    ];
  },
  // the voice closes a circle around its ruling and comes to rest where it stood
  settle({ who, pos }) {
    const pts = [];
    for (let k = 0; k <= 72; k++) pts.push(polar(-BESIDE.y, -Math.PI / 2 + (k / 72) * Math.PI * 2));
    return [{ who: who[0], pts, from: 0, to: 1, raw: true }];
  },
  // a sign: a run at the other side, stopped by a short step of the other side, and back
  sign({ who, pos, lane }) {
    const [x, y] = who, th = [0, 0.3, 0.75, 1.2][lane];
    const q = add(pos[y], polar(TOUCH, th));
    const go = samplePath([pos[x], P(0.02, 0.02 + lane * 0.12), q], true, 90);
    return [
      { who: x, pts: go, from: 0, to: 0.45, raw: true },
      { who: x, pts: [...go].reverse(), from: 0.5, to: 1, raw: true, back: true },
    ];
  },
  rebuke({ who, pos }) {
    const [j, x] = who, q = add(pos[x], polar(TOUCH + 0.03, 1.75));
    const go = samplePath([pos[j], P(0.34, 0.5), q], true, 90);
    return [
      { who: j, pts: go, from: 0, to: 0.5, raw: true },
      { who: j, pts: [...go].reverse(), from: 0.55, to: 1, raw: true, back: true },
    ];
  },
  // walks up to the voice until they touch
  confront({ who, pos }) {
    const [j, v] = who;
    return [{ who: j, pts: confrontPath(pos[j], pos[v]), from: 0, to: 1, raw: true }];
  },
  // pushes the voice out, in contact all the way; the side it had raised goes back to its pole
  expel({ who, pos, home }) {
    const [j, v, x] = who, d = mul(norm(sub(OUT, BESIDE)), TOUCH);
    const q = sub(OUT, d);
    const way = [...samplePath([q, pos[j]], false, 40), ...[...confrontPath(home[j], BESIDE)].reverse()];
    return [
      { who: v, pts: [pos[v], OUT], from: 0, to: 0.5 },
      { who: j, pts: [pos[j], q], from: 0, to: 0.5, line: null },
      { who: x, pts: [pos[x], home[x]], from: 0.2, to: 0.7, back: true },
      { who: j, pts: way, from: 0.55, to: 1, raw: true, back: true },
    ];
  },
  // a later speaker walks beside the line of the push and stands between the voice and the centre
  confirm({ who, pos }) {
    const [m, v] = who, d = norm(sub(OUT, BESIDE)), n = mul(perp(d), -0.075);
    const at = (k) => add(add(BESIDE, mul(d, k)), n);
    return [{ who: m, pts: [pos[m], P(-0.3, -0.46), P(0, -0.41), at(0.24), at(0.44), sub(pos[v], mul(d, TOUCH + 0.01))], from: 0, to: 1 }];
  },
  enter({ who, pos }) { return [{ who: who[0], pts: [pos[who[0]], CENTRE], from: 0, to: 0.9 }]; },
};

// Where a straight line from s meets the circle (c, r) as a tangent, for a ball that rounds it
// with a falling angle (down on the left, up on the right).
function tangentAngle(s, c, r) {
  const d = dist(s, c), base = Math.atan2(s.y - c.y, s.x - c.x), off = Math.acos(Math.min(1, r / d));
  return [base + off, base - off].find((a) => {
    const t = add(c, polar(r, a));
    return (t.x - s.x) * Math.sin(a) - (t.y - s.y) * Math.cos(a) > 0;
  }) ?? base;
}
const even = (pts) => pts.filter((p, i) => !i || dist(p, pts[i - 1]) > 1e-6);

function confrontPath(from, voice) {
  const d = mul(norm(sub(OUT, BESIDE)), TOUCH);
  return samplePath([from, P(-0.26, 0.42), P(-0.25, 0.05), sub(voice, d)], true, 90);
}

const strip = (x) => (x || '').replace(/[\u0591-\u05C7]/g, '').replace(/[^\u05D0-\u05EA ]/g, ' ').replace(/\s+/g, ' ').trim();

// Timeline of one sugya. With `audio` ({segment: seconds}) every step waits for its words in the
// recording; the silent and the narrated showing use the same timeline, so that they differ only
// in the words. With `stretch` ({phase: seconds}) each phase is fitted to a shared length, for the
// two boards side by side.
export function compilePair(scene, texts, { audio = null, stretch = null } = {}) {
  const home = Object.fromEntries(scene.voices.map((v) => [v.id, P(...v.home)]));
  const pos = { ...home };
  const own = {};
  for (const s of scene.steps) own[s.phase] = (own[s.phase] || 0) + s.dur + 0.6;
  const moves = [], steps = [], segments = [], phases = {};
  let t = 1.2, seg = null;
  const closeSeg = () => { if (seg) { t = Math.max(t, seg.t0 + seg.dur + 0.5); seg.t1 = t; seg = null; } };
  const openSeg = (id) => { seg = { id, t0: t, dur: audio[id] || 0 }; segments.push(seg); };
  const queue = [...scene.segments];
  for (const s of scene.steps) {
    const k = stretch ? stretch[s.phase] / own[s.phase] : 1;
    if (audio && s.segment !== seg?.id) {
      closeSeg();
      if (s.segment) { while (queue.length && queue[0] !== s.segment) queue.shift(); openSeg(queue.shift()); }
    }
    if (audio && seg) {
      const T = strip(texts[seg.id]), W = strip(s.words), i = T.indexOf(W);
      if (i < 0) throw new Error(`words not found in ${seg.id}: ${s.words}`);
      // the second mention of the same words belongs to the same moment, not to a later one
      t = Math.max(t, seg.t0 + (i / T.length) * seg.dur);
    }
    const D = s.dur * k;
    phases[s.phase] ??= { t0: t };
    for (const m of MOTIONS[s.motion]({ ...s, pos: { ...pos }, home })) {
      const pts = m.raw ? m.pts : samplePath(m.pts, true, 120);
      moves.push({ who: m.who, pts, t0: t + m.from * D, t1: t + m.to * D, step: s.id,
        line: m.back || m.line === null ? null : s.line });
      pos[m.who] = pts[pts.length - 1];
    }
    steps.push({ ...s, t0: t, t1: t + D });
    t += D + 0.6 * k;
    phases[s.phase].t1 = t;
  }
  closeSeg();
  return { moves, steps, segments, phases, home, duration: t + 1.5 };
}

// Shared phase lengths for the two boards: the longer of the two.
export function sharedPhases(scenes) {
  const out = {};
  for (const sc of scenes) {
    const own = {};
    for (const s of sc.steps) own[s.phase] = (own[s.phase] || 0) + s.dur + 0.6;
    for (const [k, v] of Object.entries(own)) out[k] = Math.max(out[k] || 0, v);
  }
  return out;
}

export function ballAt(tl, id, t) {
  let p = tl.home[id];
  for (const m of tl.moves) {
    if (m.who !== id || t < m.t0) continue;
    p = t >= m.t1 ? m.pts[m.pts.length - 1] : pointAt(m.pts, easeInOut((t - m.t0) / (m.t1 - m.t0)));
  }
  return p;
}

export const stepAt = (tl, t) => tl.steps.filter((s) => t >= s.t0).pop() || null;

// Closest any two balls come, for tests: {d, a, b, t}. Below 2*BALL they would overlap.
export function closest(tl, ids, dt = 0.05) {
  let best = { d: 9 };
  for (let t = 0; t <= tl.duration; t += dt) {
    const p = ids.map((id) => ballAt(tl, id, t));
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
      const d = dist(p[a], p[b]);
      if (d < best.d) best = { d, a: ids[a], b: ids[b], t };
    }
  }
  return best;
}
