// Tiny synthesized sound effects (no audio files). Muted whenever the platform says so.
let ctx = null;
let enabled = true;
let last = {};

export function setAudioEnabled(on) {
  enabled = on;
  if (ctx) (on ? ctx.resume() : ctx.suspend()).catch(() => {});
}

// Browsers only allow audio after a user gesture.
export function unlockAudio() {
  if (ctx) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (!enabled) ctx.suspend().catch(() => {});
  } catch {
    ctx = null;
  }
}

function tone(freq, dur, type = 'sine', vol = 0.12, when = 0) {
  const t0 = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur, vol = 0.08) {
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1800;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start();
}

export function sfx(name) {
  if (!ctx || !enabled || ctx.state !== 'running') return;
  const now = performance.now();
  if (now - (last[name] || 0) < 120) return; // don't machine-gun
  last[name] = now;
  switch (name) {
    case 'water': noise(0.5); break;
    case 'place': tone(520, 0.12, 'sine', 0.1); tone(780, 0.1, 'sine', 0.06, 0.05); break;
    case 'deny': tone(180, 0.15, 'triangle', 0.08); break;
    case 'bloom': tone(880, 0.4, 'sine', 0.05); tone(1320, 0.5, 'sine', 0.03, 0.08); break;
    case 'unlock': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'triangle', 0.08, i * 0.09)); break;
    case 'goal': [659, 784, 988, 1318].forEach((f, i) => tone(f, 0.5, 'sine', 0.09, i * 0.11)); break;
  }
}
