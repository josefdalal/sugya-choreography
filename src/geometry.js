// Geometry helpers. World units are millimetres, origin at the board centre,
// x to the right, y downward (canvas convention).

export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
export const len = (a) => Math.hypot(a.x, a.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const norm = (a) => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l }; };
export const perp = (a) => ({ x: -a.y, y: a.x });
export const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const polar = (r, ang) => ({ x: r * Math.cos(ang), y: r * Math.sin(ang) });

export function clampToDisk(p, rMax) {
  const l = len(p);
  return l > rMax ? mul(p, rMax / l) : p;
}

// Point at distance `gap` from `target`, on the side facing `from`.
export function stopNear(from, target, gap) {
  const d = sub(from, target);
  const l = len(d);
  if (l < gap) return from;
  return add(target, mul(norm(d), gap));
}

// Mid control point bent sideways by `bend` (fraction of the chord length).
export function bentMid(a, b, bend) {
  const m = lerp(a, b, 0.5);
  return add(m, mul(perp(sub(b, a)), bend));
}

// Catmull-Rom through control points, then resample evenly by arc length.
export function samplePath(pts, smooth = true, n = 72) {
  if (pts.length === 1) return [pts[0], pts[0]];
  let dense = [];
  if (!smooth || pts.length === 2) {
    dense = pts.slice();
  } else {
    const P = [pts[0], ...pts, pts[pts.length - 1]];
    for (let i = 1; i < P.length - 2; i++) {
      const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
      for (let k = 0; k < 16; k++) {
        const t = k / 16, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        dense.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
      }
    }
    dense.push(pts[pts.length - 1]);
  }
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + dist(dense[i - 1], dense[i]));
  const total = cum[cum.length - 1];
  if (total < 1e-6) return [dense[0], dense[dense.length - 1]];
  const out = [];
  let j = 1;
  for (let k = 0; k <= n; k++) {
    const s = (k / n) * total;
    while (j < cum.length - 1 && cum[j] < s) j++;
    const seg = cum[j] - cum[j - 1] || 1;
    out.push(lerp(dense[j - 1], dense[j], (s - cum[j - 1]) / seg));
  }
  return out;
}

export function pointAt(samples, u) {
  const f = clamp(u, 0, 1) * (samples.length - 1);
  const i = Math.floor(f);
  if (i >= samples.length - 1) return samples[samples.length - 1];
  return lerp(samples[i], samples[i + 1], f - i);
}

export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
