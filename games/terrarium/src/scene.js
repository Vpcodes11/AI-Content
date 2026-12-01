// The room around the jar, painted once per screen size in watercolour.
// Storytelling details: a cottage on the hill (its window lights up at night), a washing line,
// a teacup gone cold beside the books, the candle someone lights after dark.
import {
  wash, bigWash, inkLine, dryBrush, softCopy, sampleQuad, ellipsePoly, leafPoly, polyPath,
  rectPoly, rotatePoly, rgba, shade, rng,
} from './paint.js';

const SEPIA = '#4a3428';
const COOL = '#6d6a9c'; // shadow colour

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

// ---------- wallpaper tile: a small sprig with berries, half-drop repeat ----------
function wallpaperTile(dpr) {
  const tw = 44, th = 64;
  const c = canvas(tw * dpr, th * dpr);
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sprig = (x, y, seed) => {
    const r = rng(seed);
    dryBrush(g, sampleQuad([x, y + 7], [x + 1.5, y + 1], [x - 0.5, y - 6], 8), '#9aa883', { seed, hairs: 2, spread: 0.5, alpha: 0.5, width: 0.45, gaps: 0.05 });
    for (const [ang, ly] of [[-2.5, 0], [-0.6, -2], [-2.7, -4]]) {
      const lp = leafPoly(5, 1.6, 6).map(([px, py]) => [x + px * Math.cos(ang) - py * Math.sin(ang), y + ly + px * Math.sin(ang) + py * Math.cos(ang)]);
      wash(g, lp, '#a9b98e', { seed: seed + ly, alpha: 0.3, layers: 3, jitter: 0.3, granulate: 0 });
    }
    for (let i = 0; i < 3; i++) {
      wash(g, ellipsePoly(x + 2 + i * 1.3, y + 3 + (i % 2) * 1.2, 0.9, 0.9, 8), '#d08a6a', { seed: seed + i * 3, alpha: 0.35, layers: 2, jitter: 0.2, granulate: 0 });
    }
    void r;
  };
  sprig(11, 16, 1);
  sprig(33, 48, 2);
  return { c, tw, th };
}

// ---------- sky, hills and the little cottage ----------
const PAL = {
  spring: { far: '#b8cba5', near: '#90b085', tree: '#f2b8c6', treeN: '#4a3f63' },
  summer: { far: '#a9c995', near: '#7fa873', tree: '#6f9a62', treeN: '#26304f' },
  autumn: { far: '#d4c08e', near: '#b9a06a', tree: '#d98a4a', treeN: '#4a3550' },
  winter: { far: '#eef1f4', near: '#dfe6ec', tree: '#8a9a94', treeN: '#4c5677' },
};

