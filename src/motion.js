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
export function compile(scene, { grammar, paths, radii, homes, parks, visible }) {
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
  for (const beat of scene.beats) {
    if (!visible[beat.speaker]) continue;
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
    for (const m of moves) {
      if (!visible[m.id] || !present.has(m.id)) continue;
      if (kinds[m.id] === 'text') continue; // written sources stay fixed
      push(m.id, m.pts, t + m.from * D, t + m.to * D, m.smooth);
    }
    beats.push({ beat, t0: t, t1: t + D, motion });
    t += D + 0.4;
  }
  // Between acts the balls gather at the rim, then the rake renews the sand.
  for (const id of present) if (kinds[id] !== 'text') push(id, [pos[id], parks[id]], t, t + 2.2, false);
  const rakeStart = t + 2.6;
  const rakeEnd = rakeStart + 4;
  return { duration: rakeEnd + 0.5, beats, tracks, rakeStart, rakeEnd, parks };
}

export function positionAt(timeline, id, t) {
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
  return t < segs[segs.length - 1].t1;
}

export function beatAt(timeline, t) {
  let cur = null;
  for (const b of timeline.beats) { if (t >= b.t0) cur = b; else break; }
  return cur;
}
