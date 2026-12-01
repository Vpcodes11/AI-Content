// Storybook renderer: gouache palette, ink outlines, paper grain, a windowsill scene.
// Everything is drawn in code (no image files). Static layers are cached per screen size.
import { W, H, SOIL_Y, NCOL, COLW, DAY_LEN, light, plantHeight } from './sim.js';
import { wash, inkLine, dryBrush, makeSprite, drawSprite, softCopy, sampleQuad, ellipsePoly, leafPoly, polyPath, wobble, rgba, shade, rng as prng, rectPoly } from './paint.js';
import { paintRoom, paintNight } from './scene.js';
let SEASON = 'spring';
let LAMP_SIGNAL = false;
export function setScene(season, lampSignal) { SEASON = season || 'spring'; LAMP_SIGNAL = !!lampSignal; }

// ---------- palette ----------
const INK = '#3a2a22';
const INK_SOFT = 'rgba(58,42,34,0.45)';
const C = {
  wall: '#efe2c8', wallStripe: '#e8d8ba', sprig: '#cdb48d',
  frame: '#c99e72', frameDark: '#a87d55',
  curtain: '#d99a8f', curtainDark: '#bf7f76', curtainLight: '#e8b5aa',
  wood: '#c48c5c', woodDark: '#9a6a45', woodLight: '#d6a274', woodGrain: '#ad774b',
  mossDark: '#4f7a3f', moss: '#6f9a4e', mossLight: '#9cc56e', mossHi: '#c9df98',
  leaf: '#7aa862', leafDark: '#557f45', stem: '#5f8c4c',
  soilTop: '#6e4b35', soil: '#5a3c2a', soilDark: '#3f2a1e', crumb: '#8a6448',
  charcoal: '#3b3532', pebble: '#c2b5a0', pebbleDark: '#958873', sand: '#dcc59a',
  bells: ['#eba2b6', '#f1c27b', '#b9a3dd', '#f3a48a', '#9fd0d6'],
  litter: ['#c98a4b', '#b5653a', '#d9a85a', '#8e6b3f'],
  cork: '#d4a373', corkDark: '#b07f4e', twine: '#a4744a', paper: '#f6ecd9',
  cheek: 'rgba(240,138,154,0.75)',
};

// Jar geometry in world units (interior is x 0..W, y 0..H).
const GLASS = 10;
const NECK = 30;
const NECKW = W * 0.64;
const CORK = 24;

// ---------- helpers ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
function hash(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
function lerpColor(a, b, t) {
  const x = hex(a), y = hex(b);
  return `rgb(${Math.round(mix(x[0], y[0], t))},${Math.round(mix(x[1], y[1], t))},${Math.round(mix(x[2], y[2], t))})`;
}
function inkStroke(ctx, w = 1, color = INK) {
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}
function blob(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
}
function leafPath(ctx, x, y, len, wid, ang) {
  // pointed leaf from (x,y) toward angle
  const c = Math.cos(ang), s = Math.sin(ang);
  const tx = x + c * len, ty = y + s * len;
  const nx = -s * wid, ny = c * wid;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + c * len * 0.5 + nx, y + s * len * 0.5 + ny, tx, ty);
  ctx.quadraticCurveTo(x + c * len * 0.5 - nx, y + s * len * 0.5 - ny, x, y);
  ctx.closePath();
  return [tx, ty];
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Apothecary jar outline, grown outward by o.
function jarPath(ctx, o) {
  const nl = (W - NECKW) / 2 - o, nr = W - (W - NECKW) / 2 + o;
  const top = -NECK - o, r = 50 + o, rb = 30 + o;
  ctx.beginPath();
  ctx.moveTo(nl, top);
  ctx.lineTo(nr, top);
  ctx.lineTo(nr, -4);
  ctx.quadraticCurveTo(W + o, -4 - o * 0.3, W + o, r);
  ctx.lineTo(W + o, H + o - rb);
  ctx.quadraticCurveTo(W + o, H + o, W + o - rb, H + o);
  ctx.lineTo(-o + rb, H + o);
  ctx.quadraticCurveTo(-o, H + o, -o, H + o - rb);
  ctx.lineTo(-o, r);
  ctx.quadraticCurveTo(-o, -4 - o * 0.3, nl, -4);
  ctx.closePath();
}

// ---------- layout ----------
// box: the area (in canvas CSS px) the jar should fit inside.
export function layout(cssW, cssH, box = { x: 0, y: 0, w: cssW, h: cssH }) {
  const totalW = W + GLASS * 2;
  const totalH = H + GLASS + NECK + CORK + 8;
  const scale = Math.min(box.w / totalW, box.h / totalH) * 0.95;
  const ox = box.x + (box.w - totalW * scale) / 2 + GLASS * scale;
  const oy = box.y + (box.h - totalH * scale) / 2 + (NECK + CORK + 8) * scale;
  return { scale, ox, oy, cssW, cssH, key: `${cssW}x${cssH}:${scale.toFixed(4)}:${ox.toFixed(1)}:${oy.toFixed(1)}` };
}

export function screenToWorld(view, sx, sy) {
  return { x: (sx - view.ox) / view.scale, y: (sy - view.oy) / view.scale };
}

const toScreen = (view, x, y) => [view.ox + x * view.scale, view.oy + y * view.scale];

// ---------- cached layers ----------
let cache = null;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

function buildCache(view) {
  const dpr = view.dpr;
  const grain = makeGrain();
  cache = {
    key: view.key + ':' + dpr + ':' + SEASON,
    day: null,
    night: null,
    soil: buildSoil(view),
    grain,
    drops: makeCondensation(),
    sprites: buildSprites(view.scale * dpr * 1.6),
    jar: buildJar(view.scale * dpr),
    fore: buildForeground(view),
  };
  cache.day = paintRoom(view, jarScreen(view), dpr, SEASON);
  cache.night = paintNight(cache.day, view, dpr, SEASON);
  cache.props = cache.day.props;
}

function makeGrain() {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  const r = rng(99);
  for (let i = 0; i < 9000; i++) {
    const v = 200 + Math.floor(r() * 50);
    g.fillStyle = `rgba(${v},${v - 8},${v - 20},${0.25 + r() * 0.35})`;
    g.fillRect(r() * 256, r() * 256, 1 + r(), 1 + r());
  }
  // paper fibres
  g.strokeStyle = 'rgba(190,170,140,0.18)';
  g.lineWidth = 0.6;
  for (let i = 0; i < 90; i++) {
    const x = r() * 256, y = r() * 256, a = r() * Math.PI;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * 6 + r() * 4, y + Math.sin(a) * 6, x + Math.cos(a) * 12, y + Math.sin(a) * 12);
    g.stroke();
  }
  return c;
}

function makeCondensation() {
  const r = rng(7);
  const drops = [];
  for (let i = 0; i < 70; i++) {
    const side = r() < 0.5;
    const x = side ? 6 + r() * 60 : W - 6 - r() * 60;
    const y = 40 + Math.pow(r(), 1.4) * (SOIL_Y - 80);
    drops.push({ x, y, r: 0.8 + r() * 2.2, k: r() });
  }
  for (let i = 0; i < 30; i++) drops.push({ x: 60 + r() * (W - 120), y: 20 + r() * 50, r: 0.6 + r() * 1.6, k: r() });
  return drops;
}

function jarScreen(view) {
  const [x0, top] = toScreen(view, -GLASS, -NECK - CORK);
  const [x1, bottom] = toScreen(view, W + GLASS, H + GLASS);
  return { x0, x1, top, bottom, cx: (x0 + x1) / 2, w: x1 - x0, h: bottom - top };
}

