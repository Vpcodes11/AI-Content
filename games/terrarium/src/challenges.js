// Daily challenge: one goal per calendar day, same for every player on that date.
import { census } from './sim.js';

const TEMPLATES = [
  { id: 'bloom',   needs: 'flower',  make: (n) => ({ text: `Have ${n} Glowbells in bloom at once`, n }), range: [4, 8],
    check: (s, c, g) => c.blooming >= g.n },
  { id: 'species', needs: 'nibbler', make: (n) => ({ text: `Keep ${n} species alive at the same time`, n }), range: [4, 5],
    check: (s, c, g) => c.species >= g.n },
  { id: 'hunters', needs: 'hunter',  make: (n) => ({ text: `Have ${n} Dotbeetles alive`, n }), range: [2, 4],
    check: (s, c, g) => c.hunter >= g.n },
  { id: 'harmony', needs: 'grass',   make: (n) => ({ text: `Reach ${n} harmony`, n }), range: [12, 30], scale: 10,
    check: (s, c, g) => s.harmony >= g.n },
  { id: 'moss',    needs: 'grass',   make: (n) => ({ text: `Grow ${n} Moss plants`, n }), range: [15, 30],
    check: (s, c, g) => c.grass >= g.n },
  { id: 'snails',  needs: 'snail',   make: (n) => ({ text: `Have ${n} Snails clearing litter`, n }), range: [2, 4],
    check: (s, c, g) => c.snail >= g.n },
  { id: 'glow',    needs: 'firefly', make: (n) => ({ text: `Have ${n} Fireflies alive`, n }), range: [3, 6],
    check: (s, c, g) => c.firefly >= g.n },
];

export const CHALLENGE_REWARD = 60;

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function todayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

// Picks among goals the player has unlocked, so a new player never gets an impossible one.
export function challengeFor(s, key) {
  const pool = TEMPLATES.filter((t) => s.unlocked[t.needs]);
  const h = hash(key);
  const t = pool[h % pool.length];
  const [lo, hi] = t.range;
  const n = (lo + ((h >>> 8) % (hi - lo + 1))) * (t.scale || 1);
  return { id: t.id, key, ...t.make(n) };
}

export function checkChallenge(s, goal) {
  const t = TEMPLATES.find((x) => x.id === goal.id);
  return !!t && t.check(s, census(s), goal);
}
