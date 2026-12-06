'use strict';
// ── synthesized sound and a slow, generative score ───────────────
const Sound = {
  ctx: null, master: null, sfxG: null, musG: null, last: {}, vol: { sfx: 0.7, music: 0.45 }, musicOn: false, nextBar: 0, bar: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      this.ctx = new C();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(this.ctx.destination);
      this.sfxG = this.ctx.createGain(); this.sfxG.gain.value = this.vol.sfx; this.sfxG.connect(this.master);
      this.musG = this.ctx.createGain(); this.musG.gain.value = this.vol.music * 0.5; this.musG.connect(this.master);
      // shared reverb-ish delay for the score
      this.dly = this.ctx.createDelay(1.0); this.dly.delayTime.value = 0.42;
      const fb = this.ctx.createGain(); fb.gain.value = 0.38; const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
      this.dly.connect(lp); lp.connect(fb); fb.connect(this.dly); lp.connect(this.musG);
      const nb = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate), d = nb.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = nb;
    } catch (e) { this.ctx = null; }
  },
  setVol(kind, v) { this.vol[kind] = v; if (!this.ctx) return; (kind === 'sfx' ? this.sfxG : this.musG).gain.value = kind === 'sfx' ? v : v * 0.5; },
  tone(f, dur, { type = 'sine', vol = 0.2, slide = 0, attack = 0.005, at = 0, dest } = {}) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfxG); o.start(t); o.stop(t + dur + 0.05);
  },
  noise(dur, { vol = 0.2, freq = 1200, q = 1, type = 'bandpass', at = 0, slide = 0 } = {}) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (slide) f.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfxG); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  },
  play(k, gain = 1) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - (this.last[k] || 0) < 0.06) return; this.last[k] = now;
    const v = gain;
    switch (k) {
      case 'click': this.tone(880, 0.05, { type: 'triangle', vol: 0.06 * v }); break;
      case 'select': this.tone(520, 0.08, { type: 'triangle', vol: 0.07 * v }); this.tone(780, 0.08, { type: 'triangle', vol: 0.05 * v, at: 0.04 }); break;
      case 'order': this.tone(330, 0.09, { type: 'triangle', vol: 0.07 * v, slide: 1.3 }); break;
      case 'error': this.tone(180, 0.18, { type: 'square', vol: 0.04 * v, slide: 0.8 }); break;
      case 'forge': this.tone(70, 0.6, { type: 'sine', vol: 0.3 * v, slide: 0.7 }); this.noise(0.4, { vol: 0.12 * v, freq: 400, slide: 3 }); this.tone(440, 0.3, { type: 'triangle', vol: 0.04 * v, at: 0.1 }); break;
      case 'collect': this.tone(1200, 0.12, { vol: 0.05 * v, slide: 1.5 }); this.tone(1600, 0.1, { vol: 0.03 * v, at: 0.05 }); break;
      case 'transform': [392, 494, 587, 784].forEach((f, i) => this.tone(f, 0.5, { type: 'triangle', vol: 0.05 * v, at: i * 0.09 })); this.noise(1.2, { vol: 0.05 * v, freq: 3000, slide: 0.3, q: 4 }); break;
      case 'raise': [196, 247, 294, 392].forEach((f, i) => this.tone(f, 1.2, { type: 'sawtooth', vol: 0.03 * v, at: i * 0.12, attack: 0.05 })); this.tone(55, 1.5, { vol: 0.3 * v, slide: 0.8 }); break;
      case 'hit': this.noise(0.08, { vol: 0.12 * v, freq: 900 + Math.random() * 600, q: 2 }); this.tone(140, 0.08, { type: 'square', vol: 0.03 * v, slide: 0.6 }); break;
      case 'arrow': case 'bolt': this.noise(0.12, { vol: 0.06 * v, freq: 3000, slide: 0.5, q: 3 }); break;
      case 'orb': case 'ray': this.tone(900, 0.2, { type: 'sine', vol: 0.05 * v, slide: 0.5 }); break;
      case 'bile': this.noise(0.25, { vol: 0.08 * v, freq: 500, q: 6, slide: 0.5 }); break;
      case 'boulder': this.tone(120, 0.25, { type: 'triangle', vol: 0.08 * v, slide: 0.6 }); break;
      case 'impact': this.noise(0.1, { vol: 0.07 * v, freq: 700, q: 1 }); break;
      case 'death': this.tone(200, 0.35, { type: 'sawtooth', vol: 0.04 * v, slide: 0.4 }); this.noise(0.2, { vol: 0.06 * v, freq: 400 }); break;
      case 'crumble': this.noise(0.35, { vol: 0.12 * v, freq: 300, q: 0.7, slide: 0.5 }); break;
      case 'collapse': this.noise(1.4, { vol: 0.3 * v, freq: 200, q: 0.5, type: 'lowpass', slide: 0.4 }); this.tone(45, 1.5, { vol: 0.4 * v, slide: 0.6 }); break;
      case 'spell': this.noise(0.9, { vol: 0.08 * v, freq: 2000, q: 8, slide: 0.4 }); [523, 659, 784].forEach((f, i) => this.tone(f, 0.8, { vol: 0.04 * v, at: i * 0.05 })); break;
      case 'boom': this.noise(0.8, { vol: 0.25 * v, freq: 300, q: 0.6, type: 'lowpass' }); this.tone(60, 0.7, { vol: 0.3 * v, slide: 0.5 }); break;
      case 'capture': [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.6, { type: 'triangle', vol: 0.05 * v, at: i * 0.1 })); break;
      case 'research': [523, 784, 1046].forEach((f, i) => this.tone(f, 0.7, { type: 'sine', vol: 0.06 * v, at: i * 0.08 })); break;
      case 'alert': this.tone(392, 0.25, { type: 'triangle', vol: 0.08 * v }); this.tone(311, 0.35, { type: 'triangle', vol: 0.08 * v, at: 0.2 }); break;
      case 'victory': [262, 330, 392, 523, 659, 784].forEach((f, i) => this.tone(f, 1.6, { type: 'triangle', vol: 0.07, at: i * 0.15, attack: 0.03 })); break;
      case 'defeat': [392, 349, 311, 262, 196].forEach((f, i) => this.tone(f, 1.6, { type: 'sawtooth', vol: 0.03, at: i * 0.3, attack: 0.05 })); break;
    }
  },
  // A slow modal progression; pad + soft plucked notes + low drone. Designed to sit underneath play for hours.
  startMusic() { this.musicOn = true; if (this.ctx) this.nextBar = this.ctx.currentTime + 0.2; },
  stopMusic() { this.musicOn = false; },
  tick() {
    const c = this.ctx; if (!c || !this.musicOn || this.vol.music <= 0) return;
    if (c.currentTime < this.nextBar - 0.3) return;
    const prog = [[50, 57, 62, 65], [46, 53, 58, 62], [48, 55, 60, 64], [45, 52, 57, 61], [50, 57, 62, 69], [43, 50, 55, 58], [41, 48, 53, 57], [45, 52, 57, 64]];
    const ch = prog[this.bar % prog.length], t0 = this.nextBar, bar = 6.4;
    const hz = m => 440 * Math.pow(2, (m - 69) / 12);
    // pad
    for (const m of ch.slice(1)) for (const det of [-4, 4]) {
      const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
      f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 0.5;
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.018, t0 + 2.2); g.gain.linearRampToValueAtTime(0.012, t0 + bar - 1); g.gain.linearRampToValueAtTime(0.0001, t0 + bar + 1.2);
      o.connect(f); f.connect(g); g.connect(this.musG); o.start(t0); o.stop(t0 + bar + 1.3);
    }
    // drone
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = hz(ch[0] - 12);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.08, t0 + 1.5); g.gain.linearRampToValueAtTime(0.0001, t0 + bar + 0.8);
    o.connect(g); g.connect(this.musG); o.start(t0); o.stop(t0 + bar + 1);
    // plucks: sparse arpeggio, sent to the echo
    const pool = [...ch.slice(1), ch[1] + 12, ch[2] + 12];
    for (let k = 0; k < 8; k++) {
      if (Math.random() < 0.45) continue;
      const at = t0 + k * (bar / 8) + (Math.random() - 0.5) * 0.04, m = pool[(Math.random() * pool.length) | 0] + 12;
      const p = c.createOscillator(), pg = c.createGain();
      p.type = 'triangle'; p.frequency.value = hz(m);
      pg.gain.setValueAtTime(0.0001, at); pg.gain.exponentialRampToValueAtTime(0.05, at + 0.01); pg.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
      p.connect(pg); pg.connect(this.musG); pg.connect(this.dly); p.start(at); p.stop(at + 1.7);
    }
    this.nextBar += bar; this.bar++;
  },
};
