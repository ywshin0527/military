// Synthesised sound effects (WebAudio) + optional Korean TTS voices.
export class Audio {
  constructor() { this.ctx = null; this.voiceOn = true; }
  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(this.ctx.destination);
    // noise buffer
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._ambience();
  }
  _src(dur) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    s.start(this.ctx.currentTime, Math.random() * 1.5, dur); return s;
  }
  gunshot() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    // crack
    const n = this._src(0.5);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    const g = c.createGain(); g.gain.setValueAtTime(1.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    n.connect(hp).connect(g).connect(this.master);
    // body boom
    const n2 = this._src(0.8);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(1800, t); lp.frequency.exponentialRampToValueAtTime(120, t + 0.4);
    const g2 = c.createGain(); g2.gain.setValueAtTime(1.6, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    n2.connect(lp).connect(g2).connect(this.master);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
    const og = c.createGain(); og.gain.setValueAtTime(1.0, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(og).connect(this.master); o.start(t); o.stop(t + 0.3);
    // echo from the berm / hills
    const n3 = this._src(1.2);
    const bp = c.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 500;
    const g3 = c.createGain(); g3.gain.setValueAtTime(0, t); g3.gain.linearRampToValueAtTime(0.25, t + 0.12); g3.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    n3.connect(bp).connect(g3).connect(this.master);
  }
  click() { this._tick(2400, 0.05, 0.35); }
  _tick(f, d, v) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const n = this._src(d);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 3;
    const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    n.connect(bp).connect(g).connect(this.master);
  }
  hit() { // steel/target "tok"
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + 0.06;
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(380, t + 0.1);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.2);
  }
  targetFall() { this._tick(300, 0.25, 0.6); setTimeout(() => this._tick(180, 0.2, 0.4), 120); }
  casing() { setTimeout(() => { this._tick(5200, 0.04, 0.12); setTimeout(() => this._tick(6100, 0.03, 0.07), 90); }, 380); }
  step() { this._tick(420 + Math.random() * 200, 0.09, 0.16); }
  reload() { this._tick(1600, 0.06, 0.4); setTimeout(() => this._tick(900, 0.08, 0.5), 650); setTimeout(() => this._tick(2000, 0.06, 0.5), 1050); }
  blip() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.frequency.value = 880; const g = c.createGain();
    g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.15);
  }
  _ambience() {
    // soft wind + occasional morning birds
    const c = this.ctx;
    const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const g = c.createGain(); g.gain.value = 0.05;
    n.connect(lp).connect(g).connect(this.master); n.start();
    const bird = () => {
      const t = c.currentTime;
      const notes = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < notes; i++) {
        const o = c.createOscillator(); o.type = 'sine';
        const st = t + i * 0.13, f = 2600 + Math.random() * 1600;
        o.frequency.setValueAtTime(f, st); o.frequency.exponentialRampToValueAtTime(f * (0.7 + Math.random() * 0.6), st + 0.09);
        const gg = c.createGain(); gg.gain.setValueAtTime(0.0001, st); gg.gain.linearRampToValueAtTime(0.025, st + 0.02); gg.gain.exponentialRampToValueAtTime(0.0001, st + 0.1);
        o.connect(gg).connect(this.master); o.start(st); o.stop(st + 0.12);
      }
      setTimeout(bird, 2500 + Math.random() * 6000);
    };
    setTimeout(bird, 1500);
  }
  speak(text, who) {
    if (!this.voiceOn || !('speechSynthesis' in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/[()]/g, ''));
      u.lang = 'ko-KR';
      const voices = speechSynthesis.getVoices().filter(v => v.lang && v.lang.startsWith('ko'));
      if (voices.length) u.voice = voices[0];
      if (who === 'sergeant') { u.pitch = 0.75; u.rate = 1.0; }
      else if (who === 'player') { u.pitch = 1.1; u.rate = 1.1; }
      else { u.pitch = 1.0; u.rate = 0.95; }
      speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }
  stopVoice() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }
}
