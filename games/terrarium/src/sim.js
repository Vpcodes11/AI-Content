// Terrarium simulation: a closed-jar ecosystem.
// Pure logic, no DOM. Deterministic for a given seed + inputs (uses its own RNG).

export const W = 360;          // jar interior width (world units)
export const H = 500;          // jar interior height
export const SOIL_Y = 380;     // soil surface
export const NCOL = 36;        // soil columns
export const COLW = W / NCOL;
export const DAY_LEN = 240;    // seconds per in-game day (4 real minutes)
export const PLANTS_PER_COL = 3;
export const SAVE_VERSION = 1;

export const SPECIES = {
  water:    { name: 'Water',     cost: 0,  kind: 'tool' },
  grass:    { name: 'Moss',      cost: 5,  kind: 'plant', weight: 10, hint: 'Grows from water + light. Spreads on its own.' },
  flower:   { name: 'Glowbell',  short: 'Bell', cost: 12, kind: 'plant', weight: 15, hint: 'Blooms, then drops seeds. Fireflies speed it up.' },
  nibbler:  { name: 'Nibbler',   cost: 15, kind: 'bug',   weight: 15, hint: 'Eats plants. Multiplies fast.' },
  hunter:   { name: 'Dotbeetle', short: 'Beetle', cost: 30, kind: 'bug',   weight: 25, hint: 'Hunts nibblers.' },
  snail:    { name: 'Snail',     cost: 25, kind: 'bug',   weight: 20, hint: 'Eats leaf litter, turns it back into soil food.' },
  firefly:  { name: 'Firefly',   cost: 40, kind: 'bug',   weight: 30, hint: 'Glows at night and pollinates Glowbells.' },
  mushroom: { name: 'Mushroom',  cost: null, kind: 'plant', weight: 15, hint: 'Pops up on rich soil at night.' },
};

export const TOOL_ORDER = ['water', 'grass', 'flower', 'nibbler', 'hunter', 'snail', 'firefly'];

export const UNLOCK_HINTS = {
  flower: 'Grow 6 Moss',
  nibbler: 'Have 10 plants',
  hunter: 'Have 6 Nibblers',
  snail: 'Let leaf litter build up',
  firefly: 'Bloom 3 Glowbells',
};

const CAP = { plant: 108, nibbler: 60, hunter: 18, snail: 10, firefly: 16 };

const BUG = {
  nibbler: { decay: 0.012, maxAge: 260, breedAt: 1.4, breedCost: 0.7, breedCd: 30, litter: 0.08 },
  hunter:  { decay: 0.010, maxAge: 420, breedAt: 1.6, breedCost: 0.8, breedCd: 30, litter: 0.2 },
  snail:   { decay: 0.004, maxAge: 700, breedAt: 1.6, breedCost: 0.8, breedCd: 60, litter: 0.3 },
  firefly: { decay: 0.008, maxAge: 600, breedAt: 1.5, breedCost: 0.7, breedCd: 60, litter: 0.1 },
};

const PLANT = {
  grass:    { rate: 0.020, max: 1.0, maxAge: 900 },
  flower:   { rate: 0.014, max: 1.4, maxAge: 1200 },
  mushroom: { rate: 0.050, max: 1.0, maxAge: 120 },
};

