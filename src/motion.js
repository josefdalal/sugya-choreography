// Motion grammar: discourse role -> motion template -> timed paths on the board.
import {
  add, sub, mul, norm, perp, lerp, len, dist, polar, clampToDisk, stopNear, bentMid,
  samplePath, pointAt, easeInOut,
} from './geometry.js';

export const TEMPLATES = {
  still: 'ללא תנועה',
  pulse: 'פעימה במקום',
  address: 'פנייה (התקרבות קלה וחזרה)',
  question: 'שאלה (התקרבות ועצירה במרחק)',
  lunge: 'קושיה (התקפה וחזרה)',
  retreat: 'דחייה (נגיעה והתרחקות)',
  transmit: 'מסירה (הליכה למקור וחזרה)',
  bring: 'הבאת ראיה (דרך המקור אל הנמען)',
  answer: 'מענה (התקרבות אל השואל)',
  ruling: 'הכרעה (הנמען עולה למרכז)',
  drift: 'סיפור (קשת סביב המרכז)',
  dispute: 'מחלוקת (סיבוב הדדי)',
  both: 'הכלה (שני הנמענים אל המרכז)',
  consensus: 'הסכמה (התכנסות צמודה במרכז)',
};

export const DEFAULT_GRAMMAR = {
  'align': 'address',
  'align.disputes_with': 'dispute',
  'align.rules_like': 'ruling',
  'challenge': 'lunge',
  'challenge.rejects_proposal_of': 'retreat',
  'inquire': 'question',
  'interpret': 'address',
  'respond': 'answer',
  'social': 'address',
  'social.rebuked': 'lunge',
  'transmit': 'transmit',
  'transmit.reports_variant_version': 'pulse',
};

// Longest prefix match: "challenge.refutes" falls back to "challenge".
export function resolveMotion(role, grammar) {
  const parts = role.split('.');
  while (parts.length) {
    const k = parts.join('.');
    if (grammar[k]) return grammar[k];
    parts.pop();
  }
  return 'pulse';
}

// Reading pace for the full text of a segment (Hebrew speech synthesis, about 2.3 words/s).
export const READ_WPS = 2.3;
export function readTime(text) {
  const words = (text || '').split(/\s+/).filter(Boolean).length;
  return words ? 0.8 + words / READ_WPS : 0;
}
// Where in the segment an edge's cue is said, as a fraction of the reading (0 if not found).
const strip = (x) => (x || '').replace(/[\u0591-\u05C7]/g, '').replace(/[^\u05D0-\u05EA ]/g, ' ').replace(/\s+/g, ' ').trim();
export function cueFraction(text, cue) {
  const T = strip(text), C = strip(cue).split(' ').slice(0, 3).join(' ');
  if (!T || !C) return 0;
  const i = T.indexOf(C);
  return i < 0 ? 0 : i / T.length;
}

export function beatDuration(b) {
  const cue = b.cue || b.gloss || (b.text || '').slice(0, 60);
  return Math.max(3.5, Math.min(7, 2.8 + cue.length * 0.08));
}