function buildSoil(view) {
  const sc = view.scale * view.dpr;
  const hgt = H + GLASS - SOIL_Y;
  const c = makeCanvas(W * sc, hgt * sc);
  const g = c.getContext('2d');
  g.setTransform(sc, 0, 0, sc, 0, -SOIL_Y * sc);
  const r = rng(5);
  const wave = (y0, amp, seed) => {
    const rr = rng(seed);
    const pts = [];
    for (let x = 0; x <= W; x += 30) pts.push([x, y0 + (rr() - 0.5) * amp]);
    return pts;
  };
  const band = (top, bottom, fill) => {
    g.beginPath();
    g.moveTo(0, H + GLASS);
    g.lineTo(0, top[0][1]);
    for (let i = 1; i < top.length; i++) {
      const [x0, y0] = top[i - 1], [x1, y1] = top[i];
      g.quadraticCurveTo(x0 + 15, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    }
    g.lineTo(W, top[top.length - 1][1]);
    g.lineTo(W, H + GLASS);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  // layers top to bottom: soil, charcoal, drainage pebbles
  const sg = g.createLinearGradient(0, SOIL_Y, 0, SOIL_Y + 60);
  sg.addColorStop(0, C.soilTop);
  sg.addColorStop(1, C.soil);
  g.fillStyle = sg;
  g.fillRect(0, SOIL_Y - 1, W, H + GLASS - SOIL_Y + 1);
  band(wave(SOIL_Y + 56, 12, 3), null, C.charcoal);
  band(wave(SOIL_Y + 64, 10, 2), null, '#8d8273');
  for (let i = 0; i < 80; i++) {
    const x = r() * W, y = SOIL_Y + 72 + r() * (H - SOIL_Y - 68);
    const rx = 4 + r() * 6, ry = rx * (0.6 + r() * 0.3);
    g.fillStyle = r() < 0.5 ? C.pebble : C.pebbleDark;
    blob(g, x, y, rx, ry, r() * 3); g.fill();
    inkStroke(g, 0.8, INK_SOFT);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    blob(g, x - rx * 0.35, y - ry * 0.35, rx * 0.3, ry * 0.2, -0.4); g.fill();
  }
  // crumbs
  for (let i = 0; i < 260; i++) {
    const x = r() * W, y = SOIL_Y + 3 + r() * 46;
    g.fillStyle = r() < 0.5 ? C.crumb : C.soilDark;
    blob(g, x, y, 0.8 + r() * 1.4, 0.6 + r()); g.fill();
  }
  // a sleeping earthworm, a seed and a buried stone
  g.strokeStyle = '#e7a59a';
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(W * 0.68, SOIL_Y + 36);
  g.bezierCurveTo(W * 0.72, SOIL_Y + 28, W * 0.78, SOIL_Y + 44, W * 0.81, SOIL_Y + 34);
  g.stroke();
  g.strokeStyle = INK; g.lineWidth = 0.7;
  g.beginPath(); g.arc(W * 0.812, SOIL_Y + 33.2, 0.9, 0.2, Math.PI - 0.2); g.stroke();
  g.fillStyle = '#b07a46';
  blob(g, W * 0.22, SOIL_Y + 40, 4, 3, 0.4); g.fill(); inkStroke(g, 0.8);
  g.fillStyle = '#7d5a35';
  g.beginPath(); g.ellipse(W * 0.22 - 1, SOIL_Y + 37.5, 3.5, 1.6, 0.4, Math.PI, 0); g.fill();
  // ink edge along the soil surface
  g.beginPath();
  g.moveTo(0, SOIL_Y);
  g.lineTo(W, SOIL_Y);
  inkStroke(g, 1, 'rgba(58,42,34,0.55)');
  return c;
}

// ---------- particles (visual only) ----------
const fx = [];
export function spawnFx(e) {
  if (fx.length > 320) return;
  const R = Math.random;
  switch (e.t) {
    case 'water':
      for (let i = 0; i < 16; i++) fx.push({ k: 'drop', x: e.x + (R() - 0.5) * 34, y: -10 - R() * 40, vy: 140 + R() * 80, life: 3 });
      break;
    case 'drip':
      fx.push({ k: 'glassdrip', x: R() < 0.5 ? 4 + R() * 6 : W - 4 - R() * 6, y: 40 + R() * 150, vy: 10 + R() * 14, life: 10 });
      break;
    case 'place': case 'mushroom':
      for (let i = 0; i < 8; i++) {
        const a = R() * Math.PI * 2;
        fx.push({ k: 'twinkle', x: e.x, y: (e.y ?? SOIL_Y) - 6, vx: Math.cos(a) * 26, vy: Math.sin(a) * 26 - 12, life: 0.9, c: '#fff3c4' });
      }
      break;
    case 'bloom':
      for (let i = 0; i < 10; i++) {
        const a = R() * Math.PI * 2;
        fx.push({ k: 'petal', x: e.x, y: SOIL_Y - 120, vx: Math.cos(a) * 18, vy: Math.sin(a) * 10 - 6, rot: R() * 6, life: 2.2, c: C.bells[i % 5] });
      }
      break;
    case 'born':
      fx.push({ k: 'heart', x: e.x, y: e.y - 10, vy: -14, life: 1.4 });
      break;
    case 'pollinate':
      for (let i = 0; i < 8; i++) fx.push({ k: 'twinkle', x: e.x, y: e.y, vx: (R() - 0.5) * 30, vy: -R() * 26, life: 1.3, c: '#ffe58a' });
      break;
    case 'eat':
      for (let i = 0; i < 4; i++) fx.push({ k: 'puff', x: e.x + (R() - 0.5) * 6, y: e.y + (R() - 0.5) * 6, r: 1.5, life: 0.5 });
      break;
  }
}

function stepFx(dt) {
  for (const p of fx) {
    p.life -= dt;
    if (p.k === 'drop') {
      p.y += p.vy * dt;
      if (p.y > SOIL_Y - 2) { p.life = 0; fx.push({ k: 'splash', x: p.x, y: SOIL_Y - 1, r: 1, life: 0.35 }); }
    } else if (p.k === 'glassdrip') { p.y += p.vy * dt; if (p.y > SOIL_Y - 4) p.life = 0; }
    else if (p.k === 'twinkle') { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy += 14 * dt; }
    else if (p.k === 'petal') { p.x += p.vx * dt + Math.sin(p.life * 4) * 0.4; p.y += p.vy * dt; p.vy += 12 * dt; p.rot += dt * 3; }
    else if (p.k === 'heart') { p.y += p.vy * dt; }
    else if (p.k === 'puff' || p.k === 'splash') p.r += 18 * dt;
  }
  for (let i = fx.length - 1; i >= 0; i--) if (fx[i].life <= 0) fx.splice(i, 1);
}

function drawFx(ctx, p) {
  const a = clamp(p.life * 2, 0, 1);
  if (p.k === 'drop') {
    ctx.fillStyle = '#9fd0ea';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 4);
    ctx.quadraticCurveTo(p.x + 2.4, p.y + 0.5, p.x, p.y + 2.2);
    ctx.quadraticCurveTo(p.x - 2.4, p.y + 0.5, p.x, p.y - 4);
    ctx.fill();
    inkStroke(ctx, 0.6, 'rgba(58,90,110,0.6)');
  } else if (p.k === 'splash') {
    ctx.strokeStyle = `rgba(159,208,234,${p.life * 2.5})`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r * 1.6, p.r * 0.5, 0, Math.PI, 0); ctx.stroke();
  } else if (p.k === 'glassdrip') {
    ctx.fillStyle = 'rgba(235,248,255,0.7)';
    blob(ctx, p.x, p.y, 1.6, 2); ctx.fill();
    ctx.fillStyle = 'rgba(235,248,255,0.25)';
    ctx.fillRect(p.x - 0.6, p.y - 14, 1.2, 14);
  } else if (p.k === 'twinkle') {
    ctx.globalAlpha = a;
    star(ctx, p.x, p.y, 2.4, p.c);
    ctx.globalAlpha = 1;
  } else if (p.k === 'petal') {
    ctx.globalAlpha = a;
    ctx.fillStyle = p.c;
    leafPath(ctx, p.x, p.y, 4, 1.6, p.rot); ctx.fill();
    ctx.globalAlpha = 1;
  } else if (p.k === 'heart') {
    ctx.globalAlpha = a;
    heart(ctx, p.x, p.y, 3.2);
    ctx.globalAlpha = 1;
  } else if (p.k === 'puff') {
    ctx.strokeStyle = `rgba(255,250,235,${p.life * 1.6})`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke();
  }
}

function star(ctx, x, y, r, col) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

function heart(ctx, x, y, s) {
  ctx.fillStyle = '#f08a9a';
  ctx.beginPath();
  ctx.moveTo(x, y + s);
  ctx.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.8, y - s * 1.5, x, y - s * 0.5);
  ctx.bezierCurveTo(x + s * 0.8, y - s * 1.5, x + s * 1.6, y - s * 0.2, x, y + s);
  ctx.fill();
  inkStroke(ctx, 0.6);
}

// ---------- plants ----------
function drawRoots(ctx, p) {
  const n = 2 + (p.id % 2);
  const len = 6 + p.size * 22;
  ctx.strokeStyle = 'rgba(236,220,190,0.5)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < n; i++) {
    const h = hash(p.id * 7 + i);
    ctx.beginPath();
    ctx.moveTo(p.x, SOIL_Y + 1);
    ctx.quadraticCurveTo(p.x + (h - 0.5) * 14, SOIL_Y + len * 0.5, p.x + (h - 0.5) * 22, SOIL_Y + len * (0.7 + h * 0.3));
    ctx.stroke();
  }
}

function drawMoss(ctx, p, t) {
  const h = plantHeight(p);
  const base = SOIL_Y;
  const v = hash(p.id);
  const wilt = 1 - p.hp;
  const dry = wilt > 0.35;
  // fern fronds rising out of the cushion
  const fronds = v < 0.45 ? 0 : 1 + Math.floor(p.size * 1.2);
  for (let i = 0; i < fronds; i++) {
    const side = (i % 2 ? 1 : -1) * (0.5 + hash(p.id + i) * 0.6);
    const len = h * (0.45 + hash(p.id * 3 + i) * 0.25);
    const sway = Math.sin(t * 1.1 + p.x * 0.07 + i) * 0.05;
    const ang = side * (0.35 + wilt * 0.6) + sway;
    const set = dry ? SP.frondsDry : SP.fronds;
    drawSprite(ctx, set[(p.id + i) % set.length], p.x + side * 1.5, base - 1, ang, (len / 60) * (side < 0 ? -1 : 1), len / 60);
  }
  // cushion
  const set = dry ? SP.mossDry : SP.moss;
  const sc = 0.8 + p.size * 0.75 + v * 0.2;
  drawSprite(ctx, set[p.id % set.length], p.x, base + 0.5, 0, sc * (v < 0.5 ? -1 : 1), sc);
  // tiny moss sporophytes
  if (p.size > 0.6 && v > 0.4) {
    for (let i = 0; i < 2; i++) {
      const sx = p.x + (i ? 3 : -4);
      ctx.beginPath(); ctx.moveTo(sx, base - 5); ctx.quadraticCurveTo(sx + (i ? 1.5 : -1.5), base - 10, sx + (i ? 1 : -1), base - 13);
      inkStroke(ctx, 0.5, '#9a6a40');
      ctx.fillStyle = '#c98a4b'; blob(ctx, sx + (i ? 1 : -1), base - 13.5, 0.9, 1.5, i ? 0.3 : -0.3); ctx.fill();
    }
  }
}

