// Game shell: loop, input, HUD, saving, daily goal, offline catch-up.
import * as S from './sim.js';
import { layout, screenToWorld, draw, spawnFx, drawIcon, setScene } from './render.js';
import { seasonOf, SEASON_NAMES, JOURNAL } from './seasons.js';
import { platform } from './platform.js';
import { sfx, unlockAudio, setAudioEnabled, setMusic, setNight } from './audio.js';
import { challengeFor, checkChallenge, todayKey, CHALLENGE_REWARD } from './challenges.js';
import { CHAPTERS, initStory, letterWaiting, openLetter, checkStory, activeRequest, nextChapter, memoryFor, requestProgress } from './story.js';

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
// The canvas fills the screen (the scene continues behind the HUD and toolbar);
// the jar is fitted into the #stage area between them.
function resize() {
  const c = canvas.getBoundingClientRect();
  const r = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(c.width * dpr));
  canvas.height = Math.max(1, Math.round(c.height * dpr));
  view = { ...layout(c.width, c.height, { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }), dpr };
  if (s) for (const k of S.TOOL_ORDER) iconState[k] = null;
}
new ResizeObserver(resize).observe(stage);

// ---------- toolbar ----------
const iconState = {};

const buttons = {};
function buildToolbar() {
  const bar = $('tools');
  bar.innerHTML = '';
  for (const k of S.TOOL_ORDER) {
    const b = document.createElement('button');
    b.className = 'tool';
    b.type = 'button';
    b.innerHTML = '<canvas class="icon" aria-hidden="true"></canvas><span class="name"></span><span class="cost"></span>';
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
    if (iconState[k] !== unlocked) {
      iconState[k] = unlocked;
      drawIcon(b.querySelector('canvas'), k, !unlocked);
    }
    b.querySelector('.name').textContent = unlocked ? sp.short || sp.name : '???';
    b.querySelector('.cost').textContent = k === 'water' ? `${s.can}/5` : unlocked ? `${sp.cost}` : '';
    b.setAttribute('aria-label', unlocked ? `${sp.name}${k === 'water' ? '' : `, costs ${sp.cost} dew`}` : `Locked: ${S.UNLOCK_HINTS[k]}`);
    b.setAttribute('aria-pressed', String(tool === k));
  }
}

// ---------- HUD ----------
function updateHud() {
  $('dew').textContent = Math.floor(s.dew);
  const night = S.isNight(s);
  setNight(S.light(s) < 0.3);
  $('day').textContent = `Day ${S.dayNumber(s)} · ${SEASON_NAMES[s.season] || ''}`;
  $('journal-badge').hidden = !s.journalNew;
  $('clock').classList.toggle('moon', night);
  $('harmony').textContent = s.harmony;
  $('thriving').textContent = s.thriving > 0 ? `${s.thriving}-day thriving streak` : '';
  const d = s.daily;
  $('goal-text').textContent = storyLine();
  $('daily').textContent = d.done ? `Daily goal done (+${CHALLENGE_REWARD} dew)` : `Daily: ${d.goal.text}`;
  $('goal').classList.toggle('done', false);
  const waiting = letterWaiting(s, todayKey());
  $('letters-badge').hidden = !waiting;
  $('letters-btn').classList.toggle('waiting', waiting);
  updateToolbar();
}

let toastTimer = 0;
function toast(msg, ms = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- story ----------
const esc = (t) => t.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

function storyLine() {
  const ch = activeRequest(s);
  if (ch) { const pr = requestProgress(s); return `${ch.from} asks: ${ch.request.text}${pr ? ` (${pr})` : ''}`; }
  if (letterWaiting(s, todayKey())) return `A letter has arrived. Tap the envelope.`;
  if (nextChapter(s)) return 'Mr. Pell brings the next letter tomorrow morning';
  return 'Keep the light on, jar keeper';
}

function letterHTML(ch, fresh) {
  const paras = ch.body.map((t, i) => (t ? `<p${i === 0 ? ' class="salutation"' : ''}>${esc(t)}</p>` : '')).join('');
  const ask = ch.request
    ? `<div class="ask">${esc(ch.from)} asks: <b>${esc(ch.request.text)}</b> &nbsp;(+${ch.reward} dew)</div>`
    : fresh ? `<div class="ask">Tucked in the envelope: <b>${ch.reward} dew</b></div>` : '';
  return `<article class="letter"><span class="stamp" aria-hidden="true"></span><div class="meta"><span class="from">From ${esc(ch.from)}</span><span class="date">${esc(ch.date)}</span></div><h2>${esc(ch.title)}</h2>${paras}<div class="sign">${esc(ch.sign)}</div>${ask}</article>`;
}

function readNewLetter() {
  const ch = openLetter(s, todayKey());
  sfx('letter');
  modal(letterHTML(ch, true), ch.request ? 'Fold the letter' : 'Keep it close', () => {
    save();
    if (!ch.request && nextChapter(s)) toast('Mr. Pell will bring the next letter tomorrow morning.', 4000);
    if (!nextChapter(s) && !ch.request) toast('That was the last letter. The jar is yours, keeper.', 5000);
  });
  updateHud();
}

function showBundle() {
  const st = initStory(s);
  const items = st.read.map((id, i) => {
    const ch = CHAPTERS.find((x) => x.id === id);
    return `<li><button type="button" data-letter="${id}"><span class="num">${i + 1}</span>${esc(ch.title)}</button></li>`;
  }).join('');
  const status = storyLine();
  modal(`<h2>Letters</h2><p class="status">${esc(status)}</p><ul class="bundle">${items}</ul>`, 'Close');
}

$('modal-body').addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-letter]');
  if (!btn) return;
  const ch = CHAPTERS.find((x) => x.id === btn.dataset.letter);
  if (ch) modal(letterHTML(ch, false), 'Back to the bundle', showBundle);
});