// --- templates. Each returns [{id, pts, from, to, smooth}] with from/to as fractions of the beat.
function tpl(name, ctx) {
  const { s, t0, t1, P, T0, T1, r, R, gap } = ctx;
  const inner = R * 0.9;
  const keep = (p) => clampToDisk(p, inner);
  const toC = norm(sub({ x: 0, y: 0 }, P));
  switch (name) {
    case 'still': return [];
    case 'pulse': {
      const q = add(P, mul(toC, 45));
      return [{ id: s, pts: [P, q, P], from: 0.1, to: 0.6, smooth: true }];
    }
    case 'address': {
      if (!T0) return tpl('pulse', ctx);
      const q = lerp(P, stopNear(P, T0, gap(s, t0)), 0.35);
      return [{ id: s, pts: [P, bentMid(P, q, 0.15), q, P], from: 0.05, to: 0.75, smooth: true }];
    }
    case 'question': {
      if (!T0) return tpl('pulse', ctx);
      const q = stopNear(P, T0, gap(s, t0) * 2.2);
      return [{ id: s, pts: [P, bentMid(P, q, 0.12), q], from: 0.05, to: 0.6, smooth: true }];
    }
    case 'lunge': {
      if (!T0) return tpl('pulse', ctx);
      const q = stopNear(P, T0, gap(s, t0));
      return [{ id: s, pts: [P, bentMid(P, q, 0.18), q, bentMid(q, P, 0.18), P], from: 0.05, to: 0.55, smooth: true }];
    }
    case 'retreat': {
      if (!T0) return tpl('pulse', ctx);
      const q = stopNear(P, T0, gap(s, t0));
      const away = keep(add(P, mul(norm(sub(P, T0)), 130)));
      return [{ id: s, pts: [P, q, away], from: 0.05, to: 0.7, smooth: true }];
    }
    case 'transmit': {
      if (!T0) return tpl('pulse', ctx);
      const q = stopNear(P, T0, gap(s, t0));
      return [
        { id: s, pts: [P, bentMid(P, q, 0.25), q, bentMid(q, P, 0.25), P], from: 0.0, to: 0.8, smooth: true },
        { id: t0, pts: [T0, add(T0, mul(norm(sub(P, T0)), 25)), T0], from: 0.35, to: 0.55, smooth: true },
      ];
    }
    case 'bring': {
      if (!T0) return tpl('pulse', ctx);
      if (!T1) return tpl('transmit', ctx);
      const a = stopNear(P, T1, gap(s, t1));
      const b = stopNear(a, T0, gap(s, t0));
      return [{ id: s, pts: [P, a, b, P], from: 0.0, to: 0.9, smooth: true }];
    }
    case 'answer': {
      if (!T0) return tpl('pulse', ctx);
      const q = stopNear(P, T0, gap(s, t0) * 1.3);
      return [{ id: s, pts: [P, bentMid(P, q, -0.1), q], from: 0.05, to: 0.55, smooth: true }];
    }
    case 'ruling': {
      if (!T0) return [{ id: s, pts: [P, { x: 0, y: 0 }], from: 0.1, to: 0.8, smooth: false }];
      return [
        { id: s, pts: [P, add(P, mul(toC, 60)), P], from: 0.0, to: 0.4, smooth: true },
        { id: t0, pts: [T0, bentMid(T0, { x: 0, y: 0 }, 0.12), { x: 0, y: 0 }], from: 0.25, to: 0.9, smooth: true },
      ];
    }
    case 'drift': {
      const rad = len(P) || R * 0.5;
      const a0 = Math.atan2(P.y, P.x);
      const pts = [0, 0.1, 0.2, 0.3, 0.4].map((k) => polar(rad, a0 + k));
      return [{ id: s, pts, from: 0.0, to: 1.0, smooth: true }];
    }
    case 'dispute': {
      if (!T0) return tpl('pulse', ctx);
      const m = lerp(P, T0, 0.5);
      const half = Math.max(gap(s, t0) * 0.75, Math.min(dist(P, T0) / 2, 170));
      const aP = Math.atan2(P.y - m.y, P.x - m.x);
      const ring = (a0) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => add(m, polar(half, a0 + (k / 8) * Math.PI * 2)));
      return [
        { id: s, pts: [P, ...ring(aP), P], from: 0.0, to: 1.0, smooth: true },
        { id: t0, pts: [T0, ...ring(aP + Math.PI), T0], from: 0.0, to: 1.0, smooth: true },
      ];
    }
    case 'both': {
      if (!T0) return tpl('pulse', ctx);
      const ids = [t0, t1].filter(Boolean);
      const pos = [T0, T1].filter(Boolean);
      const axis = ids.length === 2 ? norm(sub(pos[1], pos[0])) : { x: 1, y: 0 };
      const spread = 140;
      const out = [{ id: s, pts: [P, add(P, mul(toC, 70)), P], from: 0.0, to: 0.5, smooth: true }];
      ids.forEach((id, i) => {
        const dst = add({ x: 0, y: 0 }, mul(axis, (i === 0 ? -1 : 1) * spread));
        out.push({ id, pts: [pos[i], bentMid(pos[i], dst, 0.1), dst], from: 0.3, to: 0.95, smooth: true });
      });
      return out;
    }
    case 'consensus': {
      if (!T0) return tpl('pulse', ctx);
      const ids = [t0, t1].filter(Boolean);
      const pos = [T0, T1].filter(Boolean);
      const axis = ids.length === 2 ? norm(sub(pos[1], pos[0])) : { x: 1, y: 0 };
      return ids.map((id, i) => {
        const dst = mul(axis, (i === 0 ? -1 : 1) * (r[id] + 2));
        return { id, pts: [pos[i], bentMid(pos[i], dst, 0.08), dst], from: 0.1, to: 0.9, smooth: true };
      });
    }
    default: return tpl('pulse', ctx);
  }
}

