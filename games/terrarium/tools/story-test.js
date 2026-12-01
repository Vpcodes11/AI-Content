// Plays the whole story with a simple scripted player and checks every request is reachable.
// Each "calendar day" here is 3 in-game days (12 minutes of play), so the daily gate is exercised.
// Run: node tools/story-test.js
import assert from 'node:assert/strict';
import * as S from '../src/sim.js';
import { CHAPTERS, initStory, letterWaiting, openLetter, checkStory, activeRequest } from '../src/story.js';

const s = S.createWorld(9);
initStory(s);
const dayKey = (n) => `2027-01-${String(1 + n).padStart(2, '0')}`;
let cal = 0;
const log = [];
const want = { grass: 10, flower: 8, nibbler: 5, hunter: 2, snail: 2, firefly: 4 };
const dt = 0.1;
let i = 0;
const maxTicks = (S.DAY_LEN * 3 * 40) / dt; // 40 calendar days at most

while (i < maxTicks) {
  S.step(s, dt);
  s.events.length = 0;
  if (i % 100 === 0) {
    const today = dayKey(cal);
    if (letterWaiting(s, today)) {
      const ch = openLetter(s, today);
      log.push({ letter: ch.id, calendarDay: cal + 1, gameDay: S.dayNumber(s) });
      if (s.story.next >= CHAPTERS.length && !activeRequest(s)) break;
    }
    checkStory(s, today);
    // scripted gardener: water the driest spot, keep a balanced cast, thin nibblers with beetles
    let dry = 0;
    s.cols.forEach((c, j) => { if (c.m < s.cols[dry].m) dry = j; });
    if (s.cols[dry].m < 0.25) S.place(s, 'water', dry * S.COLW + 5, 0);
    const c = S.census(s);
    // buy whatever is most under target (saving up for it if needed)
    const focus = { nibblers: { nibbler: 8 }, beetles: { hunter: 3 }, litter: { snail: 3 }, fireflies: { firefly: 4 }, badday: { snail: 2, hunter: 2, firefly: 2 } }[s.story.active] || {};
    const target = { ...want, ...focus };
    const short = Object.keys(target).filter((k) => s.unlocked[k] && c[k] < target[k]).sort((a, b) => (focus[a] ? -1 : 0) - (focus[b] ? -1 : 0) || c[a] / target[a] - c[b] / target[b]);
    if (short.length && S.canAfford(s, short[0])) S.place(s, short[0], 20 + ((i * 37) % 320), 120 + ((i * 13) % 200));
  }
  i++;
  if (i % ((S.DAY_LEN * 3) / dt) === 0) cal++;
}

console.table(log);
if (s.story.active) console.log("stuck at", s.story.active, JSON.stringify(S.census(s)));
const st = s.story;
assert.equal(st.read.length, CHAPTERS.length, `all ${CHAPTERS.length} letters were read (got ${st.read.length})`);
console.log(`ok - story completes in ${cal + 1} calendar days (${S.dayNumber(s)} in-game days)`);