function paintSky(g, x, y, w, h, night, dpr, moonAt, season = 'summer') {
  const pal = PAL[season] || PAL.summer;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const sk = g.createLinearGradient(0, y, 0, y + h);
  if (night) { sk.addColorStop(0, '#1b2346'); sk.addColorStop(0.7, '#3a416d'); sk.addColorStop(1, '#585a86'); }
  else { sk.addColorStop(0, '#97c6d4'); sk.addColorStop(0.6, '#d9e6d6'); sk.addColorStop(1, '#f6dcb4'); }
  g.fillStyle = sk;
  g.fillRect(x, y, w, h);

  // wet-in-wet: soft blooms of colour, painted on a layer then softened
  const lay = canvas(w * dpr, h * dpr);
  const lg = lay.getContext('2d');
  lg.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = rng(night ? 202 : 101);
  for (let i = 0; i < 9; i++) {
    const cx = r() * w, cy = r() * h * 0.7, rad = 30 + r() * 60;
    bigWash(lg, ellipsePoly(cx, cy, rad, rad * 0.6, 20), night ? (i % 2 ? '#2c3562' : '#47406f') : (i % 2 ? '#b5d9e1' : '#f3e2c6'), 0.18, 300 + i, 10, 3);
  }
  if (!night) {
    // clouds: lit tops, cool violet undersides
    for (let i = 0; i < 4; i++) {
      const cx = 20 + r() * (w - 40), cy = 18 + r() * h * 0.3, s = 14 + r() * 14;
      const lobes = [[0, 0, 1], [-0.95, 0.3, 0.7], [0.95, 0.25, 0.75], [0.35, -0.5, 0.72], [-0.4, -0.35, 0.62]];
      for (const [dx, dy, k] of lobes) bigWash(lg, ellipsePoly(cx + dx * s, cy + dy * s, s * k, s * k * 0.78, 18), '#fffaf0', 0.45, 400 + i, 2, 3);
      bigWash(lg, ellipsePoly(cx, cy + s * 0.4, s * 1.55, s * 0.32, 18), '#b9b3cf', 0.35, 450 + i, 2, 2);
    }
  } else {
    for (let i = 0; i < 70; i++) {
      const a = 0.35 + r() * 0.65, sz = r() < 0.12 ? 1.8 : 1;
      lg.fillStyle = `rgba(255,246,215,${a})`;
      lg.beginPath(); lg.arc(r() * w, r() * h * 0.66, sz * 0.7, 0, Math.PI * 2); lg.fill();
    }
  }
  g.drawImage(softCopy(lay, 1.4 * dpr, 8), x, y, w, h);

  if (night) {
    const [mx, my] = moonAt || [x + w * 0.74, y + h * 0.2];
    const mr = Math.min(16, Math.max(10, w * 0.04));
    const mg = g.createRadialGradient(mx, my, mr, mx, my, mr * 4.5);
    mg.addColorStop(0, 'rgba(255,240,200,0.32)');
    mg.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = mg;
    g.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10);
    const moon = [];
    for (let i = 0; i <= 24; i++) { const a = -Math.PI / 2 + (i / 24) * Math.PI * 2 * 0.62 - 0.6; moon.push([mx + Math.cos(a) * mr, my + Math.sin(a) * mr]); }
    for (let i = 24; i >= 0; i--) { const a = -Math.PI / 2 + (i / 24) * Math.PI * 2 * 0.62 - 0.6; moon.push([mx - mr * 0.35 + Math.cos(a) * mr * 0.82, my - mr * 0.15 + Math.sin(a) * mr * 0.82]); }
    wash(g, moon, '#f6ecc9', { seed: 7, alpha: 0.6, layers: 4, jitter: 0.6, granulate: 0.4 });
  }

  // hills: far (pale, cool) to near (warmer, more contrast) = aerial perspective
  const hillR = rng(55);
  const hill = (base, amp, seed) => {
    const pts = [[x - 10, y + h + 10]];
    for (let i = 0; i <= 12; i++) pts.push([x - 10 + ((w + 20) / 12) * i, base - Math.sin(i * 0.9 + seed) * amp - hillR() * amp * 0.4]);
    pts.push([x + w + 10, y + h + 10]);
    return pts;
  };
  const far = hill(y + h * 0.72, 10, 1), near = hill(y + h * 0.84, 8, 4);
  wash(g, far, night ? (season === 'winter' ? '#5a6488' : '#2e3760') : pal.far, { seed: 61, alpha: 0.6, layers: 4, jitter: 2, granulate: 0.15 });
  // cottage on the far hill
  const hx = x + w * 0.3, hy = y + h * 0.7;
  const walls = rectPoly(hx - 7, hy - 7, 14, 9, 3);
  const roof = [[hx - 9, hy - 6.5], [hx, hy - 14], [hx + 9, hy - 6.5]];
  wash(g, walls, night ? '#5b5a78' : '#efe4cf', { seed: 62, alpha: 0.7, layers: 3, jitter: 0.3, granulate: 0 });
  wash(g, roof, night ? '#4a3c55' : '#c9705a', { seed: 63, alpha: 0.7, layers: 3, jitter: 0.3, granulate: 0 });
  dryBrush(g, [[hx + 4, hy - 13], [hx + 4, hy - 17]], night ? '#3b3550' : '#7a5a4a', { seed: 64, hairs: 2, spread: 1.2, alpha: 0.8, width: 0.8, gaps: 0 });
  g.fillStyle = night ? '#ffd773' : '#7d8aa0';
  g.fillRect(hx - 2, hy - 4, 3, 3);
  if (night) {
    const wg = g.createRadialGradient(hx - 0.5, hy - 2.5, 0, hx - 0.5, hy - 2.5, 12);
    wg.addColorStop(0, 'rgba(255,215,120,0.55)'); wg.addColorStop(1, 'rgba(255,215,120,0)');
    g.fillStyle = wg; g.fillRect(hx - 13, hy - 14, 26, 24);
  } else {
    // chimney smoke and a washing line
    dryBrush(g, sampleQuad([hx + 4, hy - 18], [hx + 10, hy - 26], [hx + 4, hy - 34], 12), '#ffffff', { seed: 65, hairs: 3, spread: 2.5, alpha: 0.5, width: 1, gaps: 0.2 });
    dryBrush(g, [[hx + 10, hy - 3], [hx + 16, hy - 2], [hx + 22, hy - 3]], SEPIA, { seed: 66, hairs: 1, alpha: 0.5, width: 0.35, gaps: 0 });
    for (const [cx, col] of [[hx + 13, '#e8a0a8'], [hx + 18, '#8fb9c9']]) g.fillStyle = col, g.fillRect(cx, hy - 2.5, 2, 2.5);
  }
  inkLine(g, walls, { seed: 67, width: 0.5, lose: 0.3, color: SEPIA, alpha: 0.6 });
  inkLine(g, roof, { seed: 68, width: 0.5, lose: 0.3, color: SEPIA, alpha: 0.6, closed: false });
  // trees
  for (let i = 0; i < 8; i++) {
    const tx = x + hillR() * w, ty = y + h * (0.7 + hillR() * 0.06);
    if (Math.abs(tx - hx) < 14) continue;
    if (season === 'winter' && !night) wash(g, ellipsePoly(tx, ty - 10, 3, 2, 10), '#ffffff', { seed: 75 + i, alpha: 0.7, layers: 2, jitter: 0.3, granulate: 0 });
    wash(g, ellipsePoly(tx, ty - 6, 3.6 + hillR() * 2.5, 6 + hillR() * 3, 12), night ? pal.treeN : pal.tree, { seed: 70 + i, alpha: 0.5, layers: 3, jitter: 0.8, granulate: 0.3 });
  }
  wash(g, near, night ? (season === 'winter' ? '#4b5478' : '#232c4a') : pal.near, { seed: 80, alpha: 0.6, layers: 4, jitter: 2, granulate: 0.25 });
  // fence on the near hill
  for (let i = 0; i < 7; i++) {
    const fx = x + w * 0.55 + i * 9, fy = y + h * 0.86 - i * 0.6;
    dryBrush(g, [[fx, fy], [fx, fy - 7]], night ? '#1c2440' : '#7a6150', { seed: 90 + i, hairs: 1, alpha: 0.7, width: 0.9, gaps: 0 });
  }
  dryBrush(g, [[x + w * 0.55, y + h * 0.86 - 5], [x + w * 0.55 + 54, y + h * 0.86 - 9]], night ? '#1c2440' : '#7a6150', { seed: 99, hairs: 1, alpha: 0.6, width: 0.6, gaps: 0.1 });
  g.restore();
}