// A drawn path from the library. Relative frame: u along speaker->target, v to its left,
// scaled by their distance. Absolute frame: board millimetres.
function customPath(path, ctx) {
  const { s, P, T0 } = ctx;
  let pts;
  if (path.frame === 'absolute') {
    pts = [P, ...path.pts.map(([x, y]) => ({ x, y }))];
  } else {
    const target = T0 || add(P, mul(norm(sub({ x: 0, y: 0 }, P)), 300));
    const ax = sub(target, P);
    const pr = perp(ax);
    pts = path.pts.map(([u, v]) => add(P, add(mul(ax, u), mul(pr, v))));
    pts[0] = P;
  }
  pts = pts.map((p) => clampToDisk(p, ctx.R * 0.92));
  return [{ id: s, pts, from: 0.0, to: 1.0, smooth: path.smooth !== false }];
}

// Build the whole timeline for a scene.
// Returns {duration, beats:[{beat,t0,t1}], tracks:{id:[seg]}, rakeStart, rakeEnd}.
export function compile(scene, { grammar, paths, radii, homes: homes0, parks, visible, returnHome = true, rake = false }) {
  const homes = { ...homes0 };
  const R = scene.board.radius_mm;
  const kinds = Object.fromEntries(scene.voices.map((v) => [v.id, v.kind]));
  const pos = {}; const present = new Set();
  for (const v of scene.voices) pos[v.id] = parks[v.id];
  const tracks = {}; for (const v of scene.voices) tracks[v.id] = [];
  const gap = (a, b) => (radii[a] || 30) + (radii[b] || 30) + 30;
  const push = (id, pts, t0, t1, smooth) => {
    const samples = samplePath(pts, smooth);
    tracks[id].push({ t0, t1, samples });
    pos[id] = samples[samples.length - 1];
  };
  let t = 1.0;
  const beats = [];
  const rulings = {}; // ruler -> voices its ruling moved in
  const doBeat = (beat) => {
    if (!visible[beat.speaker]) return;
    const to = (beat.to || []).filter((id) => visible[id]);
    const involved = [beat.speaker, ...to].filter((id) => !present.has(id));
    if (involved.length) {
      for (const id of involved) { push(id, [pos[id], homes[id]], t, t + 1.4, false); present.add(id); }
      t += 1.6;
    }
    const D = beatDuration(beat);
    const ctx = {
      s: beat.speaker, t0: to[0], t1: to[1], P: pos[beat.speaker],
      T0: to[0] && pos[to[0]], T1: to[1] && pos[to[1]], r: radii, R, gap,
    };
    const motion = beat.motion || resolveMotion(beat.role, grammar);
    let moves;
    if (motion.startsWith('path:')) {
      const p = paths.find((x) => x.id === motion.slice(5));
      moves = p ? customPath(p, ctx) : tpl('pulse', ctx);
    } else moves = tpl(motion, ctx);
    const moved = new Set();
    for (const m of moves) {
      if (!visible[m.id] || !present.has(m.id)) continue;
      if (kinds[m.id] === 'text') continue; // written sources stay fixed
      push(m.id, m.pts, t + m.from * D, t + m.to * D, m.smooth);
      moved.add(m.id);
    }
    beats.push({ beat, t0: t, t1: t + D, motion });
    // An outcome changes where a voice stands from now on (the side that was ruled for
    // moves in); every other move is a gesture, and the ball goes back to its place,
    // so that place keeps its meaning.
    const settles = ['ruling', 'both', 'consensus'].includes(motion) ? (to.length ? to : [beat.speaker]) : [];
    for (const id of settles) if (moved.has(id)) homes[id] = pos[id];
    if (motion === 'ruling') rulings[beat.speaker] = settles.filter((id) => moved.has(id));
    // A ruling that is itself rejected (לא בשמים היא) loses its effect: the side it moved
    // in goes back to where it stood before the ruling.
    if (beat.role.startsWith('challenge') && rulings[to[0]]) {
      for (const id of rulings[to[0]]) {
        homes[id] = homes0[id];
        push(id, [pos[id], homes[id]], t + D * 0.5, t + D + 0.6, false);
      }
      beats[beats.length - 1].overturns = to[0];
      delete rulings[to[0]];
    }
    let back = false;
    if (returnHome) {
      for (const id of moved) {
        if (settles.includes(id) || dist(pos[id], homes[id]) < 15) continue;
        push(id, [pos[id], homes[id]], t + D, t + D + 0.9, false);
        back = true;
      }
    }
    t += D + (back ? 1.1 : 0.4);
  };

  // The act follows the text: every segment of the window is read in full, in order.
  // A segment lasts as long as it takes to read it (READ_WPS words a second) or as long as
  // its edges take, whichever is longer; each edge starts where its cue falls in the reading.
  const segments = scene.segments || [];
  const segTimes = [];
  const bySeg = new Map(segments.map((sg) => [sg.id, []]));
  const loose = [];
  for (const b of scene.beats) (bySeg.get(b.segment) || loose).push(b);
  for (const sg of segments) {
    // a recording sets the pace when there is one; otherwise the estimated reading time
    const t0 = t, read = sg.audio ? sg.audio.dur + 0.4 : readTime(sg.plain);
    for (const b of bySeg.get(sg.id)) {
      const at = cueFraction(sg.plain, b.cue);
      t = Math.max(t, t0 + read * at);
      doBeat(b);
    }
    t = Math.max(t, t0 + read);
    segTimes.push({ id: sg.id, t0, t1: t, read });
  }
  for (const b of loose) doBeat(b);
  // By default the act ends on the finished board: balls in place, every trace and line
  // kept, so the whole score can be read. Optionally (installation mode) the balls gather
  // at the rim and the rake renews the sand.
  let timeline;
  if (rake) {
    for (const id of present) if (kinds[id] !== 'text') push(id, [pos[id], parks[id]], t, t + 2.2, false);
    const rakeStart = t + 2.6, rakeEnd = rakeStart + 4;
    timeline = { duration: rakeEnd + 0.5, beats, tracks, rakeStart, rakeEnd, parks, segments: segTimes };
  } else {
    timeline = { duration: t + 1.5, beats, tracks, rakeStart: Infinity, rakeEnd: Infinity, end: t, parks, segments: segTimes };
  }
  const solid = scene.voices.filter((v) => visible[v.id] && v.kind !== 'text').map((v) => v.id);
  bakeCollisions(timeline, solid, radii, R);
  return timeline;
}

