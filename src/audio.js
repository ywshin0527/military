// Synthesised sound effects (WebAudio).
export class Audio {
  constructor() { this.ctx = null; }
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
  // vol < 1: farther away (quieter and muffled)
  gunshot(vol = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    let out = this.master;
    if (vol < 1) {
      out = c.createGain(); out.gain.value = vol;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900 + vol * 2500;
      out.connect(lp).connect(this.master); // (was wired back into itself, so distant shots were silent)
    }
    // crack
    const n = this._src(0.5);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    const g = c.createGain(); g.gain.setValueAtTime(1.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    n.connect(hp).connect(g).connect(out);
    // body boom
    const n2 = this._src(0.8);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(1800, t); lp.frequency.exponentialRampToValueAtTime(120, t + 0.4);
    const g2 = c.createGain(); g2.gain.setValueAtTime(1.6, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    n2.connect(lp).connect(g2).connect(out);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
    const og = c.createGain(); og.gain.setValueAtTime(1.0, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.3);
    // echo from the berm / hills
    const n3 = this._src(1.2);
    const bp = c.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 500;
    const g3 = c.createGain(); g3.gain.setValueAtTime(0, t); g3.gain.linearRampToValueAtTime(0.25, t + 0.12); g3.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    n3.connect(bp).connect(g3).connect(out);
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
  // automatic burst ("두두두두")
  burst(n = 5, vol = 0.5, gap = 0.1) { for (let i = 0; i < n; i++) setTimeout(() => this.gunshot(vol * (0.85 + Math.random() * 0.3)), i * gap * 1000); }
  // boar growl ("크르르르"): low grunt with fast tremolo
  growl(dur = 1.4, vol = 0.6) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(95, t); o.frequency.linearRampToValueAtTime(70, t + dur);
    const n = this._src(dur + 0.1);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 320; bp.Q.value = 1.2;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    const trem = c.createGain(); trem.gain.value = 0;
    const lfo = c.createOscillator(); lfo.frequency.value = 26; const lg = c.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(trem.gain);
    const env = c.createGain(); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(vol, t + 0.15); env.gain.setValueAtTime(vol, t + dur * 0.7); env.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(lp).connect(trem); n.connect(bp).connect(trem); trem.connect(env).connect(this.master);
    o.start(t); o.stop(t + dur + 0.05); lfo.start(t); lfo.stop(t + dur + 0.05);
  }
  // pained squeal when hit
  squeal(vol = 0.35) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sawtooth'; const f = 700 + Math.random() * 300;
    o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.5, t + 0.08); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.32);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 2;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(bp).connect(g).connect(this.master); o.start(t); o.stop(t + 0.4);
  }
  // body impact (boar rams someone)
  impact() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    const g = c.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.32);
    this._tick(250, 0.2, 0.7);
  }
  // fanfare for a promotion
  promote() {
    if (!this.ctx) return;
    const c = this.ctx; let t = c.currentTime + 0.05;
    for (const [f, d] of [[523.25, .14], [659.25, .14], [784, .14], [1046.5, .5]]) {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.25);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + d + 0.3); t += d;
    }
  }
  // referee whistle (호루라기): shrill tone with a fast pea trill
  whistle(dur = 1.1, n = 2) {
    if (!this.ctx) return;
    const c = this.ctx;
    for (let k = 0; k < n; k++) {
      const t = c.currentTime + k * (dur + 0.18), d = k === n - 1 ? dur * 1.3 : dur;
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 2650;
      const lfo = c.createOscillator(); lfo.frequency.value = 32; const lg = c.createGain(); lg.gain.value = 160; lfo.connect(lg).connect(o.frequency);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2700; bp.Q.value = 3;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 0.03); g.gain.setValueAtTime(0.22, t + d - 0.06); g.gain.linearRampToValueAtTime(0, t + d);
      o.connect(bp).connect(g).connect(this.master); o.start(t); o.stop(t + d + 0.02); lfo.start(t); lfo.stop(t + d + 0.02);
    }
  }
  // artillery / grenade blast: deep boom + crackle, muffled with distance
  explosion(vol = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const out = c.createGain(); out.gain.value = Math.min(1.4, vol * 1.3);
    const lpo = c.createBiquadFilter(); lpo.type = 'lowpass'; lpo.frequency.value = 400 + vol * 3600; out.connect(lpo).connect(this.master);
    const n = this._src(2.0);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2600, t); lp.frequency.exponentialRampToValueAtTime(90, t + 1.6);
    const g = c.createGain(); g.gain.setValueAtTime(2.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
    n.connect(lp).connect(g).connect(out);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.7);
    const og = c.createGain(); og.gain.setValueAtTime(1.6, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.connect(og).connect(out); o.start(t); o.stop(t + 1);
    for (let i = 0; i < 6; i++) setTimeout(() => this._tick(800 + Math.random() * 2500, 0.05, 0.25 * vol), 120 + Math.random() * 700);
  }
  // falling shell whistle (descending tone) — warns before the blast
  incoming(dur = 1.3) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(1900, t); o.frequency.exponentialRampToValueAtTime(520, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.3); g.gain.linearRampToValueAtTime(0.2, t + dur - 0.05); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  // air-raid siren: slow rising / falling wail
  siren(dur = 6) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sawtooth';
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 1.2); g.gain.setValueAtTime(0.12, t + dur - 1.2); g.gain.linearRampToValueAtTime(0, t + dur);
    o.frequency.setValueAtTime(240, t);
    for (let k = 0; k < dur / 3; k++) { o.frequency.linearRampToValueAtTime(820, t + k * 3 + 1.6); o.frequency.linearRampToValueAtTime(380, t + k * 3 + 3); }
    o.connect(lp).connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  // somber bugle-ish tune for the fallen
  taps() {
    if (!this.ctx) return;
    const c = this.ctx; let t = c.currentTime + 0.1;
    for (const [f, d] of [[392, .5], [392, .25], [523.25, 1.2], [392, .5], [523.25, .25], [659.25, 1.2], [392, .5], [523.25, .25], [659.25, .6], [392, .6], [523.25, .6], [659.25, 1.8]]) {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.05); g.gain.setValueAtTime(0.16, t + d * 0.8); g.gain.linearRampToValueAtTime(0, t + d);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + d + 0.02); t += d + 0.04;
    }
  }
  // slow minor piano-like phrase for a death (Am - F - C - E), not the bugle
  sorrow() {
    if (!this.ctx) return;
    const c = this.ctx; let t = c.currentTime + 0.2;
    const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [130.81, 196, 261.63], [164.81, 207.65, 246.94], [220, 261.63, 329.63]];
    const mel = [659.25, 587.33, 523.25, 493.88, 440];
    chords.forEach((ch, i) => {
      ch.forEach((f, k) => this._pluck(f, t + k * 0.18, 3.2, 0.07));
      this._pluck(mel[i], t + 0.9, 2.4, 0.06);
      t += 2.4;
    });
  }
  // soft music box for a letter from home
  musicBox() {
    if (!this.ctx) return;
    const c = this.ctx; let t = c.currentTime + 0.2;
    const notes = [784, 659.25, 523.25, 659.25, 698.46, 587.33, 493.88, 587.33, 659.25, 523.25, 440, 523.25, 587.33, 493.88, 392, 523.25];
    notes.forEach((f, i) => { this._pluck(f * 2, t, 1.6, 0.035); if (i % 4 === 0) this._pluck(f / 2, t, 2.4, 0.03); t += 0.62; });
  }
  _pluck(f, t, dur, vol) {
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(); o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f * 2.001;
    const g = c.createGain(), g2 = c.createGain(); g2.gain.value = 0.25;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); o2.connect(g2).connect(g); g.connect(this.master); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  // kick whoosh: band-passed noise sweep
  swoosh() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, n = this._src(0.35);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2; bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 0.22);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    n.connect(bp).connect(g).connect(this.master);
  }
  woodHit() { this._tick(700 + Math.random() * 300, 0.12, 0.6); this._tick(180, 0.1, 0.4); }
  woodBreak() { for (let i = 0; i < 5; i++) setTimeout(() => this._tick(300 + Math.random() * 900, 0.18, 0.7), i * 55); }
  doorCreak() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(220, t + 0.8);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 6;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.15, t + 0.1); g.gain.linearRampToValueAtTime(0, t + 0.9);
    o.connect(bp).connect(g).connect(this.master); o.start(t); o.stop(t + 1);
    setTimeout(() => this._tick(160, 0.25, 0.8), 850);
  }
  // bugle wake-up call (기상나팔) – simple brass synth
  reveille() {
    if (!this.ctx) return;
    const c = this.ctx, t0 = c.currentTime + 0.05;
    const G4 = 392, C5 = 523.25, E5 = 659.25, G5 = 784;
    const tune = [[G4, .16], [C5, .16], [E5, .16], [C5, .16], [E5, .16], [C5, .16], [E5, .32], [C5, .16], [E5, .16], [C5, .16], [E5, .16], [C5, .16], [E5, .32],
      [C5, .16], [E5, .16], [G5, .32], [E5, .16], [C5, .16], [G4, .16], [G4, .16], [C5, .5]];
    const out = c.createGain(); out.gain.value = 0.22;
    const room = c.createBiquadFilter(); room.type = 'lowpass'; room.frequency.value = 2600;
    out.connect(room).connect(this.master);
    let t = t0;
    for (const [f, d] of tune) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.985, t); o.frequency.linearRampToValueAtTime(f, t + 0.03);
      const vib = c.createOscillator(); vib.frequency.value = 5.5; const vg = c.createGain(); vg.gain.value = f * 0.004; vib.connect(vg).connect(o.frequency);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.linearRampToValueAtTime(2400, t + 0.05); lp.Q.value = 2;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.025); g.gain.setValueAtTime(0.85, t + d * 0.75); g.gain.linearRampToValueAtTime(0, t + d * 0.95);
      o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + d); vib.start(t); vib.stop(t + d);
      t += d;
    }
    return t - t0;
  }
  lightSwitch() { this._tick(3000, 0.03, 0.5); setTimeout(() => this._tick(7000, 0.05, 0.08), 60); }
  // tank main gun: sharp crack + heavy boom
  cannon() {
    if (!this.ctx) return;
    this.explosion(0.75);
    const c = this.ctx, t = c.currentTime;
    const n = this._src(0.3); const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 600;
    const g = c.createGain(); g.gain.setValueAtTime(1.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    n.connect(hp).connect(g).connect(this.master);
  }
  rocket() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, n = this._src(0.9);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1800, t); bp.frequency.exponentialRampToValueAtTime(500, t + 0.8); bp.Q.value = 0.8;
    const g = c.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
    n.connect(bp).connect(g).connect(this.master);
  }
  // continuous engine drone: kind = 'tank' | 'heli' | null (off)
  engine(kind, load = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    if (!this.eng) {
      const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
      const am = c.createGain(); am.gain.value = 0.5;
      const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 18; const lg = c.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(am.gain);
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 45; const og = c.createGain(); og.gain.value = 0.12;
      const out = c.createGain(); out.gain.value = 0;
      n.connect(lp).connect(am).connect(out); o.connect(og).connect(lp);
      out.connect(this.master); n.start(); lfo.start(); o.start();
      this.eng = { out, lp, lfo, o, og };
    }
    const E = this.eng;
    if (!kind) { E.out.gain.setTargetAtTime(0, t, 0.3); return; }
    if (kind === 'heli') { E.lfo.frequency.setTargetAtTime(17 + load * 3, t, 0.2); E.lp.frequency.setTargetAtTime(420, t, 0.2); E.o.frequency.setTargetAtTime(70, t, 0.2); E.og.gain.value = 0.05; E.out.gain.setTargetAtTime(0.42, t, 0.3); }
    else if (kind === 'jet') { E.lfo.frequency.setTargetAtTime(60, t, 0.2); E.lp.frequency.setTargetAtTime(700 + load * 900, t, 0.3); E.o.frequency.setTargetAtTime(90 + load * 60, t, 0.3); E.og.gain.value = 0.06; E.out.gain.setTargetAtTime(0.4, t, 0.3); }
    else { E.lfo.frequency.setTargetAtTime(9 + load * 10, t, 0.2); E.lp.frequency.setTargetAtTime(220 + load * 260, t, 0.2); E.o.frequency.setTargetAtTime(38 + load * 30, t, 0.2); E.og.gain.value = 0.16; E.out.gain.setTargetAtTime(0.38, t, 0.3); }
  }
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
}
