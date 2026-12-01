// Headless checks for the simulation: invariants, save/load, offline catch-up,
// and a balance report from a simple scripted "player".
// Run: node tools/sim-test.js   (add --report for a per-day table)
import assert from 'node:assert/strict';
import * as S from '../src/sim.js';
import { challengeFor, checkChallenge, todayKey } from '../src/challenges.js';

const REPORT = process.argv.includes('--report');
const TARGET = { grass: 10, flower: 6, nibbler: 4, hunter: 2, snail: 2, firefly: 3 };

function play(seed, days, { idle = false } = {}) {
  const s = S.createWorld(seed);
  const rows = [];
  const unlockAt = {};
  let lastDay = 1;
  const dt = 0.1;
  for (let i = 0; i < (S.DAY_LEN * days) / dt; i++) {
    S.step(s, dt);
    for (const e of s.events) if (e.t === 'unlock') unlockAt[e.k] = S.dayNumber(s);
    s.events.length = 0;
    if (!idle && i % 100 === 0) {
      let dry = 0;
      s.cols.forEach((c, j) => { if (c.m < s.cols[dry].m) dry = j; });
      if (s.cols[dry].m < 0.2) S.place(s, 'water', dry * S.COLW + 5, 0);
      const c = S.census(s);
      for (const k of Object.keys(TARGET)) {
        if (s.unlocked[k] && c[k] < TARGET[k] && S.canAfford(s, k)) {
          S.place(s, k, 20 + ((i * 37) % 320), 150 + ((i * 13) % 200));
          break;
        }
      }
    }
    for (const b of s.bugs) assert.ok(Number.isFinite(b.x + b.y + b.energy), 'bug state finite');
    if (S.dayNumber(s) !== lastDay) {
      lastDay = S.dayNumber(s);
      const c = S.census(s);
      rows.push({ day: lastDay - 1, moss: c.grass, bell: c.flower, bloom: c.blooming, mush: c.mushroom, nib: c.nibbler, beetle: c.hunter, snail: c.snail, fly: c.firefly, litter: +c.litter.toFixed(1), dew: Math.round(s.dew), harmony: s.harmony, thriving: s.thriving });
    }
  }
  return { s, rows, unlockAt };
}

// 1. Invariants over a long scripted run
const { s, rows, unlockAt } = play(7, 15);
if (REPORT) { console.table(rows); console.log('unlocked on day:', unlockAt); }
assert.ok(s.plants.length <= 108, 'plant cap');
for (const col of s.cols) {
  assert.ok(col.m >= 0 && col.m <= 1.0001, 'moisture in range');
  assert.ok(col.n >= 0 && col.n <= 1.2001, 'nutrients in range');
  assert.ok(col.d >= 0, 'litter non-negative');
}
for (const k of ['flower', 'nibbler', 'hunter', 'snail', 'firefly']) assert.ok(s.unlocked[k], `${k} unlocks within 15 days`);
const late = rows.slice(-5);
assert.ok(late.every((r) => r.moss + r.bell > 0), 'plants persist late game');
assert.ok(Math.max(...rows.map((r) => r.harmony)) > 150, 'harmony grows');

// 2. Save / load round-trip
const str = S.serialize(s);
assert.ok(str.length < 500 * 1024, 'save under 500 KiB (Playables SHOULD limit)');
const s2 = S.deserialize(str);
assert.ok(s2 && s2.plants.length === s.plants.length && s2.bugs.length === s.bugs.length, 'round-trip');
assert.equal(S.deserialize('garbage'), null);
assert.equal(S.deserialize(''), null);

// 3. Same seed + same inputs => same world
assert.equal(S.serialize(play(3, 2).s), S.serialize(play(3, 2).s), 'deterministic');

// 4. Offline catch-up is bounded and doesn't wipe a healthy jar
const before = S.census(s2);
const sum = S.fastForward(s2, 10 * 3600);
assert.equal(sum.simSeconds, 1200);
assert.equal(sum.dew, 240);
assert.ok(S.census(s2).plants > 0 || before.plants === 0, 'jar survives absence');

// 5. An untouched starter jar keeps living
const idle = play(11, 6, { idle: true });
assert.ok(idle.s.plants.length > 0, 'idle jar survives 6 days');

// 6. Daily challenge picks only unlocked goals and is stable per date
const fresh = S.createWorld(1);
for (let d = 1; d <= 28; d++) {
  const g = challengeFor(fresh, `2026-12-${String(d).padStart(2, '0')}`);
  assert.ok(['harmony', 'moss'].includes(g.id), 'new player gets reachable goal');
}
const g = challengeFor(s, todayKey(new Date(2026, 11, 1)));
assert.deepEqual(g, challengeFor(s, '2026-12-01'));
assert.equal(typeof checkChallenge(s, g), 'boolean');

// 7. Placement rules
const p = S.createWorld(2);
p.dew = 0;
assert.equal(S.place(p, 'grass', 100, 0).ok, false, 'needs dew');
assert.equal(S.place(p, 'hunter', 100, 100).reason, 'locked');
p.can = 0;
assert.equal(S.place(p, 'water', 100, 0).ok, false, 'can empty');

console.log(`ok - sim tests passed (save ${str.length} bytes, peak harmony ${Math.max(...rows.map((r) => r.harmony))})`);
