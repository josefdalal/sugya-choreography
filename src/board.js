// Board renderer: black sand disk, neon traces left by the balls, link layer, balls, labels.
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
    // one hue per voice, spread evenly around the colour wheel
    const solid = scene.voices.filter((v) => v.kind !== 'text');
    this.hues = Object.fromEntries(solid.map((v, i) => [v.id, Math.round((i * 360) / solid.length + 15) % 360]));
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

  // Trace of each ball: one neon line in the voice's own colour, partly transparent.
  // Additive blending makes crossings and repeated passes glow brighter.
  groove(a, b, r, id) {
    if (!this.opts.grooves) return;
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) + Math.abs(dy) < 0.3) return;
    const c = this.trail.getContext('2d');
    const o = this.R;
    const hue = this.hues?.[id] ?? 40;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(o + a.x, o + a.y); c.lineTo(o + b.x, o + b.y);
    c.strokeStyle = `hsla(${hue},100%,60%,0.035)`; c.lineWidth = 14; c.stroke();
    c.strokeStyle = `hsla(${hue},100%,65%,0.16)`; c.lineWidth = 3; c.stroke();
    c.restore();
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
        if (this.visible[id]) this.groove(prev[id], p, this.radii[id], id);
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
        if (this.visible[v.id]) this.groove(this.lastPos[v.id], p, this.radii[v.id], v.id);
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

    this.drawGuides();
    const tl = this.timeline;
    const cur = beatAt(tl, t);
    const pos = {};
    for (const v of this.scene.voices) pos[v.id] = positionAt(tl, v.id, t);

    // link layer (stands in for the overhead projection)
    if (this.opts.links) {
      for (const b of tl.beats) {
        if (b.t0 > t) break;
        const isCur = b === cur && t <= b.t1 + 0.4;
        if (!isCur && !this.opts.history && t < (tl.end ?? Infinity)) continue;
        const prog = isCur ? Math.min(1, (t - b.t0) / 0.8) : 1;
        const alpha = isCur ? 0.75 * prog : t >= (tl.end ?? Infinity) ? 0.38 : 0.1; // at the end: the whole diagram
        for (const id of b.beat.to || []) {
          if (!this.visible[id] || !this.visible[b.beat.speaker]) continue;
          // In the dispute reading a ruling ends on the dispute itself, not on a person.
          const end = this.layoutInfo?.disputeCenter && b.beat.role === 'align.rules_like' ? this.layoutInfo.disputeCenter : pos[id];
          const undone = b.beat.role === 'align.rules_like' && tl.beats.find((x) => x.overturns === b.beat.speaker && x.t0 > b.t0 && x.t0 <= t);
          const dim = this.focus && b.beat.speaker !== this.focus && id !== this.focus ? 0.2 : 1;
          this.link(pos[b.beat.speaker], end, (undone ? alpha * 0.6 : alpha) * dim, isCur ? prog : 1, undone ? 'implicit' : b.beat.stance);
          if (undone) this.cross(pos[b.beat.speaker], end);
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
      ctx.globalAlpha = (here ? 1 : 0.28) * (this.focus && this.focus !== v.id ? 0.3 : 1);
      if (v.kind !== 'text') {
        ctx.beginPath(); ctx.arc(p.x + r * 0.18, p.y + r * 0.22, r * 1.02, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
      }
      if (v.kind === 'text') {
        const h = Math.max(4 * this.dpr, r);
        ctx.strokeStyle = '#f3efe6'; ctx.lineWidth = 1 * this.dpr;
        ctx.strokeRect(p.x - h, p.y - h, h * 2, h * 2);
      } else if (v.kind === 'unnamed' || v.kind === 'anonymous') {
        // Waxman's unnamed_person: dashed ring; anonymous_voice: solid ring
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        if (v.kind === 'unnamed') ctx.setLineDash([r * 0.35, r * 0.25]);
        ctx.strokeStyle = '#f3efe6'; ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
        // generation unknown (D28): an amber ball, so the gap in the knowledge stays visible
        if (v.genUnknown) { g.addColorStop(0, '#ffe2a6'); g.addColorStop(1, '#c4913a'); }
        else { g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cfc9bd'); }
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
        if (v.kind === 'group') { // Waxman's group: a ball with an inner ring
          ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = Math.max(1, r * 0.08); ctx.stroke();
        }
      }
      if (speaking) {
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 7 * this.dpr, 0, Math.PI * 2);
        ctx.strokeStyle = `hsla(${this.hues?.[v.id] ?? 40},100%,65%,0.85)`; ctx.lineWidth = 1.5 * this.dpr; ctx.stroke();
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

  drawGuides() {
    const g = this.layoutInfo?.guides || [];
    const { ctx } = this, d = this.dpr;
    ctx.save();
    ctx.font = `${11 * d}px system-ui, "Segoe UI", Arial, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.textAlign = 'center';
    for (const x of g) {
      if (x.type === 'ring') {
        const c = this.toScreen({ x: 0, y: 0 });
        ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.lineWidth = d; ctx.setLineDash([2 * d, 6 * d]);
        ctx.beginPath(); ctx.arc(c.x, c.y, x.r * this.scale, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        const p = this.toScreen({ x: 0, y: x.r });
        ctx.fillText(x.label, p.x, p.y - 4 * d);
      } else if (x.type === 'axis') {
        const a = this.toScreen(x.a), b = this.toScreen(x.b);
        ctx.strokeStyle = 'rgba(255,255,255,0.1)'; ctx.lineWidth = d;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      } else if (x.type === 'dispute') {
        const p = this.toScreen(x.p);
        ctx.strokeStyle = 'rgba(255,236,205,0.5)'; ctx.lineWidth = d; ctx.setLineDash([3 * d, 3 * d]);
        ctx.beginPath(); ctx.arc(p.x, p.y, 16 * d, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        // the label sits above the point, so the side that rises into the dispute keeps its own name below
        ctx.fillText(x.label, p.x, p.y - 22 * d);
      }
    }
    ctx.restore();
  }

  // Stance sets the line: direct address and editorial solid, reported dashed, implicit dotted.
  // a rejected ruling: a small cross on the middle of its line
  cross(a, b) {
    const ctx = this.ctx, m = this.toScreen({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), k = 7;
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.5; ctx.beginPath();
    ctx.moveTo(m.x - k, m.y - k); ctx.lineTo(m.x + k, m.y + k); ctx.moveTo(m.x + k, m.y - k); ctx.lineTo(m.x - k, m.y + k);
    ctx.stroke(); ctx.restore();
  }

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