// ---------- curtain with folds and a small floral print ----------
function paintCurtain(g, x, y, w, h, dir, seed) {
  const ty = y + h * 0.62;
  const pinch = dir > 0 ? x + w * 0.3 : x + w * 0.7;
  const pts = [
    ...sampleQuad([x, y], [x + w * 0.5, y + 2], [x + w, y], 6),
    ...sampleQuad([x + w, y], [x + w, ty - 40], [dir > 0 ? pinch + 8 : x + w, ty], 10).slice(1),
    ...sampleQuad([dir > 0 ? pinch + 8 : x + w, ty], [x + w + dir * 4, y + h - 10], [x + w * (dir > 0 ? 0.9 : 1), y + h], 8).slice(1),
  ];
  // scalloped hem
  for (let i = 4; i >= 0; i--) pts.push(...sampleQuad(pts[pts.length - 1], [x + (w / 4) * (i + 0.5), y + h + 7], [x + (w / 4) * i, y + h], 4).slice(1));
  pts.push(...sampleQuad(pts[pts.length - 1], [x - dir * 4, y + h - 10], [dir > 0 ? x : pinch - 8, ty], 8).slice(1));
  pts.push(...sampleQuad(pts[pts.length - 1], [x, ty - 40], [x, y], 10).slice(1, -1));

  wash(g, pts, '#dca39a', { seed, alpha: 0.45, layers: 5, jitter: 1.6, granulate: 0.08 });
  g.save();
  polyPath(g, pts);
  g.clip();
  // folds: cool darks and warm lifted lights, gathered toward the tie-back
  const r = rng(seed + 5);
  for (let i = 0; i < 6; i++) {
    const fx = x + (w / 6) * (i + 0.5);
    const gx = mix(fx, pinch, 0.65);
    const fold = [...sampleQuad([fx - 3, y], [fx - 2, ty - 30], [gx - 1.5, ty], 10), ...sampleQuad([gx + 1.5, ty], [fx + 2, ty - 30], [fx + 3, y], 10)];
    const below = [...sampleQuad([gx - 1.5, ty], [fx - 4, y + h * 0.85], [fx - 4, y + h], 8), ...sampleQuad([fx + 4, y + h], [fx + 4, y + h * 0.85], [gx + 1.5, ty], 8)];
    const col = i % 2 ? shade('#c07f77', -0.1) : '#f0c4b8';
    wash(g, fold, col, { seed: seed + i * 7, alpha: i % 2 ? 0.35 : 0.25, layers: 3, jitter: 1.5, granulate: 0 });
    wash(g, below, col, { seed: seed + i * 9, alpha: i % 2 ? 0.35 : 0.25, layers: 3, jitter: 1.5, granulate: 0 });
  }
  // tiny floral print
  for (let i = 0; i < Math.floor(w * h * 0.004); i++) {
    const px = x + r() * w, py = y + r() * h;
    g.fillStyle = 'rgba(255,248,236,0.55)';
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.beginPath(); g.arc(px + Math.cos(a) * 1.3, py + Math.sin(a) * 1.3, 0.8, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(233,196,106,0.8)';
    g.beginPath(); g.arc(px, py, 0.6, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  inkLine(g, pts, { seed: seed + 11, width: 1, lose: 0.3, color: '#6b3b34', alpha: 0.65 });
  // tie-back ribbon with a little bow
  const band = rectPoly(x - 2, ty - 4, w + 4, 8, 6);
  wash(g, band, '#e9c46a', { seed: seed + 12, alpha: 0.6, layers: 4, jitter: 0.6, granulate: 0.3, shadow: [x + w / 2, ty + 3, w / 2, 2] });
  inkLine(g, band, { seed: seed + 13, width: 0.8, lose: 0.3, color: SEPIA, alpha: 0.7 });
  const bx = dir > 0 ? x + w - 4 : x + 4;
  for (const sgn of [-1, 1]) {
    const loop = ellipsePoly(bx + sgn * 5, ty - 2, 5, 3, 12);
    wash(g, loop, '#e2b552', { seed: seed + 14 + sgn, alpha: 0.6, layers: 3, jitter: 0.4, granulate: 0 });
    inkLine(g, loop, { seed: seed + 16 + sgn, width: 0.7, lose: 0.2, color: SEPIA, alpha: 0.7 });
  }
}

const mix = (a, b, t) => a + (b - a) * t;

// ---------- props ----------
function paintCandle(g, x, y, s) {
  const holder = ellipsePoly(x, y, 16 * s, 5 * s, 20);
  wash(g, holder, '#c9a05a', { seed: 501, alpha: 0.55, layers: 4, jitter: 0.6, granulate: 0.5, shadow: [x + 6 * s, y + 2 * s, 10 * s, 3 * s], lift: [x - 7 * s, y - 2 * s, 4 * s, 1.2 * s] });
  inkLine(g, holder, { seed: 502, width: 0.9, color: SEPIA });
  const body = rectPoly(x - 6 * s, y - 36 * s, 12 * s, 34 * s, 5);
  wash(g, body, '#f1e6d0', { seed: 503, alpha: 0.6, layers: 4, jitter: 0.5, granulate: 0.2, shadow: [x + 4 * s, y - 18 * s, 3 * s, 16 * s] });
  // a wax drip
  wash(g, [[x - 6 * s, y - 35 * s], [x - 3 * s, y - 35 * s], [x - 3.5 * s, y - 26 * s], [x - 5 * s, y - 24 * s], [x - 6 * s, y - 27 * s]], '#f8efdc', { seed: 504, alpha: 0.7, layers: 2, jitter: 0.3, granulate: 0 });
  inkLine(g, body, { seed: 505, width: 0.9, color: SEPIA, lose: 0.25 });
  dryBrush(g, [[x, y - 36 * s], [x + 0.5, y - 40 * s]], SEPIA, { seed: 506, hairs: 1, alpha: 0.9, width: 0.8, gaps: 0 });
  return { x, y: y - 44 * s, s };
}

function paintBooksAndTea(g, x, y, s) {
  const books = [['#8fb3a4', 56, 10], ['#d9a05b', 50, 9], ['#c4705a', 60, 11]];
  let yy = y;
  books.forEach(([col, bw, bh], i) => {
    const bx = x - (bw * s) / 2 + (i - 1) * 3;
    const poly = rectPoly(bx, yy - bh * s, bw * s, bh * s, 6);
    wash(g, poly, col, { seed: 520 + i, alpha: 0.55, layers: 4, jitter: 0.5, granulate: 0.6, shadow: [bx + bw * s * 0.8, yy - 2, bw * s * 0.3, 2] });
    // page edges and a title band
    wash(g, rectPoly(bx + bw * s - 6, yy - bh * s + 2, 4, bh * s - 4, 2), '#f4ead6', { seed: 530 + i, alpha: 0.8, layers: 2, jitter: 0.2, granulate: 0 });
    dryBrush(g, [[bx + 8, yy - bh * s / 2], [bx + bw * s * 0.45, yy - bh * s / 2]], '#f1d38a', { seed: 540 + i, hairs: 2, spread: 1.2, alpha: 0.8, width: 0.6, gaps: 0.05 });
    inkLine(g, poly, { seed: 550 + i, width: 0.85, color: SEPIA, lose: 0.25 });
    yy -= bh * s;
  });
  // succulent in a terracotta pot
  const pot = [[x - 9 * s, yy], [x + 9 * s, yy], [x + 7 * s, yy - 12 * s], [x - 7 * s, yy - 12 * s]];
  const potP = [];
  for (let i = 0; i < 4; i++) { const a = pot[i], b = pot[(i + 1) % 4]; for (let k = 0; k < 4; k++) potP.push([a[0] + (b[0] - a[0]) * k / 4, a[1] + (b[1] - a[1]) * k / 4]); }
  wash(g, potP, '#c8664a', { seed: 560, alpha: 0.55, layers: 4, jitter: 0.4, granulate: 0.8, shadow: [x + 5 * s, yy - 6 * s, 4 * s, 6 * s] });
  inkLine(g, potP, { seed: 561, width: 0.85, color: SEPIA });
  for (const [k, a] of [-2.4, -1.95, -1.57, -1.2, -0.75].entries()) {
    const lp = leafPoly(11 * s, 3 * s, 8).map(([px, py]) => [x + px * Math.cos(a) - py * Math.sin(a), yy - 12 * s + px * Math.sin(a) + py * Math.cos(a)]);
    wash(g, lp, k % 2 ? '#8fbf86' : '#a5cf96', { seed: 570 + k, alpha: 0.55, layers: 3, jitter: 0.3, granulate: 0.3 });
    inkLine(g, lp, { seed: 580 + k, width: 0.7, color: '#2f4a2c', lose: 0.3 });
  }
  // a teacup gone cold
  const cx = x + 58 * s, cy = y;
  const cup = [...sampleQuad([cx - 10 * s, cy - 13 * s], [cx - 9 * s, cy], [cx, cy], 8), ...sampleQuad([cx, cy], [cx + 9 * s, cy], [cx + 10 * s, cy - 13 * s], 8).slice(1)];
  const saucer = ellipsePoly(cx, cy, 15 * s, 3.5 * s, 18);
  wash(g, saucer, '#f2ebe0', { seed: 590, alpha: 0.7, layers: 3, jitter: 0.4, granulate: 0, shadow: [cx + 6 * s, cy + 1, 8 * s, 2] });
  inkLine(g, saucer, { seed: 591, width: 0.8, color: SEPIA });
  wash(g, cup, '#f4eee4', { seed: 592, alpha: 0.75, layers: 3, jitter: 0.4, granulate: 0, shadow: [cx + 5 * s, cy - 6 * s, 4 * s, 7 * s] });
  wash(g, ellipsePoly(cx, cy - 13 * s, 10 * s, 2.4 * s, 16), '#a86b3c', { seed: 593, alpha: 0.6, layers: 3, jitter: 0.2, granulate: 0.4 });
  dryBrush(g, sampleQuad([cx - 9 * s, cy - 7 * s], [cx, cy - 4 * s], [cx + 9 * s, cy - 7 * s], 10), '#8fb3a4', { seed: 594, hairs: 2, spread: 1, alpha: 0.7, width: 0.6, gaps: 0 });
  inkLine(g, cup, { seed: 595, width: 0.9, color: SEPIA, closed: false });
  inkLine(g, ellipsePoly(cx + 12 * s, cy - 8 * s, 3.2 * s, 3.6 * s, 12), { seed: 596, width: 0.9, color: SEPIA, lose: 0.4 });
}

// ---------- full room ----------
export function paintRoom(view, J, dpr, season = 'summer') {
  const { cssW, cssH, scale } = view;
  const c = canvas(cssW * dpr, cssH * dpr);
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const tableY = J.bottom - 22 * scale;
  const props = {};

  // wall: warm paper with uneven washes
  g.fillStyle = '#f2e5cb';
  g.fillRect(0, 0, cssW, cssH);
  const r = rng(11);
  for (let i = 0; i < 14; i++) {
    const cx = r() * cssW, cy = r() * tableY, rad = 80 + r() * 160;
    bigWash(g, ellipsePoly(cx, cy, rad, rad * 0.7, 18), i % 3 ? '#e8d6b4' : '#efe0c4', 0.22, 700 + i, 30, 2);
  }
  // wallpaper stripes (dry brush) and sprigs
  for (let x = 6; x < cssW; x += 44) {
    dryBrush(g, [[x, 0], [x + 0.5, tableY * 0.5], [x, tableY]], '#dcc59e', { seed: 800 + x, hairs: 5, spread: 9, alpha: 0.28, width: 1.4, gaps: 0.02 });
  }
  const tile = wallpaperTile(dpr);
  for (let yy = -10; yy < tableY; yy += tile.th) for (let xx = 10; xx < cssW; xx += tile.tw) g.drawImage(tile.c, xx, yy, tile.tw, tile.th);
  // window light falling on the wall (warm) around the window
  const ww = Math.min(cssW - 20, J.w * 1.6);
  const wx = J.cx - ww / 2;
  const wy = Math.max(-20, J.top - 70 * scale);
  const wh = J.top + J.h * 0.58 - wy;
  const f = Math.max(6, 9 * scale);
  props.window = { x: wx, y: wy, w: ww, h: wh, f };

  const panes = [
    [wx, wy, ww / 2 - f / 2, wh * 0.45 - f / 2],
    [wx + ww / 2 + f / 2, wy, ww / 2 - f / 2, wh * 0.45 - f / 2],
    [wx, wy + wh * 0.45 + f / 2, ww / 2 - f / 2, wh * 0.55 - f / 2],
    [wx + ww / 2 + f / 2, wy + wh * 0.45 + f / 2, ww / 2 - f / 2, wh * 0.55 - f / 2],
  ];
  props.panes = panes;
  // the moon sits in the upper-left pane, away from the tag and below the cork so it is never hidden by it
  props.moon = [wx + ww * 0.24, Math.min(wy + wh * 0.36, Math.max(wy + wh * 0.14, J.top + J.h * 0.2))];
  paintSky(g, wx, wy, ww, wh, false, dpr, null, season);
  props.cottage = [wx + ww * 0.3 - 0.5, wy + wh * 0.7 - 2.5];
  if (season === 'winter') {
    // frost creeping in from the pane corners
    for (const [px, py, pw, ph] of [[wx, wy, ww / 2, wh * 0.45], [wx + ww / 2, wy, ww / 2, wh * 0.45], [wx, wy + wh * 0.45, ww / 2, wh * 0.55], [wx + ww / 2, wy + wh * 0.45, ww / 2, wh * 0.55]]) {
      for (const [cx, cy, ang] of [[px + 4, py + ph - 4, -0.8], [px + pw - 4, py + ph - 4, -2.3]]) {
        for (let k = 0; k < 5; k++) {
          const a = ang + (k - 2) * 0.25, L = 10 + k * 3;
          dryBrush(g, [[cx, cy], [cx + Math.cos(a) * L, cy + Math.sin(a) * L]], '#ffffff', { seed: k + (cx | 0), hairs: 2, spread: 1, alpha: 0.55, width: 0.5, gaps: 0.1 });
        }
      }
    }
  }
  // glass reflections on each pane
  for (const [px, py, pw, ph] of panes) {
    dryBrush(g, [[px + pw * 0.15, py + ph * 0.55], [px + pw * 0.45, py + ph * 0.1]], '#ffffff', { seed: px | 0, hairs: 4, spread: 3, alpha: 0.35, width: 0.8, gaps: 0.1 });
  }
  // frame: painted wood, lit on the left, shadowed on the right
  const woodPieces = [
    rectPoly(wx - f, wy - f, ww + f * 2, f, 8), rectPoly(wx - f, wy, f, wh, 8), rectPoly(wx + ww, wy, f, wh, 8),
    rectPoly(wx + ww / 2 - f / 2, wy, f, wh, 8), rectPoly(wx, wy + wh * 0.45 - f / 2, ww, f, 8),
  ];
  woodPieces.forEach((p, i) => {
    wash(g, p, '#c99e72', { seed: 900 + i, alpha: 0.55, layers: 4, jitter: 0.7, granulate: 0.3 });
    inkLine(g, p, { seed: 910 + i, width: 0.9, color: SEPIA, lose: 0.3, alpha: 0.7 });
  });
  const sill = rectPoly(wx - f - 8, wy + wh, ww + f * 2 + 16, f * 1.4, 10);
  wash(g, sill, '#b98b5e', { seed: 920, alpha: 0.6, layers: 4, jitter: 0.6, granulate: 0.4, lift: [wx + ww * 0.2, wy + wh + 2, ww * 0.25, 1.2] });
  inkLine(g, sill, { seed: 921, width: 1, color: SEPIA, lose: 0.25 });
  bigWash(g, rectPoly(wx - f - 8, wy + wh + f * 1.4, ww + f * 2 + 16, 8, 8), COOL, 0.16, 922, 2, 2);

  // curtain rod and curtains
  const rodY = wy - f - 10;
  dryBrush(g, [[wx - 52, rodY], [wx + ww + 52, rodY]], '#7a5236', { seed: 930, hairs: 4, spread: 3, alpha: 0.9, width: 1.2, gaps: 0 });
  for (const ex of [wx - 54, wx + ww + 54]) {
    const ball = ellipsePoly(ex, rodY, 5, 5, 12);
    wash(g, ball, '#8a5d3d', { seed: 931 + ex, alpha: 0.7, layers: 3, jitter: 0.3, granulate: 0, lift: [ex - 1.5, rodY - 1.5, 1.4, 1.2] });
    inkLine(g, ball, { seed: 932, width: 0.8, color: SEPIA });
  }
  const cw = Math.max(40, ww * 0.2);
  paintCurtain(g, wx - 34, rodY, cw, wh + f + 60, 1, 1000);
  paintCurtain(g, wx + ww + 34 - cw, rodY, cw, wh + f + 60, -1, 1100);

  // the table / sill top: planks, grain, a knot, the light from the window
  const tbl = rectPoly(-10, tableY, cssW + 20, cssH - tableY + 10, 16);
  wash(g, tbl, '#c48d5c', { seed: 1200, alpha: 0.7, layers: 4, jitter: 2, granulate: 0 });
  const planks = 3;
  const ph = Math.max(26, (cssH - tableY) / planks);
  for (let i = 0; i < planks + 1; i++) {
    const py = tableY + i * ph;
    bigWash(g, rectPoly(-10, py, cssW + 20, ph, 10), i % 2 ? '#b77f50' : '#cf9a68', 0.2, 1210 + i, 3, 2);
    for (let k = 0; k < 4; k++) {
      const gy = py + 5 + k * (ph / 4.5);
      const pts = [];
      for (let xx = -10; xx <= cssW + 10; xx += 24) pts.push([xx, gy + Math.sin(xx * 0.02 + i + k) * 2.2]);
      dryBrush(g, pts, '#9a6640', { seed: 1220 + i * 10 + k, hairs: 2, spread: 1.4, alpha: 0.35, width: 0.6, gaps: 0.12 });
    }
    if (i > 0) dryBrush(g, [[-10, py], [cssW + 10, py]], '#6e4329', { seed: 1240 + i, hairs: 2, spread: 0.8, alpha: 0.55, width: 0.7, gaps: 0.02 });
  }
  const kx = cssW * 0.78, ky = tableY + ph * 0.55;
  for (let k = 0; k < 3; k++) inkLine(g, ellipsePoly(kx, ky, 6 + k * 4, 2 + k * 1.4, 16), { seed: 1250 + k, width: 0.6, color: '#8a5a37', lose: 0.3, alpha: 0.6 });
  dryBrush(g, [[-10, tableY + 1], [cssW + 10, tableY + 1]], '#f4d3a8', { seed: 1260, hairs: 2, spread: 0.8, alpha: 0.7, width: 0.8, gaps: 0.05 });
  // warm window light lands on the table, skewed to the right (light from upper left)
  g.save();
  g.globalCompositeOperation = 'screen';
  const lightPoly = [[wx + ww * 0.05, tableY + 4], [wx + ww * 0.85, tableY + 4], [wx + ww * 1.05, cssH], [wx + ww * 0.2, cssH]];
  bigWash(g, lightPoly, '#ffe3b0', 0.12, 1270, 6, 3);
  g.restore();
  // the jar's shadow: cool violet, cast to the lower right
  bigWash(g, ellipsePoly(J.cx + 22 * scale, J.bottom - 4 * scale, J.w * 0.55, 9 * scale, 24), COOL, 0.22, 1280, 3, 3);
  bigWash(g, ellipsePoly(J.cx + 8 * scale, J.bottom - 6 * scale, J.w * 0.4, 5 * scale, 24), '#4b3f63', 0.18, 1281, 2, 2);

  const left = J.x0, right = cssW - J.x1;
  if (left > 64) props.candle = paintCandle(g, J.x0 - Math.min(48, left * 0.5), tableY + 14, Math.max(0.8, scale));
  if (right > 80) paintBooksAndTea(g, J.x1 + Math.min(70, right * 0.42), tableY + 16, Math.max(0.8, scale));

  return { canvas: c, props, tableY };
}

// Night: the same room under a cool wash, a fresh night sky in the panes, moonlight on the sill.
export function paintNight(day, view, dpr, season = 'summer') {
  const { cssW, cssH } = view;
  const c = canvas(cssW * dpr, cssH * dpr);
  const g = c.getContext('2d');
  g.drawImage(day.canvas, 0, 0);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#5e6593';
  g.fillRect(0, 0, cssW, cssH);
  g.globalCompositeOperation = 'source-over';
  const { x, y, w, h } = day.props.window;
  g.save();
  g.beginPath();
  for (const [px, py, pw, ph] of day.props.panes) g.rect(px, py, pw, ph);
  g.clip();
  paintSky(g, x, y, w, h, true, dpr, day.props.moon, season);
  g.restore();
  g.save();
  g.globalCompositeOperation = 'screen';
  bigWash(g, [[x + w * 0.1, day.tableY + 4], [x + w * 0.9, day.tableY + 4], [x + w * 1.1, cssH], [x + w * 0.25, cssH]], '#9fb2ff', 0.1, 1300, 6, 3);
  g.restore();
  return { canvas: c, props: day.props, tableY: day.tableY };
}