// Balls are solid: simulate the whole timeline once at a fixed rate and keep them apart.
// Each ball follows its planned path; where two would overlap they are pushed apart along
// the line between them, the faster-moving ball yielding more, so it slides around the other.
// The push is carried to the next frame and fades, which keeps the detour smooth.
const BAKE_RATE = 60;
const CLEARANCE = 8; // mm between ball surfaces
function bakeCollisions(tl, ids, radii, R) {
  const N = Math.ceil(tl.duration * BAKE_RATE) + 1;
  const baked = {}, off = {}, prevPlan = {}, prevCur = {};
  for (const id of ids) {
    baked[id] = new Float32Array(N * 2);
    off[id] = { x: 0, y: 0 };
    prevPlan[id] = plannedAt(tl, id, 0);
    prevCur[id] = prevPlan[id];
  }
  const cur = {}, speed = {};
  for (let k = 0; k < N; k++) {
    const t = k / BAKE_RATE;
    for (const id of ids) {
      const p = plannedAt(tl, id, t);
      speed[id] = Math.hypot(p.x - prevPlan[id].x, p.y - prevPlan[id].y);
      cur[id] = { x: p.x + off[id].x * 0.92, y: p.y + off[id].y * 0.92, plan: p };
      prevPlan[id] = p;
    }
    for (let it = 0; it < 16; it++) {
      for (let a = 0; a < ids.length; a++) {
        for (let b = a + 1; b < ids.length; b++) {
          const A = cur[ids[a]], B = cur[ids[b]];
          let dx = B.x - A.x, dy = B.y - A.y;
          let d = Math.hypot(dx, dy);
          const min = radii[ids[a]] + radii[ids[b]] + CLEARANCE;
          if (d >= min) continue;
          if (d < 1e-6) {
            dx = prevCur[ids[b]].x - prevCur[ids[a]].x; dy = prevCur[ids[b]].y - prevCur[ids[a]].y;
            d = Math.hypot(dx, dy);
            if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
          }
          const nx = dx / d, ny = dy / d, over = min - Math.hypot(B.x - A.x, B.y - A.y);
          const va = speed[ids[a]] + 0.2, vb = speed[ids[b]] + 0.2;
          const wa = va / (va + vb);
          A.x -= nx * over * wa; A.y -= ny * over * wa;
          B.x += nx * over * (1 - wa); B.y += ny * over * (1 - wa);
        }
      }
      for (const id of ids) {
        const c = cur[id], lim = R - radii[id] - 4, l = Math.hypot(c.x, c.y);
        if (l > lim) { c.x *= lim / l; c.y *= lim / l; }
      }
    }
    for (const id of ids) {
      const c = cur[id];
      baked[id][2 * k] = c.x; baked[id][2 * k + 1] = c.y;
      off[id] = { x: c.x - c.plan.x, y: c.y - c.plan.y };
      prevCur[id] = { x: c.x, y: c.y };
    }
  }
  tl.baked = baked;
  tl.bakedN = N;
}

