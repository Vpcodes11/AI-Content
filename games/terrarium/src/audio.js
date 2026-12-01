// All sound is synthesized: no audio files.
// - Sound effects for actions.
// - A gentle generative music-box tune (major pentatonic by day, lower and sparser by night).
// - Night ambience: soft crickets panned around the jar.
// Everything goes through one context that is suspended whenever the platform mutes or pauses.
let ctx = null;
let enabled = true;
let musicOn = true;
let night = false;
let last = {};
let fxBus = null, musicBus = null, ambBus = null, echo = null;
let schedTimer = 0;
let nextBeat = 0;
let step = 0;
let noteIdx = 3;

export function setAudioEnabled(on) {
  enabled = on;
  if (ctx) (on ? ctx.resume() : ctx.suspend()).catch(() => {});
}

export function setMusic(on) {
  musicOn = on;
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const bus of [musicBus, ambBus]) {
    bus.gain.cancelScheduledValues(t);
    bus.gain.setTargetAtTime(on ? bus.level : 0, t, 0.4);
  }
}

export function setNight(n) {
  night = n;
}

// Browsers only allow audio after a user gesture.
export function unlockAudio() {
  if (ctx) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    ctx = null;
    return;
  }
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  fxBus = ctx.createGain();
  fxBus.gain.value = 1;
  fxBus.connect(master);
  // music: soft low-pass and a little echo for a sense of room
  musicBus = ctx.createGain();
  musicBus.level = 0.55;
  musicBus.gain.value = musicOn ? musicBus.level : 0;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2600;
  echo = ctx.createDelay(1);
  echo.delayTime.value = 0.42;
  const fb = ctx.createGain();
  fb.gain.value = 0.32;
  const wet = ctx.createGain();
  wet.gain.value = 0.3;
  musicBus.connect(lp);
  lp.connect(master);
  lp.connect(echo);
  echo.connect(fb);
  fb.connect(echo);
  echo.connect(wet);
  wet.connect(master);
  ambBus = ctx.createGain();
  ambBus.level = 0.5;
  ambBus.gain.value = musicOn ? ambBus.level : 0;
  ambBus.connect(master);
  if (!enabled) ctx.suspend().catch(() => {});
  nextBeat = ctx.currentTime + 0.3;
  schedTimer = setInterval(schedule, 200);
}

// ---------- music ----------
const DAY_SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3, 784.0];   // C major pentatonic
const NIGHT_SCALE = [196.0, 220.0, 261.6, 293.7, 329.6, 392.0, 440.0, 523.3];          // A minor pentatonic, lower

function pluck(freq, when, vol = 0.07, dur = 2.2) {
  for (const [mult, type, v] of [[1, 'triangle', 1], [2, 'sine', 0.35], [3.01, 'sine', 0.08]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq * mult, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(vol * v, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur * (mult === 1 ? 1 : 0.5));
    o.connect(g).connect(musicBus);
    o.start(when);
    o.stop(when + dur + 0.05);
  }
}

function pad(freq, when, dur, vol = 0.025) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, when);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(vol, when + dur * 0.35);
  g.gain.linearRampToValueAtTime(0.0001, when + dur);
  o.connect(g).connect(musicBus);
  o.start(when);
  o.stop(when + dur + 0.05);
}

function cricket(when) {
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(ambBus); }
  const out = pan || ambBus;
  const f = 4200 + Math.random() * 700;
  const pulses = 3 + Math.floor(Math.random() * 2);
  for (let i = 0; i < pulses; i++) {
    const t = when + i * 0.055;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.012, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.05);
  }
}

function schedule() {
  if (!ctx || ctx.state !== 'running') return;
  if (nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.1; // after a pause, don't burst
  const ahead = ctx.currentTime + 1.2;
  const scale = night ? NIGHT_SCALE : DAY_SCALE;
  const beat = night ? 1.15 : 0.82;
  while (nextBeat < ahead) {
    if (musicOn) {
      // a wandering melody: small steps, occasional rests, a gentle phrase every 8 beats
      if (Math.random() < (night ? 0.42 : 0.62)) {
        noteIdx = Math.max(0, Math.min(scale.length - 1, noteIdx + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]));
        pluck(scale[noteIdx], nextBeat + (Math.random() - 0.5) * 0.02, night ? 0.05 : 0.065);
        if (step % 8 === 7 && Math.random() < 0.6) pluck(scale[Math.min(scale.length - 1, noteIdx + 2)], nextBeat + beat * 0.5, 0.04);
      }
      if (step % 8 === 0) {
        const root = scale[0] / 2;
        pad(root, nextBeat, beat * 8);
        pad(root * 1.5, nextBeat + 0.05, beat * 8, 0.016);
      }
    }
    if (night && musicOn) {
      for (let i = 0; i < 2; i++) if (Math.random() < 0.45) cricket(nextBeat + Math.random() * beat);
    }
    nextBeat += beat;
    step++;
  }
}

// ---------- sound effects ----------
function tone(freq, dur, type = 'sine', vol = 0.12, when = 0) {
  const t0 = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(fxBus);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur, vol = 0.08, freq = 1800) {
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(fxBus);
  src.start();
}

export function sfx(name) {
  if (!ctx || !enabled || ctx.state !== 'running') return;
  const now = performance.now();
  if (now - (last[name] || 0) < 120) return; // don't machine-gun
  last[name] = now;
  switch (name) {
    case 'water': noise(0.6, 0.06, 1500); noise(0.4, 0.03, 3200); break;
    case 'place': tone(520, 0.14, 'sine', 0.08); tone(780, 0.12, 'sine', 0.05, 0.05); break;
    case 'deny': tone(180, 0.15, 'triangle', 0.07); break;
    case 'bloom': tone(880, 0.6, 'sine', 0.04); tone(1320, 0.7, 'sine', 0.025, 0.08); break;
    case 'unlock': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.45, 'triangle', 0.07, i * 0.09)); break;
    case 'goal': [659, 784, 988, 1318].forEach((f, i) => tone(f, 0.6, 'sine', 0.08, i * 0.11)); break;
    case 'letter': noise(0.25, 0.05, 2600); [784, 988, 1175].forEach((f, i) => tone(f, 0.9, 'sine', 0.05, 0.15 + i * 0.16)); break;
  }
}

export function stopAudio() {
  clearInterval(schedTimer);
}
