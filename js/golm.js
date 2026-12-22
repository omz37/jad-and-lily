/* Easter egg "golm": Moroccan-style music generated live with Web Audio (no audio file, no rights issue).
   Darbouka in a maqsum rhythm, riq jingles, an oud-like plucked melody in the Hijaz mode on D, a bass drone.
   GolmMusic() returns an object that behaves like the <audio> element app.js uses:
   play() → Promise, pause(), paused, volume (0–1), loop, preload, addEventListener('playing'). */
(() => {
  'use strict';

  const EIGHTH = 0.27;            // seconds per eighth note (≈ 111 bpm)
  const LOOKAHEAD = 0.35;         // schedule this far ahead
  const D4 = 293.66;
  const hz = (semi) => D4 * Math.pow(2, semi / 12);

  // Hijaz on D, in semitones from D4: D 0, Eb 1, F# 4, G 5, A 7, Bb 8, C 10, D5 12. null = rest.
  // Each bar = 8 eighths: [semitone, length in eighths].
  const MELODY = [
    [[12, 2], [10, 1], [8, 1], [7, 2], [8, 1], [7, 1]],
    [[5, 1], [4, 1], [1, 1], [4, 1], [5, 2], [7, 2]],
    [[7, 1], [8, 1], [10, 1], [8, 1], [7, 1], [5, 1], [4, 1], [5, 1]],
    [[7, 6], [null, 2]],
    [[4, 1], [5, 1], [7, 2], [5, 1], [4, 1], [1, 1], [4, 1]],
    [[0, 4], [1, 1], [4, 1], [5, 1], [7, 1]],
    [[8, 2], [7, 1], [5, 1], [4, 1], [5, 1], [1, 1], [4, 1]],
    [[0, 6], [null, 2]]
  ].map((bar) => {
    let pos = 0;
    return bar.map(([s, d]) => { const ev = { pos, s, d }; pos += d; return ev; }).filter((e) => e.s !== null);
  });
  const INTRO_BARS = 2; // drums only before the melody comes in

  function create(ctxOverride) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ctxOverride && !AC) throw new Error('Web Audio not supported');
    // iPhone: play even when the ring/silent switch is on (Safari 17+).
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* ignore */ }

    const ctx = ctxOverride || new AC();
    const master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp);
    comp.connect(ctx.destination);

    // Everything goes to `bus`: dry + a short generated room reverb.
    const bus = ctx.createGain();
    bus.connect(master);
    const verb = ctx.createConvolver();
    const irLen = Math.floor(ctx.sampleRate * 1.6);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3);
    }
    verb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.2;
    bus.connect(verb);
    verb.connect(wet);
    wet.connect(master);

    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // ---- Instruments ----
    function env(t, peak, decay, attack = 0.005) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
      g.connect(bus);
      return g;
    }

    // Oud-like pluck: bright attack that closes quickly.
    function pluck(t, f, vel, decay, bright = 8) {
      const g = env(t, vel, decay);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 3;
      lp.frequency.setValueAtTime(Math.min(f * bright, 12000), t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.4, 250), t + 0.25);
      lp.connect(g);
      const o1 = ctx.createOscillator();
      o1.type = 'sawtooth';
      o1.frequency.value = f;
      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.value = f * 1.004;
      o1.connect(lp);
      o2.connect(lp);
      const end = t + decay + 0.05;
      o1.start(t); o2.start(t); o1.stop(end); o2.stop(end);
    }

    // A melody note: one pluck, or oud tremolo (fast repeated plucks) on long notes.
    function note(t, s, eighths, vel) {
      const f = hz(s);
      const len = eighths * EIGHTH;
      if (eighths >= 4) {
        const step = EIGHTH / 3;
        for (let k = 0, tt = t; tt < t + len - 0.05; k++, tt += step) pluck(tt, f, k === 0 ? vel : vel * 0.5, 0.22);
      } else {
        pluck(t, f, vel, Math.min(0.9, 0.3 + len * 0.6));
      }
    }

    // Darbouka "doum": low pitched thump.
    function doum(t, vel) {
      const g = env(t, vel, 0.38, 0.003);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(130, t);
      o.frequency.exponentialRampToValueAtTime(58, t + 0.14);
      o.connect(g);
      o.start(t);
      o.stop(t + 0.45);
    }

    function noiseHit(t, vel, decay, type, freq, q) {
      const g = env(t, vel, decay, 0.002);
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      f.connect(g);
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.connect(f);
      src.start(t, Math.random() * 0.8, decay + 0.05);
    }
    const tek = (t, vel) => noiseHit(t, vel, 0.07, 'bandpass', 3800, 0.9);
    const riq = (t, vel) => noiseHit(t, vel, 0.05, 'highpass', 7500, 0.7);

    // ---- One eighth-note slot ----
    function slot(n, t) {
      const bar = Math.floor(n / 8);
      const pos = n % 8;
      // Maqsum: D T . T D . T .
      if (pos === 0 || pos === 4) doum(t, pos === 0 ? 0.9 : 0.75);
      if (pos === 1 || pos === 3 || pos === 6) tek(t, 0.32);
      if (pos === 2 || pos === 5 || pos === 7) tek(t, 0.1);
      riq(t, pos % 4 === 0 ? 0.09 : 0.045);
      // Bass drone on D, answered by A.
      if (pos === 0) pluck(t, hz(-12), 0.22, 0.9, 4);
      if (pos === 4) pluck(t, hz(-17), 0.15, 0.7, 4);
      if (bar < INTRO_BARS) return;
      const mBar = (bar - INTRO_BARS) % MELODY.length;
      const round = Math.floor((bar - INTRO_BARS) / MELODY.length);
      MELODY[mBar].forEach((ev) => {
        if (ev.pos !== pos) return;
        note(t, ev.s, ev.d, 0.2);
        if (round % 2 === 1) note(t, ev.s - 12, ev.d, 0.12); // every other round: doubled an octave below
      });
    }

    // ---- Scheduler ----
    let n = 0;
    let next = 0;
    let timer = null;
    function fill(until) {
      while (next < until) { slot(n, next); next += EIGHTH; n += 1; }
    }
    const tick = () => fill(ctx.currentTime + LOOKAHEAD);

    let vol = 0;
    const listeners = [];
    const api = {
      loop: true,
      preload: 'auto',
      paused: true,
      get volume() { return vol; },
      set volume(v) {
        vol = Math.max(0, Math.min(1, Number(v) || 0));
        master.gain.setTargetAtTime(vol, ctx.currentTime, 0.03);
      },
      addEventListener(type, fn) { if (type === 'playing') listeners.push(fn); },
      play() {
        const p = ctx.state === 'running' ? Promise.resolve() : ctx.resume();
        return Promise.resolve(p).then(() => {
          if (ctx.state !== 'running') throw new Error('blocked');
          if (!api.paused) return;
          api.paused = false;
          if (!timer) {
            if (next < ctx.currentTime) next = ctx.currentTime + 0.1;
            tick();
            timer = setInterval(tick, 90);
          }
          listeners.forEach((fn) => fn());
        });
      },
      pause() {
        api.paused = true;
        if (timer) { clearInterval(timer); timer = null; }
        if (ctx.state === 'running' && ctx.suspend) ctx.suspend().catch(() => {});
      },
      _fill: fill // tests: render offline
    };
    return api;
  }

  window.GolmMusic = create;
})();