function drawGlowbell(ctx, p, t, night) {
  const h = plantHeight(p);
  const base = SOIL_Y;
  const v = hash(p.id);
  const side = v < 0.5 ? -1 : 1;
  const wilt = 1 - p.hp;
  const sway = Math.sin(t * 0.9 + p.x * 0.05) * 3;
  const tipX = p.x + side * (6 + h * 0.12) + sway + wilt * side * 10;
  const tipY = base - h + wilt * 18;
  const col = C.bells[p.hue % C.bells.length];
  // tapered stem
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14;
    const a = [p.x, base], b = [p.x - side * 4, base - h * 0.45], c = [tipX - side * 6, tipY - 10], d = [tipX, tipY];
    const k = 1 - u;
    pts.push([
      k * k * k * a[0] + 3 * k * k * u * b[0] + 3 * k * u * u * c[0] + u * u * u * d[0],
      k * k * k * a[1] + 3 * k * k * u * b[1] + 3 * k * u * u * c[1] + u * u * u * d[1],
    ]);
  }
  taperStem(ctx, pts, 2.6, 0.9, wilt > 0.3 ? '#8f9a58' : C.stem, p.id);
  // painted leaves
  const lsz = 10 + p.size * 10;
  const leaf = SP.leaves[p.id % SP.leaves.length];
  for (const [k, ang, flip] of [[0.18, -0.5, 1], [0.3, Math.PI + 0.5, -1]]) {
    const ly = base - h * k;
    const lx = p.x - side * 2 * k;
    drawSprite(ctx, leaf, lx, ly, ang + (k > 0.2 ? wilt : -wilt) * 0.6, lsz / 20, (lsz / 20) * flip);
  }
  // hanging bell (or bud)
  const swing = Math.sin(t * 1.6 + v * 6) * 0.12;
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(side * 0.35 + swing);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(side * 3, 2, side * 2, 5); inkStroke(ctx, 1.1, C.stem);
  ctx.translate(side * 2, 5);
  if (p.bloom) {
    const sc = 1.25 + p.size * 0.35;
    drawSprite(ctx, p.v === 'moon' ? SP.variants.moon : SP.bells[p.hue % SP.bells.length], 0, 0, 0, sc, sc);
  } else {
    const sc = 0.9 + p.size * 0.6;
    drawSprite(ctx, SP.bud, 0, 0, 0, sc, sc);
  }
  ctx.restore();
  return { x: tipX, y: tipY + 10, col: p.v === 'moon' ? '#dfe7fb' : col };
}

function taperStem(ctx, pts, w0, w1, color, seed) {
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const n = Math.hypot(nx, ny) || 1;
    nx /= n; ny /= n;
    const w = mix(w0, w1, i / (pts.length - 1)) / 2;
    L.push([pts[i][0] + nx * w, pts[i][1] + ny * w]);
    R.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (const q of L) ctx.lineTo(q[0], q[1]);
  for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = 'rgba(40,60,30,0.25)';
  ctx.beginPath();
  ctx.moveTo(R[0][0], R[0][1]);
  for (let i = 0; i < R.length; i++) ctx.lineTo(mix(R[i][0], pts[i][0], 0.4), mix(R[i][1], pts[i][1], 0.4));
  for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.fill();
  inkLine(ctx, R, { closed: false, width: 0.9, seed, lose: 0.3, alpha: 0.8 });
  inkLine(ctx, L, { closed: false, width: 0.6, seed: seed + 1, lose: 0.5, alpha: 0.5 });
}

function drawMushroom(ctx, p, night) {
  const h = plantHeight(p);
  const base = SOIL_Y;
  const r = 4 + p.size * 7;
  const lean = (hash(p.id) - 0.5) * 0.3;
  drawSprite(ctx, SP.stem, p.x, base, lean, 1, h / 16);
  const cx = p.x + Math.sin(lean) * h, cy = base - Math.cos(lean) * h;
  drawSprite(ctx, SP.cap, cx, cy + 1, lean * 0.6, r / 11, r / 11);
  return { x: cx, y: cy - r * 0.3, r };
}

// ---------- critters ----------
function eye(ctx, x, y, r, t, id) {
  const blink = ((t * 0.7 + hash(id) * 10) % 4) < 0.12;
  if (blink) {
    ctx.beginPath(); ctx.moveTo(x - r, y); ctx.quadraticCurveTo(x, y + r * 0.6, x + r, y); inkStroke(ctx, 0.7);
    return;
  }
  ctx.fillStyle = '#fffaf0';
  blob(ctx, x, y, r, r); ctx.fill();
  inkStroke(ctx, 0.5);
  ctx.fillStyle = INK;
  blob(ctx, x + r * 0.25, y + r * 0.1, r * 0.55, r * 0.6); ctx.fill();
  ctx.fillStyle = '#fff';
  blob(ctx, x + r * 0.05, y - r * 0.2, r * 0.2, r * 0.2); ctx.fill();
}

function drawNibbler(ctx, b, t, night) {
  const asleep = night && !b.eat;
  const moving = !b.eat && !asleep;
  const bob = moving ? Math.abs(Math.sin(t * 11 + b.id)) * 1.2 : 0;
  const chew = b.eat ? Math.sin(t * 16 + b.id) * 0.06 : 0;
  ctx.save();
  ctx.translate(0, -bob);
  ctx.scale(1 + chew, 1 - chew);
  // legs
  ctx.strokeStyle = INK; ctx.lineWidth = 0.8;
  for (let i = 0; i < 3; i++) {
    const lx = -3 + i * 3, sw = moving ? Math.sin(t * 14 + i * 2 + b.id) * 1.2 : 0;
    ctx.beginPath(); ctx.moveTo(lx, -2); ctx.lineTo(lx + sw, bob + 0.3); ctx.stroke();
  }
  // body (watercolour sprite)
  drawSprite(ctx, b.v === 'blossom' ? SP.variants.blossom : SP.nibbler, 0, 0);
  // face
  if (asleep) {
    ctx.beginPath(); ctx.moveTo(2, -6.4); ctx.quadraticCurveTo(3.4, -5.4, 4.8, -6.4); inkStroke(ctx, 0.7);
  } else eye(ctx, 3.4, -6.4, 1.7, t, b.id);
  ctx.fillStyle = C.cheek;
  blob(ctx, 4.8, -3.6, 1.2, 0.8); ctx.fill();
  // antennae
  ctx.beginPath(); ctx.moveTo(3, -9.5); ctx.quadraticCurveTo(4, -13, 6.5, -12.5); inkStroke(ctx, 0.7);
  ctx.fillStyle = INK; blob(ctx, 6.5, -12.5, 0.8, 0.8); ctx.fill();
  ctx.restore();
  if (asleep) sleepZ(ctx, 6, -12, t, b.id);
}

function drawBeetle(ctx, b, t) {
  const flying = b.y < SOIL_Y - 10;
  const bob = flying ? Math.sin(t * 6 + b.id) * 1.2 : 0;
  ctx.save();
  ctx.translate(0, bob);
  if (!flying) {
    for (let i = 0; i < 3; i++) {
      const sw = Math.sin(t * 14 + i * 2 + b.id);
      ctx.beginPath(); ctx.moveTo(-3 + i * 3, -3); ctx.quadraticCurveTo(-3.5 + i * 3, -1, -3.5 + i * 3 + sw, 0.3);
      inkStroke(ctx, 0.75);
    }
  } else {
    const flap = Math.sin(t * 40 + b.id) * 0.5;
    for (const [x, y, a] of [[-3, -12, -0.5 + flap], [1, -13, -0.9 - flap]]) {
      ctx.fillStyle = 'rgba(236,244,255,0.5)';
      blob(ctx, x, y, 6.2, 2.3, a); ctx.fill();
      inkStroke(ctx, 0.4, 'rgba(58,42,34,0.4)');
      ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * 5, y - Math.sin(a) * 5); ctx.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5);
      inkStroke(ctx, 0.3, 'rgba(58,42,34,0.3)');
    }
  }
  drawSprite(ctx, b.v === 'twospot' ? SP.variants.twospot : SP.beetle, 0, 0, flying ? -0.18 : 0);
  eye(ctx, 6.3, -5.8, 1.15, t, b.id);
  ctx.restore();
}

function drawSnail(ctx, b, t, night) {
  const asleep = night && !b.eat;
  const stretch = b.eat || asleep ? 0 : Math.sin(t * 2.5 + b.id) * 0.8;
  if (!asleep) {
    drawSprite(ctx, SP.snailBody, stretch * 0.5, 0, 0, 1 + stretch * 0.04, 1);
    for (const [dx, len] of [[0, 6], [1.8, 5]]) {
      const sx = 11 + stretch + dx, sy = -8.5;
      const wob = Math.sin(t * 2 + b.id + dx) * 0.6;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + 0.2, sy - len * 0.6, sx + 0.8 + wob, sy - len);
      inkStroke(ctx, 0.85, '#5a4030');
      ctx.fillStyle = INK; blob(ctx, sx + 0.8 + wob, sy - len, 1.1, 1.1); ctx.fill();
      ctx.fillStyle = '#fff'; blob(ctx, sx + 0.5 + wob, sy - len - 0.4, 0.35, 0.35); ctx.fill();
    }
    ctx.fillStyle = C.cheek; blob(ctx, 11 + stretch, -5, 1.1, 0.7); ctx.fill();
    ctx.beginPath(); ctx.arc(12 + stretch, -4.8, 0.9, 0.2, Math.PI - 0.4); inkStroke(ctx, 0.5);
  } else {
    // tucked into its shell for the night
    drawSprite(ctx, SP.snailBody, -4, 0, 0, 0.55, 0.8);
  }
  drawSprite(ctx, b.v === 'golden' ? SP.variants.golden : SP.shell, 0, 0);
  if (b.v === 'golden') { ctx.fillStyle = 'rgba(255,250,220,0.9)'; star4(ctx, -4, -14, 1.6); }
  if (asleep) sleepZ(ctx, 3, -18, t, b.id);
}