$('letters-btn').addEventListener('click', () => {
  unlockAudio();
  if (letterWaiting(s, todayKey())) readNewLetter();
  else showBundle();
});

// ---------- seasons + field journal ----------
function tickSeasonAndJournal() {
  s.season = seasonOf();
  setScene(s.season, initStory(s).read.includes('ada'));
  if (!s.journal) s.journal = {};
  const seen = s.journal;
  const mark = (id, label) => {
    if (seen[id]) return;
    seen[id] = 1;
    s.journalNew = true;
    if (label) { sfx('unlock'); toast(`Rare visitor: ${label}! It's in your field journal.`, 4500); save(); }
  };
  for (const p of s.plants) { mark(p.k); if (p.v) mark('v:' + p.v, JOURNAL.find((e) => e.id === 'v:' + p.v)?.name); }
  for (const b of s.bugs) { mark(b.k); if (b.v) mark('v:' + b.v, JOURNAL.find((e) => e.id === 'v:' + b.v)?.name); }
}

function showJournal() {
  s.journalNew = false;
  const seen = s.journal || {};
  const found = JOURNAL.filter((e) => seen[e.id]).length;
  const cards = JOURNAL.map((e, i) => {
    const got = !!seen[e.id];
    const desc = got ? e.text : e.hint || 'Not found yet';
    return `<div class="entry${e.v ? ' rare' : ''}${got ? '' : ' unseen'}"><canvas data-i="${i}" aria-hidden="true"></canvas><div><b>${got ? esc(e.name) : '???'}</b><small>${esc(desc)}</small></div></div>`;
  }).join('');
  modal(`<h2>Field journal</h2><p class="status">${found} of ${JOURNAL.length} found · ${SEASON_NAMES[s.season]} brings a rare visitor</p><div class="journal">${cards}</div>`, 'Close');
  for (const cv of document.querySelectorAll('.journal canvas')) {
    const e = JOURNAL[Number(cv.dataset.i)];
    drawIcon(cv, e.kind, !seen[e.id], e.v);
  }
  updateHud();
}

$('journal-btn').addEventListener('click', () => { unlockAudio(); showJournal(); });

let letterAnnounced = false;
function tickStory() {
  const today = todayKey();
  const done = checkStory(s, today);
  if (done) {
    sfx('goal');
    toast(`${done.from}'s request is done. +${done.reward} dew`, 3500);
    save();
  }
  const waiting = letterWaiting(s, today);
  if (waiting && !letterAnnounced && $('modal').hidden) {
    letterAnnounced = true;
    setTimeout(() => { sfx('letter'); toast('A letter has arrived from across the valley.', 4000); }, done ? 3600 : 0);
  }
  if (!waiting) letterAnnounced = false;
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
      case 'unlock': {
        sfx('unlock');
        const note = memoryFor(s, e.k);
        toast(`New: ${S.SPECIES[e.k].name}! ${S.SPECIES[e.k].hint}`, 3500);
        if (note) setTimeout(() => toast(note, 7000), 3600);
        save();
        break;
      }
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
    tickStory();
    tickSeasonAndJournal();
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
  }
  initStory(s);
  s.season = seasonOf();
  setScene(s.season, s.story.read.includes('ada'));
  const firstRun = !loaded;
  refreshDaily();
  buildToolbar();
  if (s.music === undefined) s.music = true;
  const mb = $('music-btn');
  const syncMusic = () => { mb.setAttribute('aria-pressed', String(s.music)); setMusic(s.music); };
  mb.addEventListener('click', () => { unlockAudio(); s.music = !s.music; syncMusic(); save(); });
  syncMusic();
  updateHud();

  setAudioEnabled(platform.audioEnabled());
  platform.onAudioChange((on) => setAudioEnabled(on && !paused));
  platform.onPause(pause);
  platform.onResume(resume);
  window.addEventListener('pagehide', () => save());

  if (firstRun) {
    readNewLetter();
    $('modal-btn').onclick = () => {
      $('modal').hidden = true;
      unlockAudio();
      save();
      toast('Tap the soil to water it. Living things earn dew to spend on new life.', 5000);
    };
  } else if (welcome) {
    modal(welcome, 'Back to the jar', () => save());
  }
  rafId = requestAnimationFrame(frame);
  platform.gameReady();
}

boot().catch((e) => {
  console.error(e);
  platform.logError();
});
