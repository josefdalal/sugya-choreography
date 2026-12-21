// Path editor: draw motion vectors on the board and keep them as a reusable library.
import { samplePath, pointAt, dist } from './geometry.js';

export const REL_S = { x: -250, y: 0 };
export const REL_T = { x: 250, y: 0 };

export class PathEditor {
  constructor(board, onChange) {
    this.board = board;
    this.onChange = onChange;
    this.active = false;
    this.reset();
    const cv = board.canvas;
    cv.addEventListener('pointerdown', (e) => this.down(e));
    cv.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', () => { this.drag = null; });
    cv.addEventListener('dblclick', (e) => this.dbl(e));
  }

  reset(frame = 'relative') {
    this.frame = frame;
    this.smooth = true;
    this.pts = frame === 'relative' ? [{ ...REL_S }] : [];
    this.editingId = null;
    this.preview = null;
  }

  load(path) {
    this.frame = path.frame;
    this.smooth = path.smooth !== false;
    this.editingId = path.id;
    this.pts = path.frame === 'relative'
      ? path.pts.map(([u, v]) => ({ x: REL_S.x + u * 500, y: REL_S.y + v * 500 }))
      : path.pts.map(([x, y]) => ({ x, y }));
  }

  toPath(name) {
    const pts = this.frame === 'relative'
      ? this.pts.map((p) => [round((p.x - REL_S.x) / 500), round((p.y - REL_S.y) / 500)])
      : this.pts.map((p) => [Math.round(p.x), Math.round(p.y)]);
    return { id: this.editingId || 'p' + Date.now().toString(36), name, frame: this.frame, smooth: this.smooth, pts };
  }

  hit(e) {
    const w = this.board.toWorld(e.clientX, e.clientY);
    const tol = 14 / this.board.scale * this.board.dpr;
    const i = this.pts.findIndex((p) => dist(p, w) < tol);
    return { w, i };
  }

  down(e) {
    if (!this.active) return;
    const { w, i } = this.hit(e);
    if (i >= 0) { if (!(this.frame === 'relative' && i === 0)) this.drag = i; return; }
    this.pts.push(w);
    this.onChange();
  }

  move(e) {
    if (!this.active || this.drag == null) return;
    this.pts[this.drag] = this.board.toWorld(e.clientX, e.clientY);
    this.onChange();
  }

  dbl(e) {
    if (!this.active) return;
    const { i } = this.hit(e);
    if (i > 0 || (i === 0 && this.frame === 'absolute')) { this.pts.splice(i, 1); this.onChange(); }
  }

  playPreview() { this.preview = performance.now(); }

  draw(ctx, S, board) {
    if (!this.active) return;
    const d = board.dpr;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (this.frame === 'relative') {
      for (const [p, label] of [[REL_S, 'דובר'], [REL_T, 'נמען']]) {
        const s = S(p);
        ctx.beginPath(); ctx.arc(s.x, s.y, 16 * d, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = d; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = `${12 * d}px system-ui`; ctx.textAlign = 'center';
        ctx.fillText(label, s.x, s.y + 34 * d);
      }
      const a = S(REL_S), b = S(REL_T);
      ctx.setLineDash([4 * d, 6 * d]); ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    }
    if (this.pts.length > 1) {
      const sm = samplePath(this.pts, this.smooth);
      ctx.strokeStyle = '#ffe9c7'; ctx.lineWidth = 1.5 * d;
      ctx.beginPath(); sm.forEach((p, i) => { const s = S(p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.stroke();
      if (this.preview) {
        const u = (performance.now() - this.preview) / 2000;
        if (u > 1) this.preview = null;
        else {
          const s = S(pointAt(sm, u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2));
          ctx.beginPath(); ctx.arc(s.x, s.y, 14 * d, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
        }
      }
    }
    this.pts.forEach((p, i) => {
      const s = S(p);
      ctx.beginPath(); ctx.arc(s.x, s.y, 5 * d, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#ffffff' : '#ffe9c7'; ctx.fill();
    });
    ctx.restore();
  }
}

const round = (v) => Math.round(v * 1000) / 1000;