function star4(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

function sleepZ(ctx, x, y, t, id) {
  const ph = (t * 0.5 + hash(id)) % 1;
  ctx.save();
  ctx.scale(1, 1);
  ctx.globalAlpha = Math.min(1, Math.sin(ph * Math.PI) * 1.4);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(58,42,34,0.85)';
  ctx.lineWidth = 1.4;
  ctx.fillStyle = '#fff6dc';
  for (const [dx, dy, sz] of [[0, 0, 9], [6, -7, 7], [10, -13, 5]]) {
    ctx.font = `italic 700 ${sz}px Georgia, serif`;
    ctx.strokeText('z', x + dx + ph * 3, y + dy - ph * 7);
    ctx.fillText('z', x + dx + ph * 3, y + dy - ph * 7);
  }
  ctx.restore();
}

function drawFirefly(ctx, b, t, night) {
  const flap = Math.sin(t * 34 + b.id) * 0.6;
  for (const [x, y, rx, ry, a] of [[-0.5, -3.6, 3.6, 1.5, -0.4 + flap], [1, -3.8, 3.2, 1.3, -0.9 - flap]]) {
    ctx.fillStyle = 'rgba(245,250,255,0.55)';
    blob(ctx, x, y, rx, ry, a); ctx.fill(); inkStroke(ctx, 0.35, 'rgba(58,42,34,0.4)');
  }
  drawSprite(ctx, b.v === 'frost' ? SP.variants.frost : SP.firefly, 0, 0);
  if (night) {
    const pulse = 0.6 + 0.4 * Math.sin(t * 3 + b.id * 1.3);
    ctx.fillStyle = b.v === 'frost' ? `rgba(200,236,255,${0.55 + pulse * 0.45})` : `rgba(255,243,166,${0.55 + pulse * 0.45})`;
    blob(ctx, -3.6, 0.6, 2.3, 1.8); ctx.fill();
  }
  eye(ctx, 4.8, -1, 0.75, t, b.id);
}

function drawCritter(ctx, b, t, night) {
  ctx.save();
  ctx.translate(b.x, b.y + (b.k === 'nibbler' || b.k === 'snail' ? 2 : 0));
  const sc = { nibbler: 1.45, hunter: 1.35, snail: 1.3, firefly: 1.4 }[b.k];
  ctx.scale(b.dir < 0 ? -sc : sc, sc);
  if (b.k === 'nibbler') drawNibbler(ctx, b, t, night);
  else if (b.k === 'hunter') drawBeetle(ctx, b, t);
  else if (b.k === 'snail') drawSnail(ctx, b, t, night);
  else drawFirefly(ctx, b, t, night);
  ctx.restore();
}

function glow(ctx, x, y, r, rgb, a) {
  if (a <= 0.01) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.4, `rgba(${rgb},${a * 0.35})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// ---------- litter ----------
function drawLitter(ctx, s) {
  for (let i = 0; i < NCOL; i++) {
    const d = s.cols[i].d;
    if (d < 0.03) continue;
    const n = Math.min(7, Math.ceil(d * 5));
    for (let j = 0; j < n; j++) {
      const h = hash(i * 31 + j);
      const x = i * COLW + h * COLW;
      ctx.fillStyle = C.litter[(i + j) % 4];
      leafPath(ctx, x - 3, SOIL_Y - 0.5 - j * 0.7, 6, 2, -0.2 + h * 0.4 + (j % 2 ? Math.PI : 0) * 0.08);
      ctx.fill();
      inkStroke(ctx, 0.5, 'rgba(58,42,34,0.5)');
    }
  }
}

// ---------- glass ----------
function drawGlassFront(ctx, s, night, t) {
  const J = cache.jar;
  ctx.drawImage(J.c, -J.ax, -J.ay, J.w, J.h);
  // condensation beads (more when humid, mostly at night)
  const a = clamp(s.humidity * 0.06, 0, 0.85) * (0.35 + 0.65 * night);
  if (a > 0.03) {
    for (const d of cache.drops) {
      if (d.k > a + 0.15) continue;
      ctx.fillStyle = `rgba(236,248,252,${0.45 * a + 0.1})`;
      blob(ctx, d.x, d.y, d.r, d.r * 1.1); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.7 * a})`;
      blob(ctx, d.x - d.r * 0.3, d.y - d.r * 0.4, d.r * 0.3, d.r * 0.3); ctx.fill();
    }
  }
  // tag number (the tag itself is painted into the jar layer)
  ctx.save();
  ctx.translate(TAG.x, TAG.y);
  ctx.rotate(TAG.rot);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = 'italic 7.5px Georgia, "Palatino Linotype", serif';
  ctx.fillText('No.', 0, 15.5);
  ctx.font = 'italic 9px Georgia, "Palatino Linotype", serif';
  ctx.fillText(String(Math.min(99, Math.floor(s.time / DAY_LEN) + 1)), 0, 25);
  ctx.restore();
}

// ---------- watercolour sprites ----------
let SP = null;          // sprites in use for the current draw (scene or icons)
let iconSprites = null;

function bellOutline() {
  const seg = (a, c, b, n) => sampleQuad(a, c, b, n);
  return [
    ...seg([-3, 0], [-5, 6], [-8, 12], 6),
    ...seg([-8, 12], [-6.5, 14.5], [-4.5, 12.5], 3).slice(1),
    ...seg([-4.5, 12.5], [-2.3, 15], [0, 12.8], 3).slice(1),
    ...seg([0, 12.8], [2.3, 15], [4.5, 12.5], 3).slice(1),
    ...seg([4.5, 12.5], [6.5, 14.5], [8, 12], 3).slice(1),
    ...seg([8, 12], [5, 6], [3, 0], 6).slice(1),
    ...seg([3, 0], [0, -1.5], [-3, 0], 3).slice(1, -1),
  ];
}

