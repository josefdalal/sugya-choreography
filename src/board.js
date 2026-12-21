// Board renderer: black sand disk, grooves left by the balls, link layer, balls, labels.
import { positionAt, isPresent, beatAt } from './motion.js';
import { sub, norm, perp, mul, bentMid } from './geometry.js';

const SAND_RES = 1; // trail canvas pixels per millimetre

export class Board {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = { labels: true, links: true, history: true, grooves: true };
    this.overlay = null; // function(ctx, toScreen) drawn on top (path editor)
    this.lastT = null;
    this.lastPos = {};
  }

  setScene(scene, timeline, radii) {
    this.scene = scene; this.timeline = timeline; this.radii = radii;
    this.R = scene.board.radius_mm;
    const size = Math.ceil(this.R * 2 * SAND_RES);
    this.sand = document.createElement('canvas');
    this.sand.width = this.sand.height = size;
    this.trail = document.createElement('canvas');
    this.trail.width = this.trail.height = size;
    this.drawSandTexture();
    this.rebuildTrails(0);
  }

  // ---- coordinates
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.scale = (Math.min(this.canvas.width, this.canvas.height) * 0.92) / (this.R * 2);
    this.cx = this.canvas.width / 2; this.cy = this.canvas.height / 2;
    this.dpr = dpr;
  }
  toScreen(p) { return { x: this.cx + p.x * this.scale, y: this.cy + p.y * this.scale }; }
  toWorld(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const x = (clientX - r.left) * this.dpr, y = (clientY - r.top) * this.dpr;
    return { x: (x - this.cx) / this.scale, y: (y - this.cy) / this.scale };
  }

  // ---- sand
  drawSandTexture() {
    const c = this.sand.getContext('2d');
    const n = this.sand.width;
    const img = c.createImageData(n, n);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const g = 14 + Math.random() * 16;
      d[i] = g; d[i + 1] = g - 1; d[i + 2] = g - 2; d[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }

  rakePattern(c, a0, a1) {
    const R = this.R * SAND_RES, o = R;
    c.save();
    c.beginPath(); c.moveTo(o, o); c.arc(o, o, R, a0, a1); c.closePath(); c.clip();
    c.clearRect(0, 0, 2 * R, 2 * R);
    c.strokeStyle = 'rgba(235,230,220,0.06)';
    c.lineWidth = 1.2;
    for (let rr = 22; rr < R; rr += 16) { c.beginPath(); c.arc(o, o, rr, 0, Math.PI * 2); c.stroke(); }
    c.restore();
  }

  groove(a, b, r) {
    if (!this.opts.grooves) return;
    const c = this.trail.getContext('2d');
    const d = sub(b, a);
    if (Math.abs(d.x) + Math.abs(d.y) < 0.3) return;
    const n = mul(perp(norm(d)), r * 0.55);
    const o = this.R;
    c.lineWidth = 1.1;
    c.strokeStyle = 'rgba(240,235,225,0.22)';
    for (const s of [1, -1]) {
      c.beginPath();
      c.moveTo(o + a.x + n.x * s, o + a.y + n.y * s);
      c.lineTo(o + b.x + n.x * s, o + b.y + n.y * s);
      c.stroke();
    }
    c.lineWidth = r * 0.9;
    c.strokeStyle = 'rgba(0,0,0,0.06)';
    c.beginPath(); c.moveTo(o + a.x, o + a.y); c.lineTo(o + b.x, o + b.y); c.stroke();
  }

  applyRake(t) {
    const tl = this.timeline;
    if (t <= tl.rakeStart) return;
    const p = Math.min(1, (t - tl.rakeStart) / (tl.rakeEnd - tl.rakeStart));
    const prev = this.rakeDone || 0;
    if (p <= prev) return;
    const base = -Math.PI / 2;
    this.rakePattern(this.trail.getContext('2d'), base + prev * Math.PI * 2, base + p * Math.PI * 2 + 0.01);
    this.rakeDone = p;
  }

  rebuildTrails(t) {
    this.rakePattern(this.trail.getContext('2d'), 0, Math.PI * 2);
    this.rakeDone = 0;
    const ids = this.scene.voices.map((v) => v.id);
    const step = 1 / 30;
    const prev = {};
    for (const id of ids) prev[id] = positionAt(this.timeline, id, 0);
    const until = Math.min(t, this.timeline.rakeStart);
    for (let s = step; s <= until; s += step) {
      for (const id of ids) {
        const p = positionAt(this.timeline, id, s);
        if (this.visible[id]) this.groove(prev[id], p, this.radii[id]);
        prev[id] = p;
      }
    }
    this.applyRake(t);
    this.lastPos = {};
    for (const id of ids) this.lastPos[id] = positionAt(this.timeline, id, t);
    this.lastT = t;
  }

  advance(t) {
    if (this.lastT === null || t < this.lastT || t - this.lastT > 0.5) { this.rebuildTrails(t); return; }
    if (t < this.timeline.rakeStart) {
      for (const v of this.scene.voices) {
        const p = positionAt(this.timeline, v.id, t);
        if (this.visible[v.id]) this.groove(this.lastPos[v.id], p, this.radii[v.id]);
        this.lastPos[v.id] = p;
      }
    }
    this.applyRake(t);
    this.lastT = t;
  }

  // ---- frame
  draw(t) {
    const { ctx, scale } = this;
    const c = this.toScreen({ x: 0, y: 0 });
    const Rs = this.R * scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // rim
    ctx.beginPath(); ctx.arc(c.x, c.y, Rs + 6 * this.dpr, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1 * this.dpr; ctx.stroke();

    // sand + grooves
    ctx.save();
    ctx.beginPath(); ctx.arc(c.x, c.y, Rs, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(this.sand, c.x - Rs, c.y - Rs, Rs * 2, Rs * 2);
    ctx.drawImage(this.trail, c.x - Rs, c.y - Rs, Rs * 2, Rs * 2);
    ctx.restore();

    const tl = this.timeline;
    const cur = beatAt(tl, t);
    const pos = {};
    for (const v of this.scene.voices) pos[v.id] = positionAt(tl, v.id, t);

    // link layer (stands in for the overhead projection)
    if (this.opts.links) {
      for (const b of tl.beats) {
        if (b.t0 > t) break;
        const isCur = b === cur && t <= b.t1 + 0.4;
        if (!isCur && !this.opts.history) continue;
        const prog = isCur ? Math.min(1, (t - b.t0) / 0.8) : 1;
        const alpha = isCur ? 0.75 * prog : 0.1;
        for (const id of b.beat.to || []) {
          if (!this.visible[id] || !this.visible[b.beat.speaker]) continue;
          this.link(pos[b.beat.speaker], pos[id], alpha, isCur ? prog : 1, b.beat.stance);
        }
      }
    }

    // balls
    for (const v of this.scene.voices) {
      if (!this.visible[v.id]) continue;
      const p = this.toScreen(pos[v.id]);
      const r = this.radii[v.id] * scale;
      const here = v.kind === 'text' ? t >= (tl.tracks[v.id][0]?.t0 ?? Infinity) && t < tl.rakeStart : isPresent(tl, v.id, t);
      const speaking = cur && t <= cur.t1 && cur.beat.speaker === v.id;
      ctx.globalAlpha = here ? 1 : 0.28;
      if (v.kind !== 'text') {
        ctx.beginPath(); ctx.arc(p.x + r * 0.18, p.y + r * 0.22, r * 1.02, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
      }
      if (v.kind === 'text') {
        const h = Math.max(4 * this.dpr, r);
        ctx.strokeStyle = '#f3efe6'; ctx.lineWidth = 1 * this.dpr;
        ctx.strokeRect(p.x - h, p.y - h, h * 2, h * 2);
      } else if (v.kind === 'heavenly') {
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#f3efe6'; ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.stroke();
      } else {
        const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cfc9bd');
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      }
      if (speaking) {
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 7 * this.dpr, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1 * this.dpr; ctx.stroke();
      }
      if (this.opts.labels && here) {
        ctx.font = `${12 * this.dpr}px system-ui, "Segoe UI", Arial, sans-serif`;
        ctx.fillStyle = speaking ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.55)';
        ctx.textAlign = 'center'; ctx.direction = 'rtl';
        ctx.fillText(v.name_he, p.x, p.y + r + 16 * this.dpr);
      }
      ctx.globalAlpha = 1;
    }

    if (this.overlay) this.overlay(ctx, (p) => this.toScreen(p), this);
  }

  // Stance sets the line: direct address and editorial solid, reported dashed, implicit dotted.
  link(a, b, alpha, prog, stance) {
    const { ctx } = this;
    const A = this.toScreen(a), B = this.toScreen(b);
    const M = bentMid(A, B, 0.18);
    const d = this.dpr;
    ctx.save();
    ctx.strokeStyle = `rgba(255,236,205,${alpha})`;
    ctx.lineWidth = (stance === 'direct_address' ? 1.6 : 1) * d;
    if (stance === 'reported') ctx.setLineDash([6 * d, 5 * d]);
    if (stance === 'implicit') ctx.setLineDash([1.5 * d, 4 * d]);
    ctx.beginPath();
    const N = 28;
    for (let i = 0; i <= N * prog; i++) {
      const u = i / N;
      const x = (1 - u) * (1 - u) * A.x + 2 * (1 - u) * u * M.x + u * u * B.x;
      const y = (1 - u) * (1 - u) * A.y + 2 * (1 - u) * u * M.y + u * u * B.y;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

