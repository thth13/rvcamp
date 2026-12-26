// Все звуки синтезируются на лету, файлов нет.
export class Sound {
  constructor() { this.vol = 0.8; this.ctx = null; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.out = c.createGain(); this.out.gain.value = this.vol; const cmp = c.createDynamicsCompressor(); this.out.connect(cmp).connect(c.destination);
    const b = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.wind = this.loop(320, 'lowpass', 0.6); this.water = this.loop(700, 'bandpass', 0.7); this.fire = this.loop(900, 'bandpass', 0.5); this.fry = this.loop(5200, 'highpass', 0.4); this.roll = this.loop(260, 'lowpass', 0.8); this.whoosh = this.loop(800, 'bandpass', 1.2);
    this.eng = c.createGain(); this.eng.gain.value = 0; const f = this.engF = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; f.connect(this.eng).connect(this.out);
    this.osc = [1, 0.5, 1.51].map((m, i) => { const o = c.createOscillator(); o.type = i === 1 ? 'square' : 'sawtooth'; const g = c.createGain(); g.gain.value = [0.5, 0.35, 0.18][i]; o.connect(g).connect(f); o.start(); return [o, m]; });
    this.tap = this.loop(2400, 'bandpass', 0.6); this.rain = this.loop(3600, 'bandpass', 0.4); this.gas = this.loop(1500, 'bandpass', 0.5); this.rs = 0; this.rt = 0; this.nextBird = 2; this.nextCrick = 0; this.crack = 0;
  }
  loop(freq, type, q) { const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.out); s.start(0, Math.random()); return { f, g }; }
  setVol(v) { this.vol = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  tone(f0, f1, dur, vol, type = 'sine', when = 0, pan = 0) {
    if (!this.ctx || vol < 0.002) return; const c = this.ctx, t = c.currentTime + when, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(Math.max(20, f0), t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.012, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); let n = o.connect(g); if (pan) { const p = c.createStereoPanner(); p.pan.value = pan; n = n.connect(p); } n.connect(this.out); o.start(t); o.stop(t + dur + 0.02);
  }
  hiss(freq, dur, vol, type = 'bandpass', q = 1, when = 0, f1) {
    if (!this.ctx || vol < 0.002) return; const c = this.ctx, t = c.currentTime + when, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
  }
  play(n, v = 1, x = 0) {
    if (!this.ctx || v < 0.01) return; const r = () => 0.92 + Math.random() * 0.16;
    switch (n) {
      case 'open': this.hiss(5200, 0.28, 0.3 * v, 'highpass'); this.tone(1900 * r(), 700, 0.05, 0.2 * v, 'square'); break;
      case 'cap': this.tone(2600 * r(), 1400, 0.06, 0.22 * v, 'triangle'); this.hiss(4200, 0.2, 0.16 * v, 'highpass'); this.tone(3900, 3300, 0.12, 0.05 * v, 'sine', 0.22); break;
      case 'sip': for (let i = 0; i < 3; i++) { this.tone(190 * r(), 330, 0.1, 0.2 * v, 'sine', 0.22 + i * 0.17); this.hiss(500, 0.07, 0.06 * v, 'lowpass', 1, 0.2 + i * 0.17); } break;
      case 'burp': this.tone(120, 62, 0.5, 0.28 * v, 'sawtooth'); this.hiss(260, 0.4, 0.14 * v, 'lowpass', 3); break;
      case 'bite': for (let i = 0; i < 4; i++) this.hiss(1500 * r(), 0.06, 0.16 * v, 'bandpass', 1.5, i * 0.11); break;
      case 'grab': this.hiss(900, 0.07, 0.12 * v, 'bandpass'); this.tone(300, 420, 0.05, 0.06 * v); break;
      case 'put': this.tone(210 * r(), 110, 0.08, 0.2 * v); this.hiss(600, 0.05, 0.1 * v, 'lowpass'); break;
      case 'throw': this.hiss(500, 0.28, 0.2 * v, 'bandpass', 1.5, 0, 1700); break;
      case 'thud': this.tone(110 * r(), 42, 0.24, 0.6 * v * (0.3 + x)); this.hiss(300, 0.12, 0.3 * v * (0.3 + x), 'lowpass'); break;
      case 'tin': for (const f of [2100, 3350, 4700]) this.tone(f * r(), f * 0.93, 0.09, 0.06 * v * (0.3 + x), 'triangle'); this.hiss(3500, 0.04, 0.12 * v * x, 'highpass'); break;
      case 'glass': for (const f of [2900, 4300, 6100]) this.tone(f * r(), f * 0.98, 0.16, 0.05 * v * (0.3 + x)); break;
      case 'soft': this.hiss(420, 0.09, 0.16 * v * (0.3 + x), 'lowpass'); break;
      case 'knock': this.tone(150, 38, 0.35, 0.9 * v); this.hiss(500, 0.16, 0.4 * v, 'lowpass'); this.tone(520 * r(), 240, 0.22, 0.1 * v, 'triangle', 0.06); break;
      case 'splash': this.hiss(900, 0.6, 0.5 * v, 'bandpass', 0.6, 0, 350); this.hiss(2600, 0.35, 0.16 * v, 'highpass', 1, 0.05); break;
      case 'sizzle': this.hiss(5200, 0.9, 0.24 * v, 'highpass'); break;
      case 'ignite': this.hiss(300, 0.7, 0.4 * v, 'lowpass', 1, 0, 1600); break;
      case 'horn': for (const f of [311, 392, 466]) this.tone(f, f * 0.995, 0.75, 0.13 * v, 'sawtooth'); break;
      case 'click': this.tone(1500, 900, 0.03, 0.14 * v, 'square'); break;
      case 'cloth': this.hiss(700, 0.22, 0.16 * v, 'bandpass', 0.8, 0, 1500); break;
      case 'step': this.hiss(x ? 1100 : 480, 0.06, 0.05 * v, x ? 'bandpass' : 'lowpass', 0.8); break;
      case 'good': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.24, 0.1 * v, 'triangle', i * 0.075)); break;
      case 'bad': this.tone(300, 170, 0.4, 0.12 * v, 'triangle'); break;
      case 'door': this.tone(180, 90, 0.09, 0.3 * v); this.hiss(700, 0.1, 0.25 * v, 'lowpass'); this.tone(900, 700, 0.03, 0.08 * v, 'square', 0.07); break;
      case 'flush': this.hiss(500, 2.4, 0.5 * v, 'bandpass', 0.7, 0, 1300); this.hiss(250, 2.8, 0.4 * v, 'lowpass', 2, 0.3, 90); this.tone(90, 60, 0.6, 0.2 * v, 'sine', 2.1); break;
      case 'ui': this.tone(520, 680, 0.06, 0.07 * v, 'triangle'); break;
      case 'join': this.tone(440, 440, 0.1, 0.09 * v, 'triangle'); this.tone(660, 660, 0.16, 0.09 * v, 'triangle', 0.1); break;
      case 'lezg': { // доул и гармошка, 6/8
        const b = 0.133, mel = [659, 698, 784, 698, 659, 587, 659, 523, 494, 523, 587, 659, 880, 784, 698, 659, 698, 587, 659, 587, 523, 494, 440, 440];
        for (let i = 0; i < 24; i++) { const a = i % 6 === 0 || i % 6 === 3; this.tone(a ? 150 : 330, a ? 62 : 210, a ? 0.16 : 0.07, (a ? 0.4 : 0.13) * v, 'sine', i * b); if (!a) this.hiss(1900, 0.04, 0.09 * v, 'bandpass', 1, i * b); this.tone(mel[i], mel[i], b * 0.95, 0.055 * v, 'sawtooth', i * b); this.tone(mel[i] * 1.004, mel[i], b * 0.95, 0.04 * v, 'square', i * b); } break;
      }
    }
  }
  /** s: { fire, fry, shore, rv, speed, gas, on, night, spin } — близости 0..1 */
  ambient(dt, s) {
    if (!this.ctx) return; const t = this.ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.12);
    set(this.wind.g.gain, 0.05 + 0.02 * Math.sin(t * 0.3) + Math.min(0.12, Math.abs(s.speed) * 0.006 * s.rv)); set(this.water.g.gain, s.shore * (0.028 + 0.02 * Math.sin(t * 0.9))); set(this.fire.g.gain, s.fire * 0.05); set(this.fry.g.gain, s.fry * 0.07);
    const sp = Math.abs(s.speed); set(this.eng.gain, s.on ? s.rv * (0.1 + Math.abs(s.gas) * 0.07) : 0); const hz = 34 + (sp % 7.5) * 5.5 + Math.min(sp, 15) * 1.4 + Math.abs(s.gas) * 7; for (const [o, m] of this.osc) o.frequency.setTargetAtTime(hz * m * 1.5, t, 0.07); set(this.engF.frequency, 220 + sp * 26 + Math.abs(s.gas) * 260);
    set(this.roll.g.gain, s.rv * Math.min(0.2, sp * 0.016)); set(this.whoosh.g.gain, s.spin * (0.1 + 0.09 * Math.sin(t * 24))); 
    set(this.tap.g.gain, (s.tap || 0) * 0.07); set(this.rain.g.gain, (s.shower || 0) * 0.1); set(this.gas.g.gain, (s.gasOn || 0) * 0.025);
    if (s.radio > 0.02 && t > this.rt - 0.1) { // радио: простая дорожная песенка по кругу
      const w = Math.max(0, this.rt - t), i = this.rs++ % 64, bar = i >> 3, ch = [[196, 247, 294], [165, 196, 247], [131, 165, 196], [147, 185, 220]][(bar >> 1) % 4], v = s.radio, mel = [0, 0, 494, 0, 587, 0, 494, 440, 392, 0, 0, 440, 494, 0, 0, 0, 0, 0, 392, 0, 440, 0, 392, 330, 294, 0, 0, 330, 392, 0, 440, 0];
      this.rt = (this.rt < t ? t : this.rt) + 0.2; if (i % 4 === 0) this.tone(ch[0] / 2, ch[0] / 2, 0.34, 0.13 * v, 'triangle', w); if (i % 2) for (const f of ch) this.tone(f * 2, f * 2, 0.14, 0.022 * v, 'sawtooth', w); if (i % 8 === 4) this.hiss(1800, 0.09, 0.07 * v, 'bandpass', 0.8, w); if (i % 2 === 0) this.hiss(7000, 0.03, 0.03 * v, 'highpass', 1, w); const m = mel[i % 32]; if (m) this.tone(m, m * 0.998, 0.3, 0.05 * v, 'square', w);
    } else if (s.radio <= 0.02) { this.rs = 0; this.rt = 0; }
    if ((this.crack -= dt) < 0) { this.crack = 0.05 + Math.random() * 0.4; this.hiss(1800 + Math.random() * 2500, 0.03, s.fire * 0.16 * Math.random(), 'bandpass', 2); }
    if (s.night < 0.6 && (this.nextBird -= dt) < 0) { this.nextBird = 2 + Math.random() * 7; const f = 2300 + Math.random() * 1900, n = 2 + (Math.random() * 4 | 0), p = Math.random() * 1.6 - 0.8; for (let i = 0; i < n; i++) this.tone(f * (1 + Math.random() * 0.25), f * (0.8 + Math.random() * 0.5), 0.09, 0.018, 'sine', i * 0.13, p); }
    if (s.night > 0.6 && (this.nextCrick -= dt) < 0) { this.nextCrick = 0.5 + Math.random() * 0.7; const p = Math.random() * 1.6 - 0.8; for (let i = 0; i < 4; i++) this.tone(4300, 4250, 0.035, 0.012, 'triangle', i * 0.055, p); }
  }
}