function buildSprites(density) {
  const bells = C.bells.map((col, i) => makeSprite(22, 22, 11, 3, density, (g) => {
    const o = bellOutline();
    wash(g, o, col, { seed: 10 + i, alpha: 0.4, layers: 6, jitter: 0.9, granulate: 0.6, lift: [-3.2, 5, 1.5, 3.4], shadow: [4.5, 8, 3, 6] });
    wash(g, ellipsePoly(0, 12.9, 5.6, 1.5, 14), shade(col, -0.4), { seed: 20 + i, alpha: 0.28, layers: 3, jitter: 0.6, granulate: 0.2 });
    dryBrush(g, sampleQuad([-1.4, 1.5], [-3, 7], [-4.4, 12], 10), shade(col, -0.5), { seed: i, hairs: 2, spread: 0.6, alpha: 0.45, width: 0.35, gaps: 0.2 });
    dryBrush(g, sampleQuad([1.4, 1.5], [3, 7], [4.4, 12], 10), shade(col, -0.5), { seed: i + 3, hairs: 2, spread: 0.6, alpha: 0.45, width: 0.35, gaps: 0.2 });
    inkLine(g, o, { seed: 30 + i, width: 0.95, lose: 0.22 });
    wash(g, ellipsePoly(0, 14.7, 1.4, 1.3, 10), '#f2c94c', { seed: 40 + i, alpha: 0.5, layers: 3, jitter: 0.3, granulate: 0 });
  }));
  const bud = makeSprite(12, 14, 6, 2, density, (g) => {
    const o = [...sampleQuad([0, 0], [-4.5, 5], [0, 10], 8), ...sampleQuad([0, 10], [4.5, 5], [0, 0], 8).slice(1, -1)];
    wash(g, o, '#a9cf7f', { seed: 51, alpha: 0.32, jitter: 0.6, lift: [-1.3, 3.5, 0.8, 2], shadow: [1.8, 6, 1.6, 3] });
    inkLine(g, o, { seed: 52, width: 0.85, lose: 0.25 });
  });
  const leaves = [0, 1, 2].map((i) => makeSprite(24, 16, 1, 8, density, (g) => {
    const o = leafPoly(20, 5.6, 10);
    const col = ['#5f944a', '#558a44', '#6c9f52'][i];
    wash(g, o, col, { seed: 60 + i, alpha: 0.46, layers: 6, jitter: 1, granulate: 0.5, shadow: [11, 3, 9, 2.6], lift: [8, -2, 4, 1] });
    dryBrush(g, sampleQuad([1, 0], [10, -0.8], [19, 0], 14), shade(col, -0.5), { seed: 70 + i, hairs: 2, spread: 0.4, alpha: 0.5, width: 0.4, gaps: 0.1 });
    for (let k = 0; k < 3; k++) {
      const x = 5 + k * 4.5;
      dryBrush(g, sampleQuad([x, -0.3], [x + 1.5, -1.5], [x + 3, -2.8], 4), shade(col, -0.4), { seed: 80 + k, hairs: 1, alpha: 0.35, width: 0.3, gaps: 0 });
    }
    inkLine(g, o, { seed: 90 + i, width: 0.85, lose: 0.28 });
  }));
  const mkNibbler = (col, lineCol) => makeSprite(18, 16, 9, 13, density, (g) => {
    const o = ellipsePoly(0, -5, 6.6, 5, 30);
    wash(g, o, col, { seed: 101, alpha: 0.3, layers: 6, jitter: 0.9, granulate: 0.7, lift: [-2.4, -7.6, 2.4, 1.3], shadow: [0.5, -1.6, 5.6, 2.2] });
    for (const x of [-3, -0.4]) {
      const arc = [];
      for (let a = -0.9; a <= 0.9; a += 0.15) arc.push([x + Math.cos(a) * 4.2, -5 + Math.sin(a) * 4.2]);
      dryBrush(g, arc, lineCol, { seed: 110 + x, hairs: 2, spread: 0.4, alpha: 0.4, width: 0.35, gaps: 0.15 });
    }
    inkLine(g, o, { seed: 120, width: 1.05, lose: 0.18 });
  });
  const nibbler = mkNibbler('#a3cf74', '#4f7a3a');
  // moss cushions: granular greens, lifted highlights where the window light hits
  const cushion = (seed, dry) => makeSprite(26, 14, 13, 12, density, (g) => {
    const pts = [[-11, 0]];
    const rr = prng(seed);
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, x = -11 + u * 22;
      pts.push([x, -Math.sin(u * Math.PI) * (6 + rr() * 2.5) - (i % 2) * 1.4]);
    }
    pts.push([11, 0]);
    const cols = dry ? ['#a39a5a', '#8c8248'] : ['#6f9a4e', '#5b8a44'];
    wash(g, pts, cols[0], { seed, alpha: 0.42, layers: 6, jitter: 1.4, granulate: 1.6, shadow: [4, -1.5, 7, 3], lift: [-4, -5.5, 3.5, 1.6] });
    wash(g, ellipsePoly(1, -1.5, 9, 2.2, 16), cols[1], { seed: seed + 1, alpha: 0.3, layers: 3, jitter: 0.8, granulate: 0.6 });
    for (let i = 0; i < 14; i++) {
      g.fillStyle = rgba(dry ? '#d8cf94' : '#c9df98', 0.6 + rr() * 0.3);
      blob(g, -8 + rr() * 16, -1 - rr() * 6, 0.6 + rr() * 0.5, 0.5, 0); g.fill();
    }
    inkLine(g, pts, { seed: seed + 2, width: 0.95, lose: 0.3, color: '#2f4226' });
  });
  const moss = [201, 202, 203].map((sd) => cushion(sd, false));
  const mossDry = [204, 205].map((sd) => cushion(sd, true));
  // fern fronds: 60 units tall, pointing up from the anchor
  const frond = (seed, dry) => makeSprite(30, 64, 15, 62, density, (g) => {
    const rr = prng(seed);
    const rach = sampleQuad([0, 0], [2, -34], [7, -58], 24);
    const col = dry ? '#a59a5a' : ['#79a65e', '#6a9a54', '#86b06a'][seed % 3];
    for (let k = 2; k < rach.length - 1; k++) {
      const [x, y] = rach[k];
      const [nx, ny] = rach[k + 1];
      const a = Math.atan2(ny - y, nx - x);
      const u = k / rach.length;
      const len = (1 - u * 0.8) * (8 + rr() * 1.5);
      for (const sgn of [-1, 1]) {
        const lp = leafPoly(len, len * 0.3, 6).map(([px, py]) => {
          const aa = a + sgn * (1.25 - u * 0.4);
          return [x + px * Math.cos(aa) - py * Math.sin(aa), y + px * Math.sin(aa) + py * Math.cos(aa)];
        });
        wash(g, lp, sgn < 0 ? col : shade(col, -0.12), { seed: seed + k * 2 + (sgn > 0 ? 1 : 0), alpha: 0.42, layers: 3, jitter: 0.4, granulate: 0.2 });
      }
    }
    dryBrush(g, rach, dry ? '#7a6a3a' : '#3f6a36', { seed: seed + 99, hairs: 2, spread: 0.5, alpha: 0.85, width: 0.55, gaps: 0.02 });
    inkLine(g, rach.filter((_, i) => i % 2 === 0), { seed: seed + 98, width: 0.5, lose: 0.4, closed: false, color: '#2f4226', alpha: 0.6 });
  });
  const fronds = [301, 302, 303].map((sd) => frond(sd, false));
  const frondsDry = [304, 305].map((sd) => frond(sd, true));
  // mushroom: stem 16 tall (anchor at the base), cap 22 wide (anchor under the cap)
  const stem = makeSprite(8, 18, 4, 17, density, (g) => {
    const pts = [[-2, 0], ...sampleQuad([-2.4, 0], [-2.6, -8], [-1.7, -16], 6), ...sampleQuad([1.7, -16], [2.6, -8], [2.4, 0], 6)];
    wash(g, pts, '#efe2c6', { seed: 401, alpha: 0.55, layers: 4, jitter: 0.4, granulate: 0.3, shadow: [1.4, -8, 1, 8] });
    inkLine(g, pts, { seed: 402, width: 0.8, lose: 0.3 });
  });
  const cap = makeSprite(26, 14, 13, 12, density, (g) => {
    const pts = [...sampleQuad([-11, 0], [-11, -11], [0, -11], 10), ...sampleQuad([0, -11], [11, -11], [11, 0], 10).slice(1), ...sampleQuad([11, 0], [0, 2.6], [-11, 0], 8).slice(1, -1)];
    wash(g, pts, '#cf5f44', { seed: 403, alpha: 0.45, layers: 6, jitter: 0.7, granulate: 0.9, shadow: [5, -2.5, 6, 3], lift: [-4.5, -7.5, 3.5, 1.6] });
    wash(g, ellipsePoly(0, 0.4, 9.5, 1.3, 16), '#e9d6b4', { seed: 404, alpha: 0.6, layers: 2, jitter: 0.3, granulate: 0 });
    const rr = prng(405);
    for (const [dx, dy, s2] of [[-5, -5.5, 1.9], [1.5, -7.5, 1.4], [5.5, -3.5, 1.3], [-1.5, -3, 1.1], [7, -6.8, 0.9]]) {
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = 'rgba(0,0,0,0.75)';
      polyPath(g, wobble(ellipsePoly(dx, dy, s2, s2 * 0.8, 10), 0.4, rr)); g.fill();
      g.globalCompositeOperation = 'source-over';
      wash(g, ellipsePoly(dx, dy, s2, s2 * 0.8, 10), '#fbf1dc', { seed: 406 + dx, alpha: 0.6, layers: 2, jitter: 0.2, granulate: 0 });
    }
    inkLine(g, pts, { seed: 407, width: 1, lose: 0.22 });
  });
  // beetle: shell + head; eyes and legs are drawn live
  const mkBeetle = (shellCol, spots) => makeSprite(22, 16, 9, 14, density, (g) => {
    const head = ellipsePoly(5.2, -5, 3.4, 3, 16);
    wash(g, head, '#2f2622', { seed: 501, alpha: 0.7, layers: 4, jitter: 0.3, granulate: 0.2, lift: [4.5, -6.6, 1, 0.5] });
    const shell = ellipsePoly(0, -6, 6.6, 5.8, 30);
    wash(g, shell, shellCol, { seed: 502, alpha: 0.42, layers: 6, jitter: 0.7, granulate: 0.8, shadow: [2, -2.5, 5, 2.8], lift: [-2.6, -9.6, 2.3, 1.1] });
    for (const [x, y, rr2] of spots) {
      wash(g, ellipsePoly(x, y, rr2, rr2, 10), '#2f2622', { seed: 510 + x * 3, alpha: 0.6, layers: 3, jitter: 0.25, granulate: 0 });
    }
    dryBrush(g, [[-6.4, -6], [6.4, -6]], '#2f2622', { seed: 520, hairs: 1, alpha: 0.6, width: 0.5, gaps: 0.1 });
    inkLine(g, shell, { seed: 521, width: 1.05, lose: 0.2 });
    inkLine(g, head, { seed: 522, width: 0.7, lose: 0.3 });
  });
  const beetle = mkBeetle('#d4462f', [[-3, -8.5, 1.3], [1.5, -9, 1.1], [-2, -3.6, 1.1], [2.6, -3.4, 1.2], [-4.8, -5.8, 0.8]]);
  // snail
  const snailBody = makeSprite(26, 12, 11, 11, density, (g) => {
    const pts = [[-9, 0], ...sampleQuad([-10, -3], [-7, -3.6], [-4, -3.5], 4), [6, -3.5], ...sampleQuad([6, -3.5], [10, -4], [10.5, -9], 5), ...sampleQuad([10.5, -9], [13, -9], [12.5, -3], 5), ...sampleQuad([12.5, -3], [12, 0], [8, 0], 4)];
    wash(g, pts, '#e8d2ab', { seed: 601, alpha: 0.5, layers: 5, jitter: 0.5, granulate: 0.6, shadow: [2, -0.8, 8, 1.2], lift: [10.5, -7, 1, 1] });
    inkLine(g, pts, { seed: 602, width: 0.95, lose: 0.25 });
  });
  const mkShell = (col, band) => makeSprite(20, 20, 11, 18, density, (g) => {
    const sx = -1.5, sy = -9.5, r0 = 7.4;
    const pts = ellipsePoly(sx, sy, r0, r0 * 0.95, 30);
    wash(g, pts, col, { seed: 603, alpha: 0.45, layers: 6, jitter: 0.6, granulate: 1, shadow: [sx + 2.5, sy + 3, 4.5, 3], lift: [sx - 3, sy - 4, 1.8, 1] });
    const spiral = [];
    for (let a = 0; a < Math.PI * 4.2; a += 0.15) {
      const rr2 = r0 * (1 - a / (Math.PI * 4.6));
      spiral.push([sx + Math.cos(a + 1.2) * rr2 * 0.92, sy + Math.sin(a + 1.2) * rr2 * 0.88]);
    }
    dryBrush(g, spiral, band, { seed: 604, hairs: 2, spread: 1.4, alpha: 0.7, width: 0.8, gaps: 0.02 });
    inkLine(g, spiral, { seed: 605, width: 0.75, lose: 0.25, closed: false, color: '#5a3420' });
    inkLine(g, pts, { seed: 606, width: 1, lose: 0.2 });
  });
  const shell = mkShell('#c98a52', '#e7b682');
  // firefly body (wings and the glowing lantern are drawn live)
  const mkFirefly = (lanternCol) => makeSprite(14, 8, 7, 4, density, (g) => {
    const body = ellipsePoly(0.5, 0, 3.4, 2.2, 16);
    wash(g, body, '#6b5440', { seed: 701, alpha: 0.6, layers: 4, jitter: 0.3, granulate: 0.4, lift: [-0.5, -1.2, 1.2, 0.5] });
    const lantern = ellipsePoly(-3.6, 0.6, 2.6, 2.1, 14);
    wash(g, lantern, lanternCol, { seed: 702, alpha: 0.65, layers: 4, jitter: 0.3, granulate: 0.2 });
    const head = ellipsePoly(4.2, -0.6, 2, 1.9, 12);
    wash(g, head, '#3a2a22', { seed: 703, alpha: 0.75, layers: 3, jitter: 0.2, granulate: 0 });
    inkLine(g, body, { seed: 704, width: 0.75, lose: 0.25 });
    inkLine(g, lantern, { seed: 705, width: 0.7, lose: 0.25 });
    dryBrush(g, sampleQuad([5, -2.2], [6.5, -5], [8, -4.5], 6), INK, { seed: 706, hairs: 1, alpha: 0.8, width: 0.45, gaps: 0 });
  });
  const firefly = mkFirefly('#e3cf8e');
  const moonBell = makeSprite(22, 22, 11, 3, density, (g) => {
    const o = bellOutline();
    wash(g, o, '#dfe7fb', { seed: 91, alpha: 0.45, layers: 6, jitter: 0.9, granulate: 0.5, lift: [-3.2, 5, 1.5, 3.4], shadow: [4.5, 8, 3, 6] });
    dryBrush(g, sampleQuad([-1.4, 1.5], [-3, 7], [-4.4, 12], 10), '#8f9cc4', { seed: 92, hairs: 2, spread: 0.6, alpha: 0.5, width: 0.35, gaps: 0.2 });
    dryBrush(g, sampleQuad([1.4, 1.5], [3, 7], [4.4, 12], 10), '#8f9cc4', { seed: 93, hairs: 2, spread: 0.6, alpha: 0.5, width: 0.35, gaps: 0.2 });
    inkLine(g, o, { seed: 94, width: 0.95, lose: 0.22, color: '#3a3550' });
    wash(g, ellipsePoly(0, 14.7, 1.4, 1.3, 10), '#cfe4ff', { seed: 95, alpha: 0.6, layers: 3, jitter: 0.3, granulate: 0 });
  });
  const variants = {
    blossom: mkNibbler('#f2a9c0', '#b45d7a'),
    twospot: mkBeetle('#e8833a', [[-2.6, -7.5, 1.6], [2.6, -7.5, 1.6]]),
    golden: mkShell('#e2b43c', '#fbe59a'),
    frost: mkFirefly('#bfe7ff'),
    moon: moonBell,
  };
  return { bells, bud, leaves, nibbler, moss, mossDry, fronds, frondsDry, stem, cap, beetle, snailBody, shell, firefly, variants };
}

