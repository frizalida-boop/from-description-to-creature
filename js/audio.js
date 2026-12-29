// Звуки синтезируются на лету (WebAudio), без файлов.
'use strict';

G.Audio = {
  ctx: null, master: null, volume: 0.6, musicNode: null,
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    return true;
  },
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; },
  tone(freq, dur, type, vol, slide, delay) {
    if (!this.ensure() || this.volume <= 0) return;
    const c = this.ctx, t = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  },
  noise(dur, vol, filterFreq) {
    if (!this.ensure() || this.volume <= 0) return;
    const c = this.ctx, t = c.currentTime;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq || 2000;
    const g = c.createGain(); g.gain.value = vol || 0.2;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  },
  play(name, pitch) {
    const p = pitch || 1;
    switch (name) {
      case 'hit': this.noise(0.12, 0.25, 1800 * p); this.tone(320 * p, 0.12, 'triangle', 0.18, 0.5); break;
      case 'hurt': this.tone(260 * p, 0.2, 'square', 0.08, 0.6); this.noise(0.1, 0.15, 900); break;
      case 'swing': this.noise(0.08, 0.08, 3500); break;
      case 'jump': this.tone(300 * p, 0.15, 'sine', 0.12, 1.8); break;
      case 'ability': this.tone(500 * p, 0.25, 'sine', 0.15, 2.2); this.tone(750 * p, 0.25, 'triangle', 0.08, 1.6, 0.05); break;
      case 'blink': this.tone(1200, 0.18, 'sine', 0.12, 0.3); this.tone(400, 0.18, 'sine', 0.1, 3, 0.08); break;
      case 'fire': this.noise(0.5, 0.25, 900); break;
      case 'roar': this.tone(110, 0.6, 'sawtooth', 0.12, 0.7); this.noise(0.5, 0.1, 500); break;
      case 'heal': [523, 659, 784].forEach((f, i) => this.tone(f, 0.3, 'sine', 0.1, 1, i * 0.08)); break;
      case 'friend': [659, 784, 988, 1319].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.1, 1, i * 0.09)); break;
      case 'eat': this.tone(600, 0.08, 'square', 0.06, 0.8); this.tone(500, 0.08, 'square', 0.06, 0.8, 0.1); break;
      case 'pickup': this.tone(880, 0.12, 'sine', 0.1, 1.5); break;
      case 'levelup': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.12, 1, i * 0.1)); break;
      case 'defeat': [600, 500, 400, 700].forEach((f, i) => this.tone(f, 0.18, 'sine', 0.1, 1, i * 0.07)); break;
      case 'discover': [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.08, 1, i * 0.12)); break;
      case 'ui': this.tone(700, 0.06, 'sine', 0.07, 1.2); break;
      case 'warn': this.tone(200, 0.2, 'square', 0.06, 0.9); break;
    }
  },
  // Взмахи крыльев: перья шуршат, перепонки хлопают, насекомые жужжат; свист в пике.
  wing(kind, vol, size) {
    const v = vol || 0.5, sz = Math.max(0.4, size || 1);
    if (kind === 'insect') this.tone(150 / Math.sqrt(sz), 0.3, 'sawtooth', 0.025 * v, 1.05);
    else if (kind === 'membrane') { this.noise(0.16, 0.13 * v, 420 / Math.sqrt(sz)); this.tone(85 / Math.sqrt(sz), 0.12, 'sine', 0.09 * v, 0.6); }
    else if (kind === 'whoosh') this.noise(0.9, 0.12 * v, 2600);
    else this.noise(0.13, 0.09 * v, 1500 / Math.sqrt(sz));
  },
  // Тихий фон леса: гул и редкие «птичьи» трели.
  startAmbient() {
    if (!this.ensure() || this.ambientOn) return;
    this.ambientOn = true;
    const c = this.ctx;
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = 'sine'; o.frequency.value = 55; o2.type = 'sine'; o2.frequency.value = 82.5;
    f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = 0.035;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(this.master);
    o.start(); o2.start();
    this.ambientTimer = setInterval(() => {
      if (Math.random() < 0.5) { const base = 900 + Math.random() * 900; this.tone(base, 0.12, 'sine', 0.025, 1.3); this.tone(base * 1.2, 0.1, 'sine', 0.02, 1.2, 0.15); }
    }, 2500);
  },
};
