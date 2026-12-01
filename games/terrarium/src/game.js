// Game shell: loop, input, HUD, saving, daily goal, offline catch-up.
import * as S from './sim.js';
import { layout, screenToWorld, draw, spawnFx } from './render.js';
import { platform } from './platform.js';
import { sfx, unlockAudio, setAudioEnabled } from './audio.js';
import { challengeFor, checkChallenge, todayKey, CHALLENGE_REWARD } from './challenges.js';

const $ = (id) => document.getElementById(id);
const canvas = $('jar');
const ctx = canvas.getContext('2d');
const stage = $('stage');

let s = null;
let view = null;
let tool = 'water';
let paused = false;
let rafId = 0;
let lastFrame = 0;
let acc = 0;
let saveTimer = 0;
let hudTimer = 0;
let scoreSent = 0;
let emptyShown = false;
const SIM_DT = 0.1;

// ---------- sizing ----------
function resize() {
  const r = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(r.width * dpr));
  canvas.height = Math.max(1, Math.round(r.height * dpr));
  view = { ...layout(r.width, r.height), dpr };
}
new ResizeObserver(resize).observe(stage);

// ---------- toolbar ----------
const ICONS = {
  water: '<path d="M12 3c3 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 3-6.5 6-11z" fill="#7cc4ff"/>',
  grass: '<path d="M6 21c1-6 0-10-2-13M12 21c0-7 1-11 3-15M17 21c0-5 2-8 4-10" stroke="#6cc46a" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
  flower: '<path d="M12 21V11" stroke="#3f8a4a" stroke-width="2"/><path d="M6 10q6-11 12 0q-3 4-6 2q-3 2-6-2z" fill="#f08bd0"/>',
  nibbler: '<ellipse cx="12" cy="13" rx="7" ry="5" fill="#9be36a"/><circle cx="17" cy="11" r="1.4" fill="#2d4a1a"/>',
  hunter: '<circle cx="11" cy="13" r="7" fill="#d83a2e"/><circle cx="18" cy="13" r="3.5" fill="#1a1a1a"/><circle cx="9" cy="11" r="1.4"/><circle cx="12" cy="16" r="1.4"/><path d="M11 6v14" stroke="#1a1a1a"/>',
  snail: '<ellipse cx="12" cy="18" rx="10" ry="3" fill="#d9c7a0"/><circle cx="10" cy="12" r="6" fill="#9a6a3a"/><path d="M10 12m-3 0a3 3 0 1 1 3 3" stroke="#5e3d1d" fill="none" stroke-width="1.4"/>',
  firefly: '<circle cx="9" cy="13" r="6" fill="#fff38a" opacity=".45"/><ellipse cx="13" cy="13" rx="6" ry="3" fill="#3a3428"/><circle cx="8" cy="13" r="2.6" fill="#fff38a"/>',
};