// Jar outline as a polygon (same geometry as jarPath).
function jarPoly(o) {
  const nl = (W - NECKW) / 2 - o, nr = W - (W - NECKW) / 2 + o;
  const top = -NECK - o, r = 50 + o, rb = 30 + o;
  const pts = [];
  const line = (a, b, n) => { for (let i = 0; i < n; i++) pts.push([a[0] + (b[0] - a[0]) * (i / n), a[1] + (b[1] - a[1]) * (i / n)]); };
  line([nl, top], [nr, top], 10);
  line([nr, top], [nr, -4], 3);
  pts.push(...sampleQuad([nr, -4], [W + o, -4 - o * 0.3], [W + o, r], 8));
  line([W + o, r], [W + o, H + o - rb], 24);
  pts.push(...sampleQuad([W + o, H + o - rb], [W + o, H + o], [W + o - rb, H + o], 6));
  line([W + o - rb, H + o], [-o + rb, H + o], 16);
  pts.push(...sampleQuad([-o + rb, H + o], [-o, H + o], [-o, H + o - rb], 6));
  line([-o, H + o - rb], [-o, r], 24);
  pts.push(...sampleQuad([-o, r], [-o, -4 - o * 0.3], [nl, -4], 8));
  line([nl, -4], [nl, top], 3);
  return pts;
}

const TAG = (() => {
  const nl = (W - NECKW) / 2;
  const bx = W - nl + GLASS - 6, by = -NECK * 0.45;
  return { bx, by, x: bx + 10, y: by + 18, rot: 0.22 };
})();

function buildJar(density) {
  const x0 = -GLASS - 16, y0 = -NECK - CORK - 16;
  const wU = W + GLASS * 2 + 60, hU = H + NECK + CORK + GLASS + 30;
  return makeSprite(wU, hU, -x0, -y0, density, (g) => {
    const r = prng(77);
    // glass body: translucent washes along the walls
    for (let i = 0; i < 7; i++) {
      g.save();
      g.translate((r() - 0.5) * 1.6, (r() - 0.5) * 1.6);
      polyPath(g, jarPoly(GLASS * (0.35 + r() * 0.3)));
      g.lineWidth = GLASS * (0.5 + r() * 0.6);
      g.strokeStyle = rgba('#bfe2d6', 0.11);
      g.stroke();
      g.restore();
    }
    // pigment pooling on the inner and outer edges
    for (const [o, col, a, w] of [[0, '#6fa898', 0.25, 1.4], [GLASS, '#5f9384', 0.22, 1.8]]) {
      for (let i = 0; i < 2; i++) {
        polyPath(g, wobble(jarPoly(o), 1.2, r));
        g.lineWidth = w - i * 0.6;
        g.strokeStyle = rgba(col, a);
        g.stroke();
      }
    }
    inkLine(g, jarPoly(GLASS), { seed: 5, width: 1.6, lose: 0.24, alpha: 0.8 });
    inkLine(g, jarPoly(0), { seed: 6, width: 0.8, lose: 0.45, alpha: 0.35 });
    // thick glass base
    const base = [];
    for (let i = 0; i <= 20; i++) base.push([18 + (W - 36) * (i / 20), H + 1 + Math.sin((i / 20) * Math.PI) * 2]);
    for (let i = 20; i >= 0; i--) base.push([18 + (W - 36) * (i / 20), H + GLASS - 2]);
    wash(g, base, '#cfe6dc', { seed: 9, alpha: 0.22, layers: 3, jitter: 0.8, granulate: 0.2 });
    // dry-brush highlights: long left stroke, short right ones, the shoulder
    dryBrush(g, sampleQuad([-1, 66], [-3, 190], [-1, 300], 40), '#ffffff', { seed: 11, hairs: 7, spread: 4, alpha: 0.75, width: 0.7, gaps: 0.08 });
    dryBrush(g, sampleQuad([-1, 314], [-1.5, 326], [-1, 338], 6), '#ffffff', { seed: 12, hairs: 4, spread: 2.4, alpha: 0.7, width: 0.6, gaps: 0.05 });
    dryBrush(g, sampleQuad([W + 2, 92], [W + 3, 140], [W + 2, 186], 16), '#ffffff', { seed: 13, hairs: 3, spread: 1.6, alpha: 0.45, width: 0.5, gaps: 0.15 });
    dryBrush(g, sampleQuad([14, 12], [28, -3], [58, -4], 16), '#ffffff', { seed: 14, hairs: 4, spread: 2.4, alpha: 0.7, width: 0.6, gaps: 0.1 });
    // lip of the neck
    const nl = (W - NECKW) / 2;
    const lip = ellipsePoly(W / 2, -NECK - GLASS + 0.5, NECKW / 2 + GLASS + 4, 4.5, 40);
    wash(g, lip, '#d4ece3', { seed: 15, alpha: 0.35, layers: 3, jitter: 0.6, granulate: 0.1 });
    inkLine(g, lip, { seed: 16, width: 1.1, lose: 0.3, alpha: 0.7 });
    // cork: a little cylinder with a lighter top face
    const cx0 = nl + 6, cx1 = nl + NECKW - 6, cyTop = -NECK - CORK + 2, cyBot = -NECK + 4;
    const cmx = (cx0 + cx1) / 2, crx = (cx1 - cx0) / 2, cry = 5;
    const body = [];
    body.push([cx0, cyTop]);
    for (let i = 0; i <= 6; i++) body.push([cx0, cyTop + (cyBot - cyTop) * (i / 6)]);
    for (let i = 0; i <= 20; i++) { const a = Math.PI - (i / 20) * Math.PI; body.push([cmx + Math.cos(a) * crx, cyBot + Math.sin(a) * cry]); }
    for (let i = 6; i >= 0; i--) body.push([cx1, cyTop + (cyBot - cyTop) * (i / 6)]);
    wash(g, body, '#c99462', { seed: 17, alpha: 0.4, layers: 6, jitter: 1.2, granulate: 1.4, shadow: [cmx + crx * 0.55, (cyTop + cyBot) / 2 + 3, crx * 0.45, 12] });
    const top = ellipsePoly(cmx, cyTop, crx, cry, 36);
    wash(g, top, '#e3bb8a', { seed: 27, alpha: 0.5, layers: 4, jitter: 0.8, granulate: 1.6, lift: [cmx - crx * 0.3, cyTop - 1, crx * 0.35, 1.6] });
    for (let i = 0; i < 70; i++) {
      g.fillStyle = rgba('#7a4f2a', 0.22 + r() * 0.3);
      const onTop = r() < 0.35;
      const x = cx0 + 4 + r() * (cx1 - cx0 - 8);
      const y = onTop ? cyTop + (r() - 0.5) * cry * 1.4 : cyTop + cry + 2 + r() * (cyBot - cyTop - 2);
      blob(g, x, y, 0.5 + r() * 1.1, 0.4 + r() * 0.7, r() * 3);
      g.fill();
    }
    inkLine(g, body, { seed: 18, width: 1.25, lose: 0.2 });
    inkLine(g, top, { seed: 28, width: 1, lose: 0.3 });
    // twine around the neck, bow and tag
    const ty = TAG.by;
    for (const dy of [-1.6, 1.6]) {
      const tw = sampleQuad([nl - GLASS, ty + dy], [W / 2, ty + dy + 3], [W - nl + GLASS, ty + dy], 30);
      dryBrush(g, tw, '#9a6a40', { seed: 19 + dy, hairs: 3, spread: 1.4, alpha: 0.9, width: 0.6, gaps: 0.03 });
      inkLine(g, tw, { closed: false, seed: 20 + dy, width: 0.5, lose: 0.4, alpha: 0.6 });
    }
    for (const sgn of [-1, 1]) {
      const loop = ellipsePoly(TAG.bx + sgn * 5, TAG.by - 2, 5, 2.6, 16).map(([x, y]) => {
        const dx = x - (TAG.bx + sgn * 5), dy = y - (TAG.by - 2), c = Math.cos(sgn * 0.4), sn = Math.sin(sgn * 0.4);
        return [TAG.bx + sgn * 5 + dx * c - dy * sn, TAG.by - 2 + dx * sn + dy * c];
      });
      inkLine(g, loop, { seed: 21 + sgn, width: 1.6, lose: 0.1, color: '#8a5a33', alpha: 0.95 });
    }
    inkLine(g, sampleQuad([TAG.bx, TAG.by], [TAG.bx + 4, TAG.by + 10], [TAG.x, TAG.y], 8), { closed: false, seed: 23, width: 0.9, lose: 0.1 });
    g.save();
    g.translate(TAG.x, TAG.y);
    g.rotate(TAG.rot);
    const tag = [[-6, 0], [6, 0], [10, 6], [10, 28], [-10, 28], [-10, 6]];
    const tagPts = [];
    for (let i = 0; i < tag.length; i++) {
      const a = tag[i], b = tag[(i + 1) % tag.length];
      for (let k = 0; k < 4; k++) tagPts.push([a[0] + (b[0] - a[0]) * (k / 4), a[1] + (b[1] - a[1]) * (k / 4)]);
    }
    wash(g, tagPts, '#f1e2c4', { seed: 24, alpha: 0.5, layers: 4, jitter: 0.5, granulate: 0.6, shadow: [6, 22, 6, 7] });
    inkLine(g, tagPts, { seed: 25, width: 0.9, lose: 0.2 });
    inkLine(g, ellipsePoly(0, 4.5, 1.6, 1.6, 10), { seed: 26, width: 0.7, lose: 0 });
    g.restore();
  });
}

