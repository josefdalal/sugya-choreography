// The sand board of batkol-sand.html (D40): pale sand seen from above, grooves in relief, a black rim.
// Grooves are painted as heights on a hidden canvas and lit per pixel from the upper left. The act in
// question is drawn in magenta; everything before it is plain sand.
import { compile } from './vocab-motion.js';
import { ballAt } from './pair-motion.js';
import { samplePath, easeInOut, clamp } from './geometry.js';

const R = 0.405, BALL = 0.078, RIM = 1.035, GROOVE = 0.0145, SPEED = 0.36;
const SAND = [226, 211, 180], LIVE = [200, 20, 120];
const INK = '#26140a';

// ---------- the timeline of one step, with or without a chosen option
export function build(step, option, voices) {
  const ops = option?.ops || [];
  const ids = [...step.voices, ...(option?.adds || [])];
  const known = ops.filter(Array.isArray), before = [...step.history, ...step.setup];
  const xy = ([x, y]) => ({ x, y });
  const tl = compile({
    voices: ids.map((id) => ({ id, home: xy(voices[id].home) })), segments: [],
    acts: [...before, ...known].map(([motion, agent, patient]) => ({ motion, agent, patient, line: 'explicit' })),
  });
  const { moves, steps } = tl, h = step.history.length, b = before.length;
  const endOf = (n) => (n ? steps[n - 1].t1 : 0);
  tl.t0 = endOf(h) + (h ? 0.3 : 0);
  tl.live = steps[b]?.t0 ?? endOf(b) + 0.5;
  for (const m of moves) m.live = m.step >= b;
  // the moves that are not in the vocabulary
  tl.enter = {};
  let t = Math.max(tl.live, endOf(steps.length)), prev = t, ringAt = tl.live;
  for (const o of ops) {
    if (Array.isArray(o)) continue;
    if (o.ring) {
      const [cx, cy, r] = o.ring, [a0, a1] = o.arc || [-Math.PI / 2, Math.PI * 1.5];
      const pts = Array.from({ length: 121 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / 120; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }; });
      // around a vocabulary motion the ring is drawn together with it; otherwise in its turn
      const from = known.length ? ringAt : t, dur = known.length ? 3 : 0.7;
      moves.push({ who: null, pts, t0: from, t1: from + dur, line: 'explicit', live: true, thin: !!o.arc });
      if (!known.length) { prev = t; t += dur + 0.1; }
      continue;
    }
    const at = o.with ? prev : t;
    if (o.from) { tl.home[o.who] = xy(o.from); tl.enter[o.who] = at; ids.includes(o.who) || ids.push(o.who); }
    let end = at + 1.1;
    if (o.to) {
      const a = ballAt(tl, o.who, 1e9), way = [a, ...(o.via || []).map(xy), xy(o.to)];
      const pts = samplePath(way, way.length > 2, 90), long = pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);
      end = at + Math.max(0.6, long / SPEED);
      moves.push({ who: o.who, pts, t0: at, t1: end, line: o.quiet || long < 0.01 ? null : 'explicit', live: true });
    }
    prev = at; t = Math.max(t, end + 0.25);
  }
  // a cluster: the ball opens into seven that move together and breathe
  tl.cluster = {};
  for (const id of option?.cluster || []) {
    const off = [[0, 0], ...Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)])];
    const c0 = ballAt(tl, id, tl.live);
    tl.cluster[id] = off.map((_, k) => `${id}#${k}`);
    off.forEach(([x, y], k) => { tl.home[`${id}#${k}`] = { x: c0.x + x * 0.085, y: c0.y + y * 0.085 }; });
    for (const m of moves.filter((q) => q.who === id && q.live)) {
      off.forEach(([x, y], k) => moves.push({ ...m, who: `${id}#${k}`, thin: true, line: k % 2 ? m.line : null,
        pts: m.pts.map((p, i) => { const s = 0.085 * (1 + 0.42 * Math.sin((i / (m.pts.length - 1)) * Math.PI) ** 2); return { x: p.x + x * s, y: p.y + y * s }; }) }));
      m.line = null;
    }
  }
  tl.ids = ids;
  tl.end = option ? Math.max(tl.live, ...moves.map((m) => m.t1)) + 0.2 : step.setup.length ? endOf(b) : tl.t0;
  return tl;
}