export function positionAt(timeline, id, t) {
  const b = timeline.baked?.[id];
  if (b) {
    const f = Math.max(0, Math.min(timeline.bakedN - 1, t * BAKE_RATE));
    const i = Math.floor(f), u = f - i, j = Math.min(i + 1, timeline.bakedN - 1);
    return { x: b[2 * i] + (b[2 * j] - b[2 * i]) * u, y: b[2 * i + 1] + (b[2 * j + 1] - b[2 * i + 1]) * u };
  }
  return plannedAt(timeline, id, t);
}

// Where the choreography wants a ball, before collisions are resolved.
function plannedAt(timeline, id, t) {
  const segs = timeline.tracks[id];
  let p = timeline.parks[id];
  for (const sg of segs) {
    if (t < sg.t0) break;
    if (t >= sg.t1) { p = sg.samples[sg.samples.length - 1]; continue; }
    return pointAt(sg.samples, easeInOut((t - sg.t0) / (sg.t1 - sg.t0)));
  }
  return p;
}

export function isPresent(timeline, id, t) {
  const segs = timeline.tracks[id];
  if (!segs.length || t < segs[0].t0) return false;
  if (timeline.end != null) return true; // no outro: once on the board, a voice stays
  return t < segs[segs.length - 1].t1;
}

export function beatAt(timeline, t) {
  let cur = null;
  for (const b of timeline.beats) { if (t >= b.t0) cur = b; else break; }
  return cur;
}