// ---------- RNG ----------
export function rand(s) {
  let t = (s.seed = (s.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ROOT = 0.1; // plants keep their roots: grazers can't eat below this
const GRAZE_FLOOR = 0.32; // nibblers leave enough leaf for the plant to keep growing and spreading
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const colOf = (x) => clamp(Math.floor(x / COLW), 0, NCOL - 1);

// ---------- world ----------
export function createWorld(seed = 12345) {
  const s = {
    v: SAVE_VERSION,
    seed: seed | 0,
    time: DAY_LEN * 0.32, // start mid-morning
    cols: Array.from({ length: NCOL }, () => ({ m: 0.55, n: 0.7, d: 0 })),
    humidity: 2,
    plants: [],
    bugs: [],
    nextId: 1,
    dew: 30,
    can: 5,
    canT: 0,
    unlocked: { water: true, grass: true },
    stats: { born: 0, died: 0, bloomed: 0, pollinated: 0, mushrooms: 0, eaten: 0 },
    thriving: 0,
    harmony: 0,
    bestHarmony: 0,
    events: [],
  };
  for (const c of [8, 15, 22, 28]) addPlant(s, 'grass', c * COLW + COLW / 2, 0.35);
  return s;
}

export function light(s) {
  const tod = (s.time % DAY_LEN) / DAY_LEN; // 0 midnight, 0.5 noon
  return clamp(0.5 - Math.cos(tod * Math.PI * 2) * 0.7, 0, 1);
}
export const isNight = (s) => light(s) < 0.15;
export const dayNumber = (s) => Math.floor(s.time / DAY_LEN) + 1;

export function plantHeight(p) {
  if (p.k === 'grass') return 12 + p.size * 55;
  if (p.k === 'flower') return 18 + p.size * 120;
  return 6 + p.size * 16;
}

function emit(s, e) {
  if (s.events.length < 200) s.events.push(e);
}

function plantsInCol(s, col) {
  let n = 0;
  for (const p of s.plants) if (p.col === col) n++;
  return n;
}

function addPlant(s, k, x, size = 0.12) {
  const col = colOf(x);
  if (s.plants.length >= CAP.plant || plantsInCol(s, col) >= PLANTS_PER_COL) return null;
  const p = {
    id: s.nextId++, k, col,
    x: clamp(x + (rand(s) - 0.5) * COLW * 0.6, 4, W - 4),
    size, age: 0, hp: 1, seedT: 0, bloom: false, poll: false,
    hue: Math.floor(rand(s) * 360),
  };
  s.plants.push(p);
  s.stats.born++;
  return p;
}

const BUG_VARIANTS = { nibbler: ['spring', 'blossom'], hunter: ['summer', 'twospot'], snail: ['autumn', 'golden'], firefly: ['winter', 'frost'] };

function countBugs(s, k) {
  let n = 0;
  for (const b of s.bugs) if (b.k === k) n++;
  return n;
}

function addBug(s, k, x, y, energy = 1.0) {
  if (countBugs(s, k) >= CAP[k]) return null;
  const flier = k === 'hunter' || k === 'firefly';
  const b = {
    id: s.nextId++, k,
    x: clamp(x, 4, W - 4),
    y: flier ? clamp(y, 30, SOIL_Y - 8) : SOIL_Y - 2,
    vx: 0, vy: 0, energy, age: 0, cd: 0, tgt: 0, eat: 0,
    dir: rand(s) < 0.5 ? -1 : 1,
  };
  // seasonal rare visitors (the game sets s.season)
  const rare = BUG_VARIANTS[k];
  if (rare && s.season === rare[0] && rand(s) < 0.06) b.v = rare[1];
  s.bugs.push(b);
  s.stats.born++;
  if (k === 'nibbler') s.stats.nibBorn = (s.stats.nibBorn || 0) + 1;
  return b;
}

// ---------- player actions ----------
export function canAfford(s, tool) {
  const sp = SPECIES[tool];
  if (!sp || !s.unlocked[tool]) return false;
  if (tool === 'water') return s.can >= 1;
  return s.dew >= sp.cost;
}

export function place(s, tool, x, y) {
  const sp = SPECIES[tool];
  if (!sp || !s.unlocked[tool]) return { ok: false, reason: 'locked' };
  x = clamp(x, 2, W - 2);
  if (tool === 'water') {
    if (s.can < 1) return { ok: false, reason: 'Watering can is refilling' };
    s.can -= 1;
    const c0 = colOf(x);
    for (let dc = -2; dc <= 2; dc++) {
      const c = c0 + dc;
      if (c < 0 || c >= NCOL) continue;
      const col = s.cols[c];
      col.m += 0.35 * (1 - Math.abs(dc) * 0.3);
      if (col.m > 1) { s.humidity += col.m - 1; col.m = 1; }
    }
    emit(s, { t: 'water', x });
    return { ok: true };
  }
  if (s.dew < sp.cost) return { ok: false, reason: `Needs ${sp.cost} dew` };
  let made = null;
  if (sp.kind === 'plant') {
    made = addPlant(s, tool, x);
    if (!made) return { ok: false, reason: 'No room for a plant here' };
  } else {
    made = addBug(s, tool, x, y);
    if (!made) return { ok: false, reason: `The jar can't hold more ${sp.name}s` };
  }
  s.dew -= sp.cost;
  emit(s, { t: 'place', k: tool, x: made.x, y: made.y ?? SOIL_Y });
  return { ok: true };
}

// Free restart seeds if the jar has fully died out.
export function rescue(s) {
  for (const c of [6, 13, 20, 27, 32]) addPlant(s, 'grass', c * COLW + COLW / 2, 0.3);
  for (const col of s.cols) col.m = Math.max(col.m, 0.5);
}

// ---------- census ----------
export function census(s) {
  const c = { grass: 0, flower: 0, mushroom: 0, nibbler: 0, hunter: 0, snail: 0, firefly: 0, blooming: 0, plants: 0, biomass: 0, litter: 0 };
  for (const p of s.plants) {
    c[p.k]++;
    if (p.k !== 'mushroom') { c.plants++; c.biomass += p.size; }
    if (p.bloom) c.blooming++;
  }
  for (const b of s.bugs) c[b.k]++;
  for (const col of s.cols) c.litter += col.d;
  c.species = ['grass', 'flower', 'mushroom', 'nibbler', 'hunter', 'snail', 'firefly'].filter((k) => c[k] > 0).length;
  return c;
}

export function harmonyOf(s, c = census(s)) {
  let h = 0;
  for (const k of ['grass', 'flower', 'mushroom', 'nibbler', 'hunter', 'snail', 'firefly']) {
    h += SPECIES[k].weight * Math.sqrt(c[k]);
  }
  return Math.round(h * (1 + 0.1 * Math.min(s.thriving, 20)));
}

function checkUnlocks(s, c) {
  const u = s.unlocked;
  const tryUnlock = (k, cond) => {
    if (!u[k] && cond) { u[k] = true; emit(s, { t: 'unlock', k }); }
  };
  tryUnlock('flower', c.grass >= 6);
  tryUnlock('nibbler', c.plants >= 10);
  tryUnlock('hunter', c.nibbler >= 6);
  tryUnlock('snail', u.nibbler && c.litter >= 1.5);
  tryUnlock('firefly', s.stats.bloomed >= 3);
}

// ---------- step ----------
export function step(s, dt) {
  const prevDay = dayNumber(s);
  s.time += dt;
  const L = light(s);
  const night = L < 0.15;

  // water cycle: soil -> air -> condensation drips back (mostly at night)
  for (const col of s.cols) {
    const evap = col.m * 0.0035 * (0.3 + L) * dt;
    col.m -= evap;
    s.humidity += evap;
    const rot = col.d * 0.003 * dt; // litter slowly rots into nutrients
    col.d -= rot;
    col.n = Math.min(1.2, col.n + rot);
    if (col.n < 0.3) col.n += 0.0004 * dt; // slow mineral weathering
  }
  s.humidity -= s.humidity * 0.00015 * dt; // the lid isn't perfect
  const condense = s.humidity * (L < 0.3 ? 0.03 : 0.004) * dt;
  if (condense > 0) {
    s.humidity -= condense;
    const c = Math.floor(rand(s) * NCOL);
    const col = s.cols[c];
    col.m += condense;
    if (col.m > 1) { s.humidity += col.m - 1; col.m = 1; }
    if (rand(s) < condense * 8) emit(s, { t: 'drip', x: c * COLW + COLW / 2 });
  }

  // watering can refill
  if (s.can < 5) {
    s.canT += dt;
    if (s.canT >= 15) { s.canT = 0; s.can++; }
  } else s.canT = 0;

  stepPlants(s, dt, L, night);
  stepBugs(s, dt, night);

  // mushrooms appear on rich, littered soil at night
  if (night) {
    for (let i = 0; i < NCOL; i++) {
      const col = s.cols[i];
      if (col.d > 0.4 && rand(s) < 0.004 * dt) {
        if (!s.plants.some((p) => p.col === i && p.k === 'mushroom')) {
          const p = addPlant(s, 'mushroom', i * COLW + COLW / 2, 0.1);
          if (p) { s.stats.mushrooms++; emit(s, { t: 'mushroom', x: p.x }); }
        }
      }
    }
  }

  const c = census(s);
  s.dew += dt * (0.012 * c.biomass + 0.03 * c.species);
  s.harmony = harmonyOf(s, c);
  if (s.harmony > s.bestHarmony) s.bestHarmony = s.harmony;
  checkUnlocks(s, c);

  const day = dayNumber(s);
  if (day !== prevDay) {
    s.thriving = c.species >= 3 ? s.thriving + 1 : 0;
    emit(s, { t: 'day', day, thriving: s.thriving });
  }
  if (c.plants === 0 && s.bugs.length === 0 && c.mushroom === 0) emit(s, { t: 'empty' });
}

function stepPlants(s, dt, L, night) {
  const dead = [];
  for (const p of s.plants) {
    const cfg = PLANT[p.k];
    const col = s.cols[p.col];
    p.age += dt;
    if (p.k === 'mushroom') {
      if (night) p.size = Math.min(cfg.max, p.size + cfg.rate * dt);
      const take = Math.min(col.d, 0.02 * dt * p.size);
      col.d -= take;
      col.n = Math.min(1.2, col.n + take);
      if (p.age > cfg.maxAge || (!night && p.age > 60)) dead.push(p);
      continue;
    }
    const g = cfg.rate * L * Math.min(col.m * 1.5, 1) * Math.min(col.n * 1.5, 1) * (1 - p.size / cfg.max * 0.7) * dt;
    if (g > 0 && p.size < cfg.max) {
      p.size = Math.min(cfg.max, p.size + g);
      const use = Math.min(col.m, g * 0.8);
      col.m -= use;
      s.humidity += use; // transpiration: water goes back into the jar's air
      col.n = Math.max(0, col.n - g * 0.5);
    }
    const sip = Math.min(col.m, 0.0005 * dt * p.size);
    col.m -= sip;
    s.humidity += sip;
    if (col.m < 0.05) p.hp -= 0.012 * dt;
    else p.hp = Math.min(1, p.hp + 0.01 * dt);

    if (p.k === 'flower' && !p.bloom && p.size >= 0.9) {
      p.bloom = true;
      if (night && rand(s) < 0.25) p.v = 'moon'; // pale bells that open in the dark
      s.stats.bloomed++;
      emit(s, { t: 'bloom', x: p.x });
    }
    p.seedT += dt;
    if (p.k === 'grass' && p.size > 0.5 && p.seedT > 35) {
      p.seedT = 0;
      if (rand(s) < 0.45) {
        const nx = p.x + (rand(s) < 0.5 ? -1 : 1) * COLW * (1 + Math.floor(rand(s) * 2));
        // moss leaves the last slot in each column free for other plants
        if (nx > 2 && nx < W - 2 && s.cols[colOf(nx)].m > 0.15 && plantsInCol(s, colOf(nx)) < PLANTS_PER_COL - 1) addPlant(s, 'grass', nx);
      }
    } else if (p.k === 'flower' && p.bloom && p.seedT > (p.poll ? 20 : 45)) {
      p.seedT = 0;
      if (rand(s) < 0.6) {
        const nx = p.x + (rand(s) - 0.5) * COLW * 8;
        if (nx > 2 && nx < W - 2 && plantsInCol(s, colOf(nx)) < PLANTS_PER_COL - 1) addPlant(s, 'flower', nx);
      }
      p.poll = false;
    }
    if (p.hp <= 0 || p.age > cfg.maxAge) dead.push(p);
  }
  if (dead.length) {
    for (const p of dead) {
      if (p.k !== 'mushroom') s.cols[p.col].d += 0.5 * p.size + 0.05; // returns what it took from the soil
      s.stats.died++;
    }
    s.plants = s.plants.filter((p) => !dead.includes(p));
  }
}

function nearestPlant(s, b, filter) {
  let best = null, bd = 1e9;
  for (const p of s.plants) {
    if (!filter(p)) continue;
    const d = Math.abs(p.x - b.x);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function stepBugs(s, dt, night) {
  const plantsById = new Map(s.plants.map((p) => [p.id, p]));
  const killed = new Set();
  const born = [];
  for (const b of s.bugs) {
    if (killed.has(b.id)) continue;
    const cfg = BUG[b.k];
    b.age += dt;
    b.cd = Math.max(0, b.cd - dt);
    b.eat = 0;
    let decay = cfg.decay;

    if (b.k === 'nibbler') {
      let p = plantsById.get(b.tgt);
      if (!p || p.size <= GRAZE_FLOOR || rand(s) < 0.002) {
        // prefers moss; only turns to Glowbells when no moss is worth eating
        p = nearestPlant(s, b, (q) => q.k === 'grass' && q.size > GRAZE_FLOOR + 0.12) ||
            nearestPlant(s, b, (q) => q.k === 'flower' && q.size > GRAZE_FLOOR + 0.12);
        b.tgt = p ? p.id : 0;
      }
      if (p) {
        const dx = p.x - b.x;
        if (Math.abs(dx) < 4) {
          const bite = Math.max(0, Math.min(p.size - GRAZE_FLOOR, 0.025 * dt));
          p.size -= bite;
          b.energy += bite * 2.4;
          b.eat = 1;
          b.y = SOIL_Y - 2 - plantHeight(p) * 0.6;
        } else {
          b.dir = Math.sign(dx);
          b.x += b.dir * 18 * dt;
          b.y = SOIL_Y - 2;
        }
      } else wander(s, b, 10, dt, false);
    } else if (b.k === 'hunter') {
      let prey = null, pd = 220 * 220;
      for (const o of s.bugs) {
        if (o.k !== 'nibbler' || killed.has(o.id)) continue;
        const d = (o.x - b.x) ** 2 + (o.y - b.y) ** 2;
        if (d < pd) { pd = d; prey = o; }
      }
      if (prey && b.cd <= 0) {
        if (pd < 25) {
          killed.add(prey.id);
          s.cols[colOf(prey.x)].d += BUG.nibbler.litter;
          b.energy += 0.45;
          b.cd = 3;
          s.stats.eaten++;
          emit(s, { t: 'eat', x: b.x, y: b.y });
        } else {
          const d = Math.sqrt(pd);
          b.x += ((prey.x - b.x) / d) * 30 * dt;
          b.y += ((prey.y - b.y) / d) * 30 * dt;
          b.dir = Math.sign(prey.x - b.x) || b.dir;
        }
      } else {
        decay = 0.004; // no prey: rests and conserves energy
        wander(s, b, 14, dt, true);
      }
    } else if (b.k === 'snail') {
      let best = -1, bd = 1e9;
      for (let i = 0; i < NCOL; i++) {
        if (s.cols[i].d < 0.05) continue;
        const d = Math.abs(i * COLW + COLW / 2 - b.x) - s.cols[i].d * 40;
        if (d < bd) { bd = d; best = i; }
      }
      b.y = SOIL_Y - 2;
      if (best >= 0) {
        const tx = best * COLW + COLW / 2;
        const dx = tx - b.x;
        if (Math.abs(dx) < 4) {
          const col = s.cols[best];
          const take = Math.min(col.d, 0.03 * dt);
          col.d -= take;
          col.n = Math.min(1.2, col.n + take * 0.7);
          s.stats.recycled = (s.stats.recycled || 0) + take;
          b.energy += take * 1.5;
          b.eat = 1;
        } else {
          b.dir = Math.sign(dx);
          b.x += b.dir * 6 * dt;
        }
      } else {
        const p = nearestPlant(s, b, (q) => q.k === 'grass' && q.size > 0.3);
        if (p && Math.abs(p.x - b.x) < 4) {
          const bite = Math.max(0, Math.min(p.size - ROOT, 0.008 * dt));
          p.size -= bite;
          b.energy += bite;
          b.eat = 1;
        } else if (p) {
          b.dir = Math.sign(p.x - b.x);
          b.x += b.dir * 6 * dt;
        }
      }
    } else if (b.k === 'firefly') {
      if (night) {
        let p = plantsById.get(b.tgt);
        if (!p || !p.bloom || rand(s) < 0.004) {
          const opts = s.plants.filter((q) => q.bloom);
          p = opts.length ? opts[Math.floor(rand(s) * opts.length)] : null;
          b.tgt = p ? p.id : 0;
        }
        if (p) {
          const tx = p.x, ty = SOIL_Y - plantHeight(p) - 4;
          const dx = tx - b.x, dy = ty - b.y;
          const d = Math.hypot(dx, dy);
          if (d < 6) {
            b.energy += 0.04 * dt;
            b.eat = 1;
            if (!p.poll) { p.poll = true; s.stats.pollinated++; emit(s, { t: 'pollinate', x: tx, y: ty }); }
          } else {
            b.x += (dx / d) * 22 * dt;
            b.y += (dy / d) * 22 * dt;
            b.dir = Math.sign(dx) || b.dir;
          }
        } else {
          decay = 0.004; // no blooms tonight: drifts and waits
          wander(s, b, 16, dt, true);
        }
      } else {
        decay = 0.002; // resting in the day
        wander(s, b, 3, dt, true);
      }
    }

    b.energy -= decay * dt;
    b.x = clamp(b.x, 3, W - 3);
    if (b.energy >= cfg.breedAt && b.cd <= 0 && (b.k !== 'firefly' || night)) {
      b.energy -= cfg.breedCost;
      b.cd = cfg.breedCd;
      born.push([b.k, b.x + (rand(s) - 0.5) * 10, b.y, cfg.breedCost * 0.6]);
    }
    if (b.energy <= 0 || b.age > cfg.maxAge) killed.add(b.id);
  }
  if (killed.size) {
    for (const b of s.bugs) {
      if (!killed.has(b.id)) continue;
      if (b.k !== 'nibbler' || b.energy <= 0 || b.age > BUG.nibbler.maxAge) s.cols[colOf(b.x)].d += BUG[b.k].litter;
      s.stats.died++;
    }
    s.bugs = s.bugs.filter((b) => !killed.has(b.id));
  }
  for (const [k, x, y, e] of born) if (addBug(s, k, x, y, e)) emit(s, { t: 'born', k, x, y });
}

function wander(s, b, speed, dt, flier) {
  if (rand(s) < 0.02) b.dir = -b.dir;
  b.x += b.dir * speed * dt;
  if (b.x < 6 || b.x > W - 6) b.dir = -b.dir;
  if (flier) {
    b.vy = clamp(b.vy + (rand(s) - 0.5) * 40 * dt, -12, 12);
    b.y = clamp(b.y + b.vy * dt, 30, SOIL_Y - 8);
  }
}

// ---------- offline catch-up ----------
// Sim time is capped so a long absence doesn't wipe the jar; dew accrues at a gentle rate.
export function fastForward(s, seconds, maxSim = 1200) {
  const before = census(s);
  const stats0 = { ...s.stats };
  const simT = Math.min(Math.max(0, seconds), maxSim);
  const dt = 0.5;
  for (let t = 0; t < simT; t += dt) {
    step(s, dt);
    if (s.events.length > 150) s.events.length = 0;
  }
  s.events.length = 0;
  const bonus = Math.min(Math.max(0, seconds), 8 * 3600) / 60 * 0.5;
  s.dew += bonus;
  const after = census(s);
  return {
    seconds,
    simSeconds: simT,
    dew: Math.round(bonus),
    born: s.stats.born - stats0.born,
    died: s.stats.died - stats0.died,
    bloomed: s.stats.bloomed - stats0.bloomed,
    before, after,
  };
}

// ---------- save/load ----------
const r3 = (v) => Math.round(v * 1000) / 1000;
export function serialize(s) {
  return JSON.stringify(s, (k, v) => {
    if (k === 'events') return undefined;
    return typeof v === 'number' && !Number.isInteger(v) ? r3(v) : v;
  });
}

export function deserialize(str) {
  if (!str) return null;
  try {
    const s = JSON.parse(str);
    if (!s || s.v !== SAVE_VERSION || !Array.isArray(s.cols) || s.cols.length !== NCOL) return null;
    s.events = [];
    return s;
  } catch {
    return null;
  }
}
