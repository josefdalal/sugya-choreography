// Draws one board of the Bat Kol pair (D32). Thin black sand on a pale base: a ball pushes the sand
// aside and the base shows in its groove. The voice is a ball of light and its groove is lit.
// Solid groove: the words say the act. Broken groove: the act is an interpretation.
import { ballAt, stepAt, BALL } from './pair-motion.js';
import { easeInOut } from './geometry.js';

const GROOVE = 0.028;          // groove width, as a fraction of the board radius (about 34 mm)
const noiseCache = {};

function noise(px) {
  if (noiseCache[px]) return noiseCache[px];
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d'), img = g.createImageData(px, px), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.random();
    d[i] = d[i + 1] = d[i + 2] = v > 0.5 ? 255 : 0;
    d[i + 3] = v > 0.985 ? 70 : Math.abs(v - 0.5) * 46;
  }
  g.putImageData(img, 0, 0);
  return (noiseCache[px] = c);
}

// opts: names (true/false), font, active (highlight ring on whoever moves)
export function drawBoard(ctx, scene, tl, t, { cx, cy, R, names = false, active = false, nameSize = 0.052 }) {
  const X = (p) => cx + p.x * R, Y = (p) => cy + p.y * R;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
  const bg = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.45, R * 0.1, cx, cy, R);
  bg.addColorStop(0, '#2b2926'); bg.addColorStop(1, '#171614');
  ctx.fillStyle = bg; ctx.fill();
  ctx.clip();

  const w = GROOVE * R, e = w * 0.16;
  ctx.lineJoin = 'round';
  const stroke = (m, prog, style, width, dx, dy) => {
    const n = Math.max(1, Math.round((m.pts.length - 1) * prog));
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const p = m.pts[i];
      i ? ctx.lineTo(X(p) + dx, Y(p) + dy) : ctx.moveTo(X(p) + dx, Y(p) + dy);
    }
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke();
  };
  const light = new Set(scene.voices.filter((v) => v.light).map((v) => v.id));
  const shown = tl.moves.filter((m) => m.line && t > m.t0)
    .map((m) => [m, t >= m.t1 ? 1 : easeInOut((t - m.t0) / (m.t1 - m.t0))])
    .sort((a, b) => light.has(a[0].who) - light.has(b[0].who)); // the lit grooves lie on top
  for (const [m, prog] of shown) {
    const lit = light.has(m.who);
    const dash = m.line === 'interpretation';
    ctx.setLineDash(dash ? [w * 1.5, w * 1.35] : []);
    ctx.lineCap = dash ? 'butt' : 'round';
    // light falls from the upper left: the far wall of the groove catches it, the near one is dark
    stroke(m, prog, 'rgba(150,142,128,.5)', w * 1.3, e, e);
    stroke(m, prog, '#0a0908', w * 1.12, 0, 0);
    stroke(m, prog, lit ? '#f6b557' : '#cbc4b6', w * 0.8, e, e);
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.55;
  ctx.drawImage(noise(Math.min(1400, Math.ceil(R * 2))), cx - R, cy - R, R * 2, R * 2);
  ctx.globalAlpha = 1;
  ctx.restore();

  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(233,229,220,.22)'; ctx.lineWidth = Math.max(1, R * 0.004); ctx.stroke();

  const st = stepAt(tl, t), r = BALL * R;
  for (const v of scene.voices) {
    const p = ballAt(tl, v.id, t), x = X(p), y = Y(p);
    if (v.light) {
      const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 2.6);
      g.addColorStop(0, 'rgba(255,196,96,.6)'); g.addColorStop(1, 'rgba(255,180,70,0)');
      ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(x + r * 0.22, y + r * 0.28, r * 1.05, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fill();
    }
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r);
    if (v.light) { g.addColorStop(0, '#fffdf4'); g.addColorStop(0.55, '#ffe2a3'); g.addColorStop(1, '#f7b144'); }
    else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#ece7dc'); g.addColorStop(1, '#b3ac9e'); }
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    if (active && st && t <= st.t1 && st.who[0] === v.id) {
      ctx.beginPath(); ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(1, R * 0.005); ctx.stroke();
    }
  }
  if (!names) return;
  // names last, above every ball; a name that would cover another one moves one line away
  const s = Math.max(12, nameSize * R), placed = [];
  ctx.font = `500 ${s}px "Heebo", system-ui, "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'center'; ctx.direction = 'rtl'; ctx.lineJoin = 'round';
  for (const v of scene.voices) {
    const p = ballAt(tl, v.id, t), x = X(p), w2 = ctx.measureText(v.name).width / 2 + s * 0.2;
    const dir = v.light ? -1 : 1;
    let y = Y(p) + (v.light ? -r - s * 0.5 : r + s * 1.15);
    while (placed.some((q) => Math.abs(q.x - x) < q.w2 + w2 && Math.abs(q.y - y) < s * 1.05)) y += dir * s * 0.3;
    placed.push({ x, y, w2 });
    ctx.strokeStyle = 'rgba(15,14,13,.9)'; ctx.lineWidth = s * 0.35;
    ctx.strokeText(v.name, x, y);
    ctx.fillStyle = '#f4f0e7'; ctx.fillText(v.name, x, y);
  }
}