// Out-of-focus houseplant leaves in the foreground (only where there is room beside the jar).
function buildForeground(view) {
  const J = jarScreen(view);
  const left = J.x0;
  if (left < 110) return null;
  const dpr = view.dpr;
  const wCss = Math.min(260, left + 40), hCss = 300;
  const c = makeCanvas(wCss * dpr, hCss * dpr);
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = prng(303);
  const leaves = [[-10, 250, -0.9, 120], [30, 300, -1.25, 140], [-20, 180, -0.6, 90], [60, 310, -1.5, 100]];
  for (const [x, y, ang, len] of leaves) {
    const o = leafPoly(len, len * 0.32, 14).map(([px, py]) => [x + px * Math.cos(ang) - py * Math.sin(ang), y + px * Math.sin(ang) + py * Math.cos(ang)]);
    wash(g, o, ['#4f7a48', '#5d8a52', '#46703f'][Math.floor(r() * 3)], { seed: Math.floor(r() * 1000), alpha: 0.4, layers: 4, jitter: 3, granulate: 0.1 });
  }
  const soft = softCopy(c, 3.5 * dpr, 12);
  return { c: soft, x: 0, y: J.bottom - 260, w: wCss, h: hCss };
}

// ---------- main draw ----------
const motes = Array.from({ length: 22 }, (_, i) => ({ x: hash(i * 3), y: hash(i * 5 + 1), p: hash(i * 7 + 2) * 6 }));

