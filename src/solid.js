// Balls of the size of the print (D43). The printed lines run in under the balls, so a ball that followed
// its line to the end would climb on the other. Here the line keeps its length and the ball stops where
// the two touch, or rolls around whoever stands in its way.

export function solid(tl, r, ids) {
  const AIR = 0.03;                       // what is left between a ball and whoever it only passes (D50)
  const clear = (p, others) => {
    for (let k = 0; k < 6; k++) {
      let hit = false;
      for (const q of others) {
        const gap = q.gap, x = p.x - q.x, y = p.y - q.y, l = Math.hypot(x, y);
        if (l >= gap - 1e-6 || l < 1e-6) continue;
        p = { x: q.x + (x / l) * gap, y: q.y + (y / l) * gap }; hit = true;
      }
      if (!hit) break;
    }
    return p;
  };
  // the ball's own way: its line, kept clear of the others; where the line runs straight through someone,
  // the ball rolls around them
  const roll = (pts, others) => {
    const fine = pts.flatMap((p, i) => {
      if (!i) return [p];
      const q = pts[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p.x - q.x, p.y - q.y) / 0.01));
      return Array.from({ length: n }, (_, k) => ({ x: q.x + (p.x - q.x) * (k + 1) / n, y: q.y + (p.y - q.y) * (k + 1) / n }));
    });
    const way = [];
    for (const f of fine) {
      const p = clear(f, others), last = way.at(-1);
      if (last && Math.hypot(p.x - last.x, p.y - last.y) > 0.05) {
        const mid = { x: (p.x + last.x) / 2, y: (p.y + last.y) / 2 };
        const far = (q) => Math.hypot(q.x - mid.x, q.y - mid.y);
        const c = others.reduce((a, b) => (far(b) < far(a) ? b : a)), gap = c.gap;
        const a0 = Math.atan2(last.y - c.y, last.x - c.x), turn = Math.atan2(p.y - c.y, p.x - c.x) - a0;
        const short = Math.atan2(Math.sin(turn), Math.cos(turn));
        const arc = (by) => Array.from({ length: 23 }, (_, k) => ({ x: c.x + Math.cos(a0 + by * (k + 1) / 24) * gap, y: c.y + Math.sin(a0 + by * (k + 1) / 24) * gap }));
        // the side with more room: away from the others and from the rim
        const room = (w) => Math.min(...w.map((q) => Math.min(1 - r - Math.hypot(q.x, q.y), ...others.filter((o) => o !== c).map((o) => Math.hypot(o.x - q.x, o.y - q.y) - o.gap))));
        const A = arc(short), B = arc(short - Math.sign(short) * Math.PI * 2);
        way.push(...(room(A) >= Math.min(0, room(B)) ? A : B));
      }
      way.push(p);
    }
    const at = [0];
    for (let i = 1; i < way.length; i++) at.push(at[i - 1] + Math.hypot(way[i].x - way[i - 1].x, way[i].y - way[i - 1].y));
    return (u) => {
      const s = u * at.at(-1);
      let lo = 0, hi = at.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= s) lo = m; else hi = m; }
      const k = hi ? (s - at[lo]) / (at[hi] - at[lo] || 1) : 0;
      return { x: way[lo].x + (way[hi].x - way[lo].x) * k, y: way[lo].y + (way[hi].y - way[lo].y) * k };
    };
  };
  const known = ids.filter((id) => tl.home[id]);
  const moves = tl.moves.filter((m) => known.includes(m.who)).map((m) => ({ ...m })).sort((a, b) => a.t0 - b.t0);
  const before = (id, t) => moves.filter((m) => m.who === id && m.t1 <= t + 1e-9).at(-1);
  for (const m of moves) {
    const busy = new Set(moves.filter((o) => o.t0 < m.t1 - 1e-9 && o.t1 > m.t0 + 1e-9).map((o) => o.who));
    m.others = known.filter((id) => !busy.has(id)).map((id) => ({ ...(before(id, m.t0)?.rest || tl.home[id]), gap: r * 2 + (tl.steps.find((s) => s.id === m.step)?.who.includes(id) ? 0 : AIR) }));
    const way = roll(m.pts, m.others), from = before(m.who, m.t0)?.rest || tl.home[m.who], w0 = way(0);
    // sets out from where the ball really stopped, not from where its line did
    m.way = (u) => { const p = way(u), k = Math.max(0, 1 - u / 0.4) ** 2; return { x: p.x + (from.x - w0.x) * k, y: p.y + (from.y - w0.y) * k }; };
    m.rest = m.way(1);
  }
  return (id, t) => {
    const m = moves.filter((x) => x.who === id && x.t0 <= t).at(-1);
    if (!m) return tl.home[id];
    const u = (t - m.t0) / (m.t1 - m.t0);
    return u >= 1 ? m.rest : m.way(u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2);
  };
}