// ---------- the sand
export function sandBoard(cv, voices) {
  const g = cv.getContext('2d');
  const layer = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d', { willReadFrequently: true })]; };
  const [base, bg] = layer(), [work, wg] = layer(), [lit, lg] = layer();
  let N = 0, grain, tl = null, dirty = null, baked = null;

  function resize() {
    const n = Math.min(900, Math.round(cv.clientWidth * (window.devicePixelRatio || 1)));
    if (!n || n === N) return;
    N = n; for (const c of [cv, base, work, lit]) c.width = c.height = N;
    const raw = Float32Array.from({ length: N * N }, () => Math.random() - 0.5);
    grain = new Float32Array(N * N);
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      const i = y * N + x;
      grain[i] = (raw[i] * 2 + raw[i - 1] + raw[i + 1] + raw[i - N] + raw[i + N]) * 5 + Math.sin(x * 0.021 + Math.sin(y * 0.017) * 2) * 3;
    }
    baked = null;
  }
  const X = (p) => N / 2 + p.x * R * N, Y = (p) => N / 2 + p.y * R * N;

  // red is the height of the sand, green marks the groove of the act in question
  const PROFILE = [[2.1, 134], [1.85, 142], [1.6, 150], [1.35, 150], [1.12, 132], [0.98, 100], [0.8, 66], [0.6, 40], [0.36, 26], [0.15, 22]];
  function groove(c, m, u, live) {
    const n = Math.max(1, Math.round((m.pts.length - 1) * u)), w = GROOVE * R * N * (m.thin ? 0.62 : 1);
    c.beginPath();
    for (let i = 0; i <= n; i++) c[i ? 'lineTo' : 'moveTo'](X(m.pts[i]), Y(m.pts[i]));
    c.lineCap = c.lineJoin = 'round';
    for (const [k, v] of PROFILE) { c.strokeStyle = `rgb(${v},${live && k < 1.1 ? 255 : 0},0)`; c.lineWidth = 2 * w * k; c.stroke(); }
  }
  function light([x0, y0, x1, y1]) {
    x0 = clamp(Math.floor(x0) - 2, 0, N); y0 = clamp(Math.floor(y0) - 2, 0, N); x1 = clamp(Math.ceil(x1) + 2, 0, N); y1 = clamp(Math.ceil(y1) + 2, 0, N);
    const w = x1 - x0, h = y1 - y0;
    if (w < 3 || h < 3) return;
    const src = wg.getImageData(x0, y0, w, h).data, out = lg.createImageData(w, h), o = out.data;
    const H = (x, y) => src[(y * w + x) * 4] + grain[(y + y0) * N + x + x0];
    const k = 0.0062 * Math.min(1.6, N / 700);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, xa = x ? x - 1 : 0, xb = x < w - 1 ? x + 1 : x, ya = y ? y - 1 : 0, yb = y < h - 1 ? y + 1 : y;
      const s = clamp(1 + (H(xb, y) - H(xa, y) + H(x, yb) - H(x, ya)) * k, 0.45, 1.3), a = (src[i + 1] / 255) * 0.82;
      for (let q = 0; q < 3; q++) o[i + q] = (SAND[q] * (1 - a) + LIVE[q] * a) * s;
      o[i + 3] = 255;
    }
    // the outermost pixels have no neighbours to be lit by
    lg.putImageData(out, x0, y0, x0 ? 1 : 0, y0 ? 1 : 0, w - (x0 ? 1 : 0) - (x1 < N ? 1 : 0), h - (y0 ? 1 : 0) - (y1 < N ? 1 : 0));
  }
  const boxOf = (ms) => {
    const p = ms.flatMap((m) => m.pts), e = GROOVE * R * N * 2.4 + 2;
    return [Math.min(...p.map(X)) - e, Math.min(...p.map(Y)) - e, Math.max(...p.map(X)) + e, Math.max(...p.map(Y)) + e];
  };
  // what was in the sand before the first moment that will be played
  function bake(from) {
    bg.fillStyle = 'rgb(128,0,0)'; bg.fillRect(0, 0, N, N);
    for (const m of tl.moves) if (m.line && m.t1 <= from) groove(bg, m, 1, m.live);
    wg.drawImage(base, 0, 0); light([0, 0, N, N]);
    const later = tl.moves.filter((m) => m.line && m.t1 > from);
    dirty = later.length ? boxOf(later) : null;
    baked = { tl, from, later, n: -1 };
  }

  function ball(id, p, alpha, small = 1) {
    const v = voices[id.split('#')[0]], x = X(p), y = Y(p), r = BALL * R * N * small;
    g.globalAlpha = alpha;
    const lift = r * 0.32, soft = r * 1.25, s = g.createRadialGradient(x + lift, y + lift * 1.1, soft * 0.35, x + lift, y + lift * 1.1, soft);
    s.addColorStop(0, 'rgba(50,30,10,.6)'); s.addColorStop(1, 'rgba(50,30,10,0)');
    g.fillStyle = s; g.beginPath(); g.arc(x + lift, y + lift * 1.1, soft, 0, 7); g.fill();
    if (v.tablet) {
      const w = r * 2.3, h = r * 1.7;
      g.fillStyle = '#2a2320'; g.fillRect(x - w / 2, y - h / 2, w, h);
      g.fillStyle = '#d9c9a8'; for (const [k, l] of [[-0.24, 0.7], [0, 0.7], [0.24, 0.45]]) g.fillRect(x + w * 0.35 - w * l, y + h * k - r * 0.06, w * l, r * 0.12);
    } else {
      const c = g.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x - r * 0.2, y - r * 0.2, r * 1.35);
      for (const [k, q] of v.light ? [[0, '#fffdf8'], [0.55, '#ece6dc'], [1, '#b9b0a3']] : [[0, '#cfcdd2'], [0.22, '#6d6b72'], [0.55, '#26242a'], [1, '#0f0e12']]) c.addColorStop(k, q);
      g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }

  function names(at, t) {
    const dpr = N / cv.clientWidth, size = Math.max(14 * dpr, 0.062 * R * N), taken = [];
    g.font = `700 ${size}px "Noto Sans Hebrew", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.lineJoin = 'round';
    const ringed = new Set(tl.steps.filter((s) => s.motion === 'enclose' && t > s.t0).map((s) => s.patient));
    const balls = Object.entries(at).map(([id, q]) => ({ id, x: X(q.p), y: Y(q.p) }));
    for (const [id, { p, a }] of Object.entries(at)) if (a > 0.5) {
      const v = voices[id], w = g.measureText(v.name).width / 2 + size * 0.2, x = X(p), y = Y(p), b = BALL * R * N, wide = tl.cluster[id] && t > tl.live ? 0.13 * R * N : 0;
      const near = ringed.has(id) && Math.hypot(p.x - tl.home[id].x, p.y - tl.home[id].y) < 0.02 ? 0.11 * R * N : wide, d = b + near + size * 0.72;
      const outside = Math.hypot(p.x, p.y) > 1.1, side = b + w + size * 0.15;
      const spots = outside ? (Math.abs(p.x) > 0.6 ? [[0, d], [0, -d]] : [[side, 0], [-side, 0]]) : v.light && p.y > -1 ? [[0, -d], [side, 0], [-side, 0], [0, d]] : [[0, d], [0, -d], [side, 0], [-side, 0]];
      let best = null;
      for (const [dx, dy] of spots) {
        const tx = clamp(x + dx, w, N - w), ty = y + dy;
        const hit = taken.filter((q) => Math.abs(q.x - tx) < q.w + w && Math.abs(q.y - ty) < size * 1.15).length * 3
          + balls.filter((q) => q.id !== id && Math.abs(q.x - tx) < w + b && Math.abs(q.y - ty) < size * 0.5 + b).length * 2
          + (!outside && Math.hypot(Math.abs(tx - N / 2) + w, Math.abs(ty - N / 2) + size / 2) > R * N * 0.99 ? 4 : 0);
        if (!best || hit < best.hit) best = { hit, tx, ty };
      }
      taken.push({ x: best.tx, y: best.ty, w });
      g.strokeStyle = outside ? 'rgba(234,217,192,.9)' : 'rgba(226,211,180,.85)'; g.lineWidth = size * 0.32; g.strokeText(v.name, best.tx, best.ty);
      g.fillStyle = INK; g.fillText(v.name, best.tx, best.ty);
    }
  }

  function draw(t, from = t) {
    resize();
    if (!N || !tl) return;
    if (!baked || baked.tl !== tl || baked.from !== from) bake(from);
    if (dirty) {
      wg.drawImage(base, 0, 0);
      for (const m of baked.later) if (t > m.t0) groove(wg, m, t >= m.t1 ? 1 : easeInOut((t - m.t0) / (m.t1 - m.t0)), m.live);
      light(dirty);
    }
    g.clearRect(0, 0, N, N);
    const c = N / 2, r = R * N;
    // a track that crosses the rim goes on for a little, as sand carried out
    g.save(); g.beginPath(); g.arc(c, c, r * 1.02, 0, 7); g.clip(); g.drawImage(lit, 0, 0); g.restore();
    g.beginPath(); g.arc(c, c, r * RIM, 0, 7); g.lineWidth = r * 0.07; g.strokeStyle = '#1c1818'; g.stroke();
    const at = {};
    for (const id of tl.ids) {
      const a = tl.enter[id] === undefined ? 1 : clamp((t - tl.enter[id] + 0.4) / 0.4, 0, 1);
      if (a) at[id] = { p: { ...ballAt(tl, id, t) }, a };
    }
    // balls are drawn larger than they roll, so whoever moves up to another keeps a ball's width away
    const busy = (id) => tl.moves.some((m) => m.who === id && t > m.t0 && t < m.t1);
    for (const id of Object.keys(at)) if (busy(id) && !tl.cluster[id]) for (const o of Object.keys(at)) if (o !== id) {
      const p = at[id].p, q = at[o].p, d = Math.hypot(p.x - q.x, p.y - q.y), min = 2 * BALL + 0.012;
      if (d > 1e-3 && d < min) at[id].p = { x: q.x + ((p.x - q.x) * min) / d, y: q.y + ((p.y - q.y) * min) / d };
    }
    for (const [id, q] of Object.entries(at)) {
      const open = tl.cluster[id] ? easeInOut(clamp((t - tl.live + 0.5) / 0.9, 0, 1)) : 0;
      if (!open) { ball(id, q.p, q.a); continue; }
      for (const k of tl.cluster[id]) { const m = ballAt(tl, k, t); ball(k, { x: q.p.x + (m.x - q.p.x) * open, y: q.p.y + (m.y - q.p.y) * open }, q.a, 1 - 0.52 * open); }
    }
    names(at, t);
  }

  let run = 0;
  return {
    show(next, t) { run++; tl = next; draw(t); },
    // plays a stretch of the timeline, then calls back
    play(next, from, to, then) {
      const me = ++run, t0 = performance.now(); tl = next;
      const frame = (now) => {
        if (me !== run) return;
        const t = Math.min(to, from + Math.max(0, (now - t0) / 1000) * 1.35);
        draw(t, from);
        if (t < to) requestAnimationFrame(frame); else then?.();
      };
      requestAnimationFrame(frame);
    },
    redraw(t, from) { if (tl) draw(t, from); },
  };
}