export function draw(ctx, s, view, dt, now) {
  if (!cache || cache.key !== view.key + ':' + view.dpr + ':' + SEASON) buildCache(view);
  SP = cache.sprites;
  stepFx(dt);
  const { scale, ox, oy, cssW, cssH, dpr } = view;
  const t = now / 1000;
  const L = light(s);
  const night = smooth(0.55, 0.05, L);

  // background: day and night versions crossfaded
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.drawImage(cache.day.canvas, 0, 0);
  if (night > 0.01) {
    ctx.globalAlpha = night;
    ctx.drawImage(cache.night.canvas, 0, 0);
    ctx.globalAlpha = 1;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawWeather(ctx, cache.props, dt, night);
  // the lamp across the valley: steady, or two short one long once Ada has written
  const cot = cache.props.cottage;
  if (cot && night > 0.3) {
    let on = 1;
    if (LAMP_SIGNAL) {
      const u = (t % 4.2);
      on = u < 0.3 || (u > 0.6 && u < 0.9) || (u > 1.2 && u < 2.4) ? 1 : 0;
    }
    if (on) {
      ctx.globalCompositeOperation = 'screen';
      glow(ctx, cot[0], cot[1], 16, '255,214,120', 0.75 * night);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ---- world ----
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  ctx.save();
  jarPath(ctx, 0);
  ctx.clip();

  // seeing through the glass: a faint green tint plus humidity haze
  ctx.fillStyle = 'rgba(205,232,214,0.20)';
  ctx.fillRect(-20, -NECK - 20, W + 40, H + NECK + 40);
  const hz = ctx.createLinearGradient(0, -NECK, 0, SOIL_Y);
  hz.addColorStop(0, `rgba(240,246,240,${clamp(s.humidity * 0.03, 0, 0.3)})`);
  hz.addColorStop(1, 'rgba(240,246,240,0)');
  ctx.fillStyle = hz;
  ctx.fillRect(0, -NECK, W, SOIL_Y + NECK);

  // soil (cached) + moisture + roots + litter
  ctx.drawImage(cache.soil, 0, SOIL_Y, W, H + GLASS - SOIL_Y);
  const wet = ctx.createLinearGradient(0, 0, W, 0);
  const dry = ctx.createLinearGradient(0, 0, W, 0);
  for (let i = 0; i < NCOL; i++) {
    const m = s.cols[i].m, at = (i + 0.5) / NCOL;
    wet.addColorStop(at, `rgba(30,18,10,${m * 0.45})`);
    dry.addColorStop(at, `rgba(214,184,136,${Math.max(0, 0.12 - m) * 5})`);
  }
  ctx.fillStyle = wet;
  ctx.fillRect(0, SOIL_Y, W, 56);
  ctx.fillStyle = dry;
  ctx.fillRect(0, SOIL_Y, W, 5);
  for (const p of s.plants) if (p.k !== 'mushroom') drawRoots(ctx, p);

  // the soil surface seen slightly from above, so plants can stand in rows
  ctx.beginPath();
  ctx.moveTo(0, SOIL_Y + 0.5);
  ctx.lineTo(0, SOIL_Y - 7);
  for (let x = 0; x <= W; x += 30) ctx.quadraticCurveTo(x + 15, SOIL_Y - 10 + Math.sin(x) * 1.5, x + 30, SOIL_Y - 7);
  ctx.lineTo(W, SOIL_Y + 0.5);
  ctx.closePath();
  ctx.fillStyle = '#7d5a42';
  ctx.fill();
  ctx.fillStyle = wet;
  ctx.fill();

  // depth: a back row (smaller, raised, hazed) and a front row
  const back = (p) => hash(p.id * 13 + 7) < 0.4;
  const glows = [];
  const inRow = (p, fn) => {
    if (!back(p)) return fn();
    ctx.save();
    ctx.translate(p.x, SOIL_Y - 6);
    ctx.scale(0.84, 0.84);
    ctx.translate(-p.x, -SOIL_Y);
    const r = fn();
    ctx.restore();
    if (r) { r.x = p.x + (r.x - p.x) * 0.84; r.y = SOIL_Y - 6 + (r.y - SOIL_Y) * 0.84; }
    return r;
  };
  const drawPlant = (p) => {
    if (p.k === 'flower') { const g = inRow(p, () => drawGlowbell(ctx, p, t, night)); if (p.bloom) glows.push([g.x, g.y, 26, hexRgb(g.col), 0.55]); }
    else if (p.k === 'grass') inRow(p, () => drawMoss(ctx, p, t));
  };
  for (const p of s.plants) if (p.k === 'flower' && back(p)) drawPlant(p);
  for (const p of s.plants) if (p.k === 'grass' && back(p)) drawPlant(p);
  // aerial perspective: a thin veil of humid air over the back row
  const veil = ctx.createLinearGradient(0, SOIL_Y - 200, 0, SOIL_Y);
  veil.addColorStop(0, `rgba(228,238,230,${0.05 + 0.18 * (1 - night)})`);
  veil.addColorStop(1, `rgba(228,238,230,${0.12 + 0.3 * (1 - night)})`);
  ctx.fillStyle = veil;
  ctx.fillRect(0, SOIL_Y - 200, W, 200);
  drawLitter(ctx, s);
  ctx.fillStyle = 'rgba(82,70,120,0.2)';
  for (const p of s.plants) if (!back(p)) { blob(ctx, p.x + 2, SOIL_Y + 0.5, 6 + p.size * 7, 1.6); ctx.fill(); }
  for (const p of s.plants) if (p.k === 'flower' && !back(p)) drawPlant(p);
  for (const p of s.plants) if (p.k === 'mushroom') { const g = drawMushroom(ctx, p, night); glows.push([g.x, g.y, 16, '150,235,215', 0.35]); }
  for (const p of s.plants) if (p.k === 'grass' && !back(p)) drawPlant(p);
  ctx.fillStyle = 'rgba(82,70,120,0.22)';
  for (const b of s.bugs) {
    if (b.y < SOIL_Y - 12) continue;
    blob(ctx, b.x + 2, SOIL_Y + 0.5, b.k === 'snail' ? 11 : 8, 1.8); ctx.fill();
  }
  for (const b of s.bugs) drawCritter(ctx, b, t, night > 0.5);
  for (const p of fx) drawFx(ctx, p);

  // night falls: multiply the jar interior toward dusk blue
  if (night > 0.01 || L < 0.95) {
    ctx.globalCompositeOperation = 'multiply';
    const dusk = L < 0.5 ? lerpColor('#ffffff', '#7980ae', night) : lerpColor('#ffffff', '#f6dcc0', clamp((0.95 - L) * 2, 0, 1));
    ctx.fillStyle = dusk;
    ctx.fillRect(-20, -NECK - 20, W + 40, H + NECK + 40);
    ctx.globalCompositeOperation = 'source-over';
  }
  // glows (additive)
  if (night > 0.05) {
    ctx.globalCompositeOperation = 'screen';
    // warm pool of light gathered from the glowing bells and fireflies
    const warmth = Math.min(1, glows.length * 0.12 + s.bugs.filter((b) => b.k === 'firefly').length * 0.08);
    glow(ctx, W / 2, SOIL_Y - 50, 260, '255,196,128', 0.16 * night * (0.4 + warmth));
    for (const [x, y, r, rgb, a] of glows) glow(ctx, x, y, r * 1.35, rgb, a * night);
    for (const b of s.bugs) {
      if (b.k !== 'firefly') continue;
      const pulse = 0.6 + 0.4 * Math.sin(t * 3 + b.id * 1.3);
      const lx = b.x - (b.dir < 0 ? -1 : 1) * 4.5;
      glow(ctx, lx, b.y + 0.7, 30 + pulse * 10, b.v === 'frost' ? '170,220,255' : '255,214,110', 0.55 * pulse * night);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // sunbeam from the window (upper left)
  if (L > 0.15) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const tod = (s.time % DAY_LEN) / DAY_LEN;
    const shift = (tod - 0.5) * 160;
    const bg = ctx.createLinearGradient(0, -NECK, 0, SOIL_Y);
    const warm = gradeOf(s).sunset;
    const beam = warm > 0.05 ? '255,190,140' : '255,236,190';
    bg.addColorStop(0, `rgba(${beam},${(0.32 + warm * 0.3) * (L - 0.15)})`);
    bg.addColorStop(1, `rgba(${beam},0)`);
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(-40 + shift, -NECK); ctx.lineTo(110 + shift, -NECK); ctx.lineTo(250 + shift * 0.4, SOIL_Y); ctx.lineTo(60 + shift * 0.4, SOIL_Y);
    ctx.closePath();
    ctx.fill();
    for (const m of motes) {
      const u = (m.y + t * 0.01) % 1;
      const x = mix(-40 + shift, 60 + shift * 0.4, u) + m.x * 120 + Math.sin(t * 0.5 + m.p) * 4;
      const y = mix(-NECK, SOIL_Y, u);
      ctx.fillStyle = `rgba(255,246,214,${0.6 * (L - 0.15)})`;
      blob(ctx, x, y, 0.9, 0.9); ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  drawGlassFront(ctx, s, night, t);

  // ---- screen-space finishing ----
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cd = cache.day.props.candle;
  if (cd && night > 0.25) {
    const fl = 0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.07;
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, cd.x, cd.y, 90 * cd.s * fl, '255,190,110', 0.35 * night);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath();
    ctx.moveTo(cd.x, cd.y - 9 * cd.s * fl);
    ctx.quadraticCurveTo(cd.x + 3.5 * cd.s, cd.y, cd.x, cd.y + 3 * cd.s);
    ctx.quadraticCurveTo(cd.x - 3.5 * cd.s, cd.y, cd.x, cd.y - 9 * cd.s * fl);
    ctx.fill();
    ctx.fillStyle = '#fff6d8';
    blob(ctx, cd.x, cd.y, 1.2 * cd.s, 2.4 * cd.s); ctx.fill();
  }
  // colour script: golden hour and pink dawn wash over the whole scene
  const gr = gradeOf(s);
  if (gr.sunset > 0.01 || gr.dawn > 0.01) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = gr.sunset > gr.dawn ? lerpColor('#ffffff', '#f1c09c', gr.sunset) : lerpColor('#ffffff', '#f7dfe0', gr.dawn);
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = gr.sunset > gr.dawn ? `rgba(255,150,90,${gr.sunset * 0.14})` : `rgba(255,190,205,${gr.dawn * 0.12})`;
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.globalCompositeOperation = 'source-over';
  }
  // out-of-focus foreground leaves
  if (cache.fore) {
    const f = cache.fore;
    ctx.globalAlpha = 0.92 - night * 0.3;
    ctx.drawImage(f.c, f.x, f.y, f.w, f.h);
    ctx.globalAlpha = 1;
    if (night > 0.01) {
      ctx.globalCompositeOperation = 'source-atop';
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // vignette
  const vg = ctx.createRadialGradient(cssW / 2, cssH * 0.45, Math.min(cssW, cssH) * 0.35, cssW / 2, cssH * 0.45, Math.max(cssW, cssH) * 0.75);
  vg.addColorStop(0, 'rgba(40,24,16,0)');
  vg.addColorStop(1, `rgba(40,24,16,${0.32 + night * 0.2})`);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, cssW, cssH);
  // paper grain over everything
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = ctx.createPattern(cache.grain, 'repeat');
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function gradeOf(s) {
  const tod = (s.time % DAY_LEN) / DAY_LEN;
  const bump = (c, w) => Math.max(0, 1 - ((tod - c) / w) ** 2);
  return { sunset: bump(0.79, 0.07), dawn: bump(0.2, 0.06) };
}

// ---------- weather in the window: petals, seeds, leaves or snow ----------
const flakes = Array.from({ length: 34 }, (_, i) => ({ u: hash(i * 11), v: hash(i * 17 + 3), s: 0.6 + hash(i * 5) * 0.8, ph: hash(i * 23) * 6 }));
let weatherT = 0;
function drawWeather(ctx, props, dt, night) {
  const win = props && props.window;
  if (!win || !props.panes) return;
  weatherT += dt;
  const look = {
    spring: ['#f6c3d0', 1, 'petal'], summer: ['#fffaf0', 0.5, 'seed'],
    autumn: ['#d98a4a', 1, 'leaf'], winter: ['#ffffff', 1.3, 'snow'],
  }[SEASON];
  ctx.save();
  ctx.beginPath();
  for (const [px, py, pw, ph] of props.panes) ctx.rect(px, py, pw, ph);
  ctx.clip();
  for (const f of flakes) {
    const fall = (f.v + weatherT * 0.025 * f.s * look[1]) % 1;
    const x = win.x + ((f.u + Math.sin(weatherT * 0.6 + f.ph) * 0.03) % 1) * win.w;
    const y = win.y + fall * win.h;
    ctx.globalAlpha = (look[2] === 'seed' ? 0.6 : 0.85) * (1 - night * 0.4);
    ctx.fillStyle = look[0];
    if (look[2] === 'snow') { blob(ctx, x, y, 1.6 * f.s, 1.6 * f.s); ctx.fill(); }
    else if (look[2] === 'seed') { ctx.fillRect(x, y, 0.8, 3); blob(ctx, x + 0.4, y - 1, 2, 1.2); ctx.fill(); }
    else { leafPath(ctx, x, y, 4 * f.s, 1.6 * f.s, weatherT * f.s + f.ph); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function hexRgb(h) {
  const [r, g, b] = hex(h);
  return `${r},${g},${b}`;
}

// ---------- toolbar icons (same art as the game) ----------
export function drawIcon(canvas, kind, locked, variant) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = 40;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, size, size);
  const t = 1.3;
  if (!iconSprites) iconSprites = buildSprites(7);
  const prevSP = SP;
  SP = iconSprites;
  g.save();
  if (kind === 'water') {
    wateringCan(g);
  } else if (kind === 'mushroom') {
    g.translate(size / 2, size - 3);
    g.scale(1.6, 1.6);
    g.translate(0, -SOIL_Y);
    drawMushroom(g, { id: 3, k: 'mushroom', x: 0, size: 0.8 }, 0);
  } else if (kind === 'grass' || kind === 'flower') {
    const p = { id: kind === 'grass' ? 12 : 4, k: kind, x: 0, size: kind === 'grass' ? 0.5 : 0.15, hp: 1, bloom: true, hue: 0, v: variant };
    const h = plantHeight(p) + 14;
    const sc = kind === 'grass' ? 1.15 : Math.min(1.4, (size - 4) / h);
    g.translate(size / 2 - (kind === 'flower' ? 3 : 0), size - 3);
    g.scale(sc, sc);
    g.translate(0, -SOIL_Y);
    if (kind === 'grass') drawMoss(g, p, t); else drawGlowbell(g, p, t, 0);
  } else {
    const b = { id: 5, k: kind, x: 0, y: 0, dir: 1, eat: 1, v: variant };
    const sc = { nibbler: 2.2, hunter: 2.1, snail: 1.55, firefly: 2.6 }[kind];
    g.translate(size / 2 - (kind === 'snail' ? 2 : 1), size / 2 + (kind === 'firefly' ? 2 : 9));
    g.scale(sc, sc);
    if (kind === 'nibbler') drawNibbler(g, b, t);
    else if (kind === 'hunter') drawBeetle(g, { ...b, y: SOIL_Y }, t);
    else if (kind === 'snail') drawSnail(g, b, t);
    else drawFirefly(g, b, t, true);
  }
  g.restore();
  SP = prevSP;
  if (locked) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(120,98,80,0.92)';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.globalCompositeOperation = 'source-over';
  }
}

function wateringCan(g) {
  g.translate(4, 6);
  // spout
  g.beginPath();
  g.moveTo(22, 16); g.lineTo(33, 6); g.lineTo(35, 8); g.lineTo(25, 20); g.closePath();
  g.fillStyle = '#7fb0c2'; g.fill(); inkStroke(g, 1.1);
  g.beginPath(); g.ellipse(34.5, 6.5, 3, 1.8, -0.8, 0, Math.PI * 2); g.fillStyle = '#9cc6d4'; g.fill(); inkStroke(g, 1);
  // handle
  g.beginPath(); g.moveTo(4, 12); g.quadraticCurveTo(2, 2, 12, 3); g.quadraticCurveTo(20, 3, 19, 12); inkStroke(g, 3.2); inkStroke(g, 1.6, '#7fb0c2');
  // body
  roundRect(g, 2, 11, 21, 18, 4);
  const bg = g.createLinearGradient(0, 11, 0, 29);
  bg.addColorStop(0, '#a8d0dc'); bg.addColorStop(1, '#6f9fb2');
  g.fillStyle = bg; g.fill(); inkStroke(g, 1.2);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  roundRect(g, 5, 14, 3, 11, 1.5); g.fill();
  g.fillStyle = '#e9c46a';
  roundRect(g, 2, 19, 21, 3, 1); g.fill();
  // droplets
  g.fillStyle = '#9fd0ea';
  for (const [x, y] of [[33, 13], [30, 17]]) {
    g.beginPath(); g.moveTo(x, y - 2.5); g.quadraticCurveTo(x + 1.8, y + 0.5, x, y + 1.6); g.quadraticCurveTo(x - 1.8, y + 0.5, x, y - 2.5); g.fill(); inkStroke(g, 0.5, 'rgba(58,90,110,0.6)');
  }
}