const buttons = {};
function buildToolbar() {
  const bar = $('tools');
  bar.innerHTML = '';
  for (const k of S.TOOL_ORDER) {
    const b = document.createElement('button');
    b.className = 'tool';
    b.type = 'button';
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg><span class="name"></span><span class="cost"></span>`;
    b.addEventListener('click', () => selectTool(k));
    bar.appendChild(b);
    buttons[k] = b;
  }
}

function selectTool(k) {
  unlockAudio();
  if (!s.unlocked[k]) {
    toast(`Locked: ${S.UNLOCK_HINTS[k]}`);
    sfx('deny');
    return;
  }
  if (tool === k) toast(S.SPECIES[k].hint || 'Tap the soil to water it.');
  tool = k;
  updateToolbar();
}

function updateToolbar() {
  for (const k of S.TOOL_ORDER) {
    const b = buttons[k];
    const sp = S.SPECIES[k];
    const unlocked = !!s.unlocked[k];
    b.classList.toggle('locked', !unlocked);
    b.classList.toggle('selected', tool === k);
    b.classList.toggle('poor', unlocked && !S.canAfford(s, k));
    b.querySelector('.name').textContent = unlocked ? sp.name : '???';
    b.querySelector('.cost').textContent = k === 'water' ? `${s.can}/5` : unlocked ? `${sp.cost}` : '';
    b.setAttribute('aria-label', unlocked ? `${sp.name}${k === 'water' ? '' : `, costs ${sp.cost} dew`}` : `Locked: ${S.UNLOCK_HINTS[k]}`);
    b.setAttribute('aria-pressed', String(tool === k));
  }
}

// ---------- HUD ----------
function updateHud() {
  $('dew').textContent = Math.floor(s.dew);
  const night = S.isNight(s);
  $('day').textContent = `Day ${S.dayNumber(s)}`;
  $('clock').textContent = night ? '☾' : '☀';
  $('harmony').textContent = s.harmony;
  $('thriving').textContent = s.thriving > 0 ? `${s.thriving}-day streak` : '';
  const d = s.daily;
  const el = $('goal');
  el.textContent = d.done ? `✓ Daily goal done (+${CHALLENGE_REWARD} dew)` : `Daily goal: ${d.goal.text}`;
  el.classList.toggle('done', d.done);
  updateToolbar();
}

let toastTimer = 0;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function modal(html, buttonText, onClose) {
  $('modal-body').innerHTML = html;
  const btn = $('modal-btn');
  btn.textContent = buttonText;
  btn.onclick = () => {
    $('modal').hidden = true;
    unlockAudio();
    onClose && onClose();
  };
  $('modal').hidden = false;
}

// ---------- events from the sim ----------
function handleEvents() {
  for (const e of s.events) {
    spawnFx(e);
    switch (e.t) {
      case 'water': sfx('water'); break;
      case 'place': sfx('place'); break;
      case 'bloom': sfx('bloom'); break;
      case 'unlock':
        sfx('unlock');
        toast(`New: ${S.SPECIES[e.k].name}! ${S.SPECIES[e.k].hint}`);
        save();
        break;
      case 'day':
        if (e.thriving > 1) toast(`Day ${e.day}: thriving ${e.thriving} days in a row`);
        break;
      case 'empty':
        if (!emptyShown) {
          emptyShown = true;
          modal('<h2>The jar went quiet</h2><p>Everything has died back. Leaf litter is still feeding the soil.</p>', 'Scatter new moss', () => {
            S.rescue(s);
            emptyShown = false;
          });
        }
        break;
    }
  }
  s.events.length = 0;
}

// ---------- daily goal ----------
function refreshDaily() {
  const key = todayKey();
  if (!s.daily || s.daily.key !== key) s.daily = { key, goal: challengeFor(s, key), done: false };
}

function checkDaily() {
  refreshDaily();
  if (!s.daily.done && checkChallenge(s, s.daily.goal)) {
    s.daily.done = true;
    s.dew += CHALLENGE_REWARD;
    sfx('goal');
    toast(`Daily goal complete! +${CHALLENGE_REWARD} dew`);
    save();
  }
}

// ---------- saving ----------
let saving = false;
async function save() {
  if (!s || saving) return;
  saving = true;
  s.savedAt = Date.now();
  try {
    await platform.save(S.serialize(s));
  } finally {
    saving = false;
  }
}

function reportScore(force) {
  const now = performance.now();
  if (s.bestHarmony > scoreSent && (force || now - (reportScore.t || 0) > 10000)) {
    reportScore.t = now;
    scoreSent = s.bestHarmony;
    platform.sendScore(s.bestHarmony);
  }
}

// ---------- input ----------
canvas.addEventListener('pointerdown', (ev) => {
  unlockAudio();
  const r = canvas.getBoundingClientRect();
  const p = screenToWorld(view, ev.clientX - r.left, ev.clientY - r.top);
  if (p.x < -10 || p.x > S.W + 10 || p.y < -10 || p.y > S.H + 10) return;
  const res = S.place(s, tool, p.x, Math.min(p.y, S.SOIL_Y - 10));
  if (!res.ok) {
    sfx('deny');
    toast(res.reason === 'locked' ? 'That one is still locked' : res.reason);
  }
  handleEvents();
  updateHud();
});

window.addEventListener('keydown', (ev) => {
  const i = Number(ev.key) - 1;
  if (i >= 0 && i < S.TOOL_ORDER.length) selectTool(S.TOOL_ORDER[i]);
});

// ---------- loop ----------
function frame(now) {
  rafId = requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - (lastFrame || now)) / 1000);
  lastFrame = now;
  acc += dt;
  while (acc >= SIM_DT) {
    S.step(s, SIM_DT);
    acc -= SIM_DT;
  }
  handleEvents();
  draw(ctx, s, view, dt, now);

  hudTimer += dt;
  if (hudTimer > 0.25) {
    hudTimer = 0;
    checkDaily();
    updateHud();
    reportScore(false);
  }
  saveTimer += dt;
  if (saveTimer > 20) {
    saveTimer = 0;
    save();
  }
}

function pause() {
  if (paused) return;
  paused = true;
  cancelAnimationFrame(rafId);
  setAudioEnabled(false);
  reportScore(true);
  save();
}

function resume() {
  if (!paused) return;
  paused = false;
  lastFrame = 0;
  setAudioEnabled(platform.audioEnabled());
  rafId = requestAnimationFrame(frame);
}

// ---------- boot ----------
function formatAway(sec) {
  if (sec < 3600) return `${Math.round(sec / 60)} minutes`;
  if (sec < 86400) return `${Math.round(sec / 3600)} hours`;
  return `${Math.round(sec / 86400)} days`;
}

async function boot() {
  resize();
  // Draw a first frame right away (Playables wants firstFrameReady quickly).
  const preview = S.createWorld(1);
  draw(ctx, preview, view, 0, performance.now());
  platform.firstFrameReady();

  const loaded = S.deserialize(await platform.load());
  let welcome = null;
  if (loaded) {
    s = loaded;
    const away = (Date.now() - (s.savedAt || Date.now())) / 1000;
    if (away > 90) {
      const r = S.fastForward(s, away);
      const lines = [`<li>+${r.dew} dew collected</li>`];
      if (r.born) lines.push(`<li>${r.born} new lives began</li>`);
      if (r.bloomed) lines.push(`<li>${r.bloomed} Glowbells bloomed</li>`);
      if (r.died) lines.push(`<li>${r.died} returned to the soil</li>`);
      welcome = `<h2>While you were away</h2><p>${formatAway(away)} passed in your jar.</p><ul>${lines.join('')}</ul>`;
    }
  } else {
    s = S.createWorld((Date.now() & 0x7fffffff) ^ 0x5eed);
    welcome = '<h2>Terrarium</h2><p>A tiny world in a jar. Water it, add life, and keep it in balance.</p><ul><li>Tap the soil to water it</li><li>Living things earn you <b>dew</b>: spend it on new species</li><li>Too many grazers? Bring in a hunter</li></ul>';
  }
  refreshDaily();
  buildToolbar();
  updateHud();

  setAudioEnabled(platform.audioEnabled());
  platform.onAudioChange((on) => setAudioEnabled(on && !paused));
  platform.onPause(pause);
  platform.onResume(resume);
  window.addEventListener('pagehide', () => save());

  if (welcome) modal(welcome, loaded ? 'Back to the jar' : 'Start', () => save());
  rafId = requestAnimationFrame(frame);
  platform.gameReady();
}

boot().catch((e) => {
  console.error(e);
  platform.logError();
});
