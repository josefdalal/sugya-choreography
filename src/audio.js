// Basic sound, for understanding rather than for the exhibition.
// Each voice has its own pitch: earlier generations lower, the anonymous Gemara higher,
// voices with no generation in Waxman's data highest. When a beat starts, the speaker sounds, then the addressee, and the
// interval between them follows the predicate family. Optionally each segment is read aloud in full.
import { chronoIndex } from './scene.js';

const SCALE = [0, 2, 4, 7, 9]; // pentatonic steps, so any two voices sit well together
const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Sound {
  constructor() {
    this.mode = 'both'; // 'off' | 'tones' | 'speech' | 'both'
    this.ctx = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.out = this.ctx.createGain();
    this.out.gain.value = 0.9;
    this.analyser = this.ctx.createAnalyser();
    this.out.connect(this.analyser);
    // a short feedback delay gives the tones some room without a reverb file
    const delay = this.ctx.createDelay(1);
    delay.delayTime.value = 0.23;
    const fb = this.ctx.createGain(); fb.gain.value = 0.28;
    const wet = this.ctx.createGain(); wet.gain.value = 0.35;
    this.out.connect(this.ctx.destination);
    this.out.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(this.ctx.destination);
  }

  setScene(scene) {
    this.pitch = {};
    this.kind = Object.fromEntries(scene.voices.map((v) => [v.id, v.kind]));
    for (const v of scene.voices) {
      let m;
      const ci = chronoIndex(v);
      if (v.kind !== 'text' && v.era !== 'stam' && ci == null) m = 84; // no generation in any source (D28)
      else if (v.kind === 'text') m = 79;
      else if (v.era === 'stam') m = 74;
      else {
        const i = Math.max(0, Math.min(14, ci - 1));
        m = 48 + 12 * Math.floor(i / 5) + SCALE[i % 5];
      }
      this.pitch[v.id] = m;
    }
  }

  tone(midi, at, dur, { type = 'sine', gain = 0.22, glideTo = null, detune = 0 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(midiToHz(midi), at);
    if (glideTo != null) o.frequency.exponentialRampToValueAtTime(midiToHz(glideTo), at + dur * 0.6);
    o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(this.out);
    o.start(at); o.stop(at + dur + 0.05);
  }

  click(at) {
    const c = this.ctx, n = c.createBufferSource(), g = c.createGain();
    const buf = c.createBuffer(1, c.sampleRate * 0.03, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    n.buffer = buf; g.gain.value = 0.25;
    n.connect(g); g.connect(this.out); n.start(at);
  }

  beat(b, voiceName) {
    if (this.mode === 'off') return;
    if (this.mode === 'tones' || this.mode === 'both') this.playTones(b);
  }

  // The whole segment is read, not just the cue (the act follows the text, D14).
  speakSegment(seg, rate = 1) {
    if (this.mode !== 'speech' && this.mode !== 'both') return;
    if (seg?.audio) { this.playFile(seg.audio.src, rate); return; }
    this.say(seg?.plain || '', rate);
  }

  // A recorded segment (Google he-IL voice, see data/audio/index.json).
  playFile(src, rate = 1) {
    this.stop();
    this.el = new Audio(src);
    this.el.playbackRate = Math.max(0.5, Math.min(4, rate));
    // A failed recording is reported, not swallowed (review E04). An AbortError only means the
    // reading was stopped before it began (pause, seek, next segment).
    this.el.play().catch((err) => {
      if (err?.name === 'AbortError') return;
      console.warn('recording failed', src, err);
      this.onError?.(src, err);
    });
    const el = this.el;
    el.addEventListener('error', () => { console.warn('recording missing', src); this.onError?.(src, el.error); }, { once: true });
  }

  playTones(b) {
    this.ensure();
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.02;
    const s = this.pitch[b.speaker] ?? 60;
    const to = b.to?.[0];
    const r = to != null ? (this.pitch[to] ?? 60) : null;
    const fam = (b.role || '').split('.')[0];
    const pred = b.role || '';
    this.tone(s, t, 1.4, { type: 'triangle' });
    if (r == null) return;
    if (pred === 'align.disputes_with') {
      // two voices at once, slightly apart: they beat against each other
      this.tone(s, t, 3.2, { gain: 0.16, detune: -9 });
      this.tone(r, t, 3.2, { gain: 0.16, detune: 9 });
    } else if (pred === 'align.rules_like') {
      this.tone(r, t + 0.35, 2.4); this.tone(r + 12, t + 0.35, 2.4, { gain: 0.12 });
    } else if (fam === 'challenge') {
      this.tone(s + 6, t + 0.18, 0.6, { type: 'square', gain: 0.07 }); // tritone: tension
      this.tone(r, t + 0.45, 1.0, { gain: 0.14 });
    } else if (fam === 'inquire') {
      this.tone(s, t + 0.25, 0.9, { glideTo: s + 5, gain: 0.16 }); // rising, like a question
      this.tone(r, t + 0.9, 1.0, { gain: 0.12 });
    } else if (fam === 'respond') {
      this.tone(r, t + 0.3, 1.2); this.tone(r + 7, t + 0.3, 1.6, { gain: 0.14 }); // fifth: resolution
    } else if (fam === 'transmit') {
      if (this.kind?.[to] === 'text') this.click(t + 0.35);
      [0.35, 0.65, 0.95].forEach((d, i) => this.tone(r, t + d, 0.5, { gain: 0.14 / (i + 1) })); // echo of the source
    } else {
      this.tone(r, t + 0.35, 1.2, { gain: 0.14 });
    }
  }

  say(text, rate = 1) {
    const ss = window.speechSynthesis;
    if (!ss) return;
    ss.cancel();
    if (!text) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'he-IL';
    const he = ss.getVoices().find((v) => v.lang?.toLowerCase().startsWith('he'));
    if (he) u.voice = he;
    u.rate = Math.max(0.5, Math.min(2, 0.95 * rate));
    ss.speak(u);
  }

  stop() { window.speechSynthesis?.cancel(); if (this.el) { this.el.pause(); this.el = null; } }

  // Called from a click: plays a short phrase right away and reports what the browser allows.
  test() {
    this.ensure();
    const st = [];
    if (!this.ctx) st.push('אין Web Audio בדפדפן');
    else {
      const t = this.ctx.currentTime + 0.05;
      [60, 64, 67, 72].forEach((m, i) => this.tone(m, t + i * 0.18, 0.8, { type: 'triangle' }));
      st.push('שמע: ' + ({ running: 'פעיל', suspended: 'מושהה', closed: 'סגור' }[this.ctx.state] || this.ctx.state));
    }
    const ss = window.speechSynthesis;
    if (!ss) st.push('אין הקראה בדפדפן');
    else {
      const he = ss.getVoices().find((v) => v.lang?.toLowerCase().startsWith('he'));
      st.push(he ? 'קול עברי: ' + he.name : 'לא נמצא קול עברי');
      const u = new SpeechSynthesisUtterance('אלו ואלו דברי אלהים חיים');
      u.lang = 'he-IL'; if (he) u.voice = he;
      ss.cancel(); ss.speak(u);
    }
    return st.join(' · ');
  }
}
