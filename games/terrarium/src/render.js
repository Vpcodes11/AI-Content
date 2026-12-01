// Storybook renderer: gouache palette, ink outlines, paper grain, a windowsill scene.
// Everything is drawn in code (no image files). Static layers are cached per screen size.
import { W, H, SOIL_Y, NCOL, COLW, DAY_LEN, light, plantHeight } from './sim.js';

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
    key: view.key + ':' + dpr,
    day: buildBackground(view, false),
    night: buildBackground(view, true),
    soil: buildSoil(view),
    grain,
    drops: makeCondensation(),
  };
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

function buildBackground(view, night) {
  const { cssW, cssH, dpr, scale } = view;
  const c = makeCanvas(cssW * dpr, cssH * dpr);
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const J = jarScreen(view);
  const r = rng(42);
  const tableY = J.bottom - 22 * scale;
  const props = {};

  // wall + wallpaper
  g.fillStyle = C.wall;
  g.fillRect(0, 0, cssW, cssH);
  g.fillStyle = C.wallStripe;
  for (let x = -10; x < cssW; x += 34) g.fillRect(x, 0, 14, tableY);
  g.fillStyle = C.sprig;
  g.strokeStyle = C.sprig;
  g.lineWidth = 1;
  for (let y = 18, row = 0; y < tableY; y += 30, row++) {
    for (let x = (row % 2) * 17 + 10; x < cssW; x += 34) {
      g.beginPath(); g.moveTo(x, y + 4); g.quadraticCurveTo(x + 1, y, x, y - 5); g.stroke();
      leafPath(g, x, y - 1, 4, 1.6, -2.4); g.fill();
      leafPath(g, x, y + 1, 4, 1.6, -0.7); g.fill();
    }
  }

  // window behind the jar
  const ww = Math.min(cssW - 20, J.w * 1.6);
  const wx = J.cx - ww / 2;
  const wy = Math.max(-20, J.top - 70 * scale);
  const wh = J.top + J.h * 0.58 - wy;
  props.window = { x: wx, y: wy, w: ww, h: wh };
  drawSky(g, wx, wy, ww, wh, night, r);
  // frame + mullions
  g.fillStyle = C.frame;
  const f = Math.max(6, 9 * scale);
  g.fillRect(wx - f, wy - f, ww + f * 2, f);
  g.fillRect(wx - f, wy, f, wh);
  g.fillRect(wx + ww, wy, f, wh);
  g.fillRect(wx + ww / 2 - f / 2, wy, f, wh);
  g.fillRect(wx, wy + wh * 0.45 - f / 2, ww, f);
  g.fillStyle = C.frameDark;
  g.fillRect(wx - f - 6, wy + wh, ww + f * 2 + 12, f * 1.3); // sill ledge
  g.strokeStyle = INK_SOFT;
  g.lineWidth = 1.2;
  g.strokeRect(wx, wy, ww, wh);
  g.strokeRect(wx - f - 6, wy + wh, ww + f * 2 + 12, f * 1.3);

  // curtains
  const rodY = wy - f - 10;
  g.strokeStyle = C.woodDark;
  g.lineWidth = 4;
  g.beginPath(); g.moveTo(wx - 50, rodY); g.lineTo(wx + ww + 50, rodY); g.stroke();
  g.fillStyle = C.woodDark;
  blob(g, wx - 52, rodY, 5, 5); g.fill();
  blob(g, wx + ww + 52, rodY, 5, 5); g.fill();
  const cw = Math.max(40, ww * 0.2);
  drawCurtain(g, wx - 34, rodY, cw, wh + f + 60, 1);
  drawCurtain(g, wx + ww + 34 - cw, rodY, cw, wh + f + 60, -1);

  // table / windowsill shelf
  const tg = g.createLinearGradient(0, tableY, 0, cssH);
  tg.addColorStop(0, C.woodLight);
  tg.addColorStop(0.3, C.wood);
  tg.addColorStop(1, C.woodDark);
  g.fillStyle = tg;
  g.fillRect(0, tableY, cssW, cssH - tableY);
  g.strokeStyle = C.woodGrain;
  g.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    const y = tableY + 6 + i * 9 + r() * 4;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= cssW; x += 40) g.quadraticCurveTo(x + 20, y + (r() - 0.5) * 5, x + 40, y + (r() - 0.5) * 2);
    g.globalAlpha = 0.35;
    g.stroke();
    g.globalAlpha = 1;
  }
  g.fillStyle = 'rgba(58,42,34,0.18)';
  g.fillRect(0, tableY, cssW, 2);

  // jar shadow (soft, offset away from the window light)
  g.save();
  g.globalCompositeOperation = 'multiply';
  const sg = g.createRadialGradient(J.cx + 14 * scale, J.bottom - 6 * scale, 4, J.cx + 14 * scale, J.bottom - 6 * scale, J.w * 0.62);
  sg.addColorStop(0, 'rgba(120,80,50,0.55)');
  sg.addColorStop(1, 'rgba(120,80,50,0)');
  g.fillStyle = sg;
  g.save();
  g.translate(J.cx + 14 * scale, J.bottom - 6 * scale);
  g.scale(1, 0.18);
  g.translate(-(J.cx + 14 * scale), -(J.bottom - 6 * scale));
  g.fillRect(J.cx - J.w, J.bottom - J.w, J.w * 2.2, J.w * 2);
  g.restore();
  g.restore();

  // props when there's room
  const left = J.x0, right = cssW - J.x1;
  if (left > 64) props.candle = drawCandle(g, J.x0 - Math.min(48, left * 0.5), tableY + 14, scale, night);
  if (right > 80) drawBooks(g, J.x1 + Math.min(70, right * 0.5), tableY + 16, scale);

  if (night) {
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = '#5e6493';
    g.fillRect(0, 0, cssW, cssH);
    g.restore();
    // the window keeps its own night sky (not double-darkened)
    g.save();
    g.beginPath();
    g.rect(wx, wy, ww / 2 - f / 2, wh * 0.45 - f / 2);
    g.rect(wx + ww / 2 + f / 2, wy, ww / 2 - f / 2, wh * 0.45 - f / 2);
    g.rect(wx, wy + wh * 0.45 + f / 2, ww / 2 - f / 2, wh * 0.55 - f / 2);
    g.rect(wx + ww / 2 + f / 2, wy + wh * 0.45 + f / 2, ww / 2 - f / 2, wh * 0.55 - f / 2);
    g.clip();
    drawSky(g, wx, wy, ww, wh, true, rng(42));
    g.restore();
    // moonlight spill on the sill
    const ml = g.createLinearGradient(0, wy + wh, 0, tableY + 40);
    ml.addColorStop(0, 'rgba(170,190,255,0.10)');
    ml.addColorStop(1, 'rgba(170,190,255,0)');
    g.fillStyle = ml;
    g.fillRect(wx, wy + wh, ww, tableY + 40 - wy - wh);
  }
  return { canvas: c, props, tableY };
}

function drawSky(g, x, y, w, h, night, r) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const sk = g.createLinearGradient(0, y, 0, y + h);
  if (night) {
    sk.addColorStop(0, '#1d2547'); sk.addColorStop(1, '#4a4f7d');
  } else {
    sk.addColorStop(0, '#a8d3dc'); sk.addColorStop(0.7, '#e9e4c8'); sk.addColorStop(1, '#f7d9b2');
  }
  g.fillStyle = sk;
  g.fillRect(x, y, w, h);
  if (night) {
    for (let i = 0; i < 60; i++) {
      const sx = x + r() * w, sy = y + r() * h * 0.7, a = 0.4 + r() * 0.6;
      g.fillStyle = `rgba(255,248,220,${a})`;
      g.fillRect(sx, sy, r() < 0.15 ? 2 : 1.2, r() < 0.15 ? 2 : 1.2);
    }
    // crescent moon
    const mx = x + w * 0.72, my = y + h * 0.2, mr = Math.min(18, w * 0.05);
    const mg = g.createRadialGradient(mx, my, mr, mx, my, mr * 4);
    mg.addColorStop(0, 'rgba(255,240,200,0.35)'); mg.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = mg; g.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    g.fillStyle = '#f6ecc9';
    blob(g, mx, my, mr, mr); g.fill();
    g.fillStyle = '#2a3157';
    blob(g, mx + mr * 0.45, my - mr * 0.25, mr * 0.85, mr * 0.85); g.fill();
  } else {
    for (let i = 0; i < 4; i++) cloud(g, x + r() * w, y + 20 + r() * h * 0.35, 14 + r() * 16, r);
  }
  // rolling hills
  const hills = night ? ['#323b62', '#283152'] : ['#b8cfa6', '#93b386'];
  hills.forEach((col, k) => {
    g.fillStyle = col;
    g.beginPath();
    const base = y + h * (0.72 + k * 0.1);
    g.moveTo(x, y + h);
    g.lineTo(x, base);
    for (let i = 0; i <= 6; i++) {
      const px = x + (w / 6) * i;
      g.quadraticCurveTo(px - w / 12, base - 14 - r() * 18, px, base + (r() - 0.5) * 6);
    }
    g.lineTo(x + w, y + h);
    g.fill();
    // little trees on the far hill
    if (k === 0) {
      g.fillStyle = night ? '#252d4b' : '#7fa275';
      for (let i = 0; i < 7; i++) {
        const tx = x + r() * w, ty = base - 4 - r() * 8;
        blob(g, tx, ty, 4 + r() * 3, 6 + r() * 4); g.fill();
      }
    }
  });
  g.restore();
}

function cloud(g, x, y, s, r) {
  g.fillStyle = 'rgba(255,252,244,0.9)';
  const parts = [[0, 0, 1], [-0.9, 0.25, 0.7], [0.9, 0.2, 0.75], [0.35, -0.45, 0.7], [-0.4, -0.3, 0.6]];
  for (const [dx, dy, k] of parts) { blob(g, x + dx * s, y + dy * s, s * k, s * k * 0.8); g.fill(); }
  g.fillStyle = 'rgba(220,210,200,0.35)';
  blob(g, x, y + s * 0.45, s * 1.5, s * 0.25); g.fill();
}

function drawCurtain(g, x, y, w, h, dir) {
  const grd = g.createLinearGradient(x, 0, x + w, 0);
  for (let i = 0; i <= 6; i++) grd.addColorStop(i / 6, i % 2 ? C.curtainDark : C.curtainLight);
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y);
  // gathered at a tie-back two-thirds down
  const ty = y + h * 0.62;
  const pinch = dir > 0 ? x + w * 0.25 : x + w * 0.75;
  g.quadraticCurveTo(x + w, ty - 40, dir > 0 ? pinch + 8 : x + w, ty);
  g.quadraticCurveTo(x + w + dir * 4, y + h - 10, x + w * (dir > 0 ? 0.9 : 1), y + h);
  for (let i = 4; i >= 0; i--) g.quadraticCurveTo(x + (w / 4) * (i + 0.5), y + h + 6, x + (w / 4) * i, y + h);
  g.quadraticCurveTo(x - dir * 4, y + h - 10, dir > 0 ? x : pinch - 8, ty);
  g.quadraticCurveTo(x, ty - 40, x, y);
  g.closePath();
  g.fill();
  g.strokeStyle = INK_SOFT;
  g.lineWidth = 1.1;
  g.stroke();
  // tie-back band
  g.fillStyle = '#e9c46a';
  roundRect(g, x - 2, ty - 4, w + 4, 8, 4);
  g.fill();
  g.stroke();
}

function drawCandle(g, x, y, scale, night) {
  const s = Math.max(0.8, scale);
  // brass holder
  g.fillStyle = '#c9a05a';
  blob(g, x, y, 16 * s, 5 * s); g.fill();
  g.strokeStyle = INK_SOFT; g.lineWidth = 1; g.stroke();
  // candle
  g.fillStyle = '#f4ead6';
  roundRect(g, x - 6 * s, y - 36 * s, 12 * s, 34 * s, 3 * s);
  g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.6)';
  g.fillRect(x - 4 * s, y - 33 * s, 2 * s, 26 * s);
  g.strokeStyle = INK; g.lineWidth = 1;
  g.beginPath(); g.moveTo(x, y - 36 * s); g.lineTo(x, y - 40 * s); g.stroke();
  return { x, y: y - 44 * s, s };
}

function drawBooks(g, x, y, scale) {
  const s = Math.max(0.8, scale);
  const books = [['#8fb3a4', 56, 10], ['#d9a05b', 50, 9], ['#c4705a', 60, 11]];
  let yy = y;
  books.forEach(([col, w, h], i) => {
    const bx = x - (w * s) / 2 + (i - 1) * 3;
    g.fillStyle = col;
    roundRect(g, bx, yy - h * s, w * s, h * s, 2);
    g.fill();
    g.strokeStyle = INK_SOFT; g.lineWidth = 1; g.stroke();
    g.fillStyle = 'rgba(246,236,217,0.8)';
    g.fillRect(bx + w * s - 6, yy - h * s + 2, 3, h * s - 4);
    yy -= h * s;
  });
  // a tiny potted succulent on top
  g.fillStyle = '#c8664a';
  g.beginPath();
  g.moveTo(x - 9 * s, yy); g.lineTo(x + 9 * s, yy); g.lineTo(x + 7 * s, yy - 12 * s); g.lineTo(x - 7 * s, yy - 12 * s); g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = '#8fbf86';
  for (const a of [-2.4, -1.9, -1.57, -1.2, -0.75]) { leafPath(g, x, yy - 12 * s, 11 * s, 3 * s, a); g.fill(); g.stroke(); }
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
  const green = (a, b) => (wilt > 0.05 ? lerpColor(a, '#a89a5c', Math.min(1, wilt * 1.3)) : a);
  // fern fronds rising out of the moss
  const fronds = 1 + Math.floor(p.size * 2.4);
  for (let i = 0; i < fronds; i++) {
    const side = (i % 2 ? 1 : -1) * (0.5 + hash(p.id + i) * 0.6);
    const len = h * (0.7 + hash(p.id * 3 + i) * 0.3);
    const sway = Math.sin(t * 1.1 + p.x * 0.07 + i) * 2;
    const tipX = p.x + side * (len * 0.35 + wilt * 10) + sway;
    const tipY = base - len * (1 - wilt * 0.35);
    const cx = p.x + side * 2, cy = base - len * 0.8;
    // leaflets along the quadratic curve
    const steps = Math.max(3, Math.floor(len / 5));
    ctx.fillStyle = green(i % 2 ? C.leaf : C.moss);
    for (let k = 1; k < steps; k++) {
      const u = k / steps;
      const x = (1 - u) * (1 - u) * p.x + 2 * (1 - u) * u * cx + u * u * tipX;
      const y = (1 - u) * (1 - u) * base + 2 * (1 - u) * u * cy + u * u * tipY;
      const dx = 2 * (1 - u) * (cx - p.x) + 2 * u * (tipX - cx);
      const dy = 2 * (1 - u) * (cy - base) + 2 * u * (tipY - cy);
      const ang = Math.atan2(dy, dx);
      const sz = (1 - u * 0.75) * (3.2 + p.size * 2.5);
      leafPath(ctx, x, y, sz, sz * 0.38, ang - 1.1 - wilt * 0.5); ctx.fill();
      leafPath(ctx, x, y, sz, sz * 0.38, ang + 1.1 + wilt * 0.5); ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(p.x, base);
    ctx.quadraticCurveTo(cx, cy, tipX, tipY);
    inkStroke(ctx, 1, green(C.leafDark));
  }
  // cushion of moss: one bumpy dome with an ink outline
  const mw = 7 + p.size * 8 + v * 3;
  const mh = 3 + p.size * 6;
  const bumps = 5;
  ctx.beginPath();
  ctx.moveTo(p.x - mw, base + 0.5);
  for (let i = 0; i < bumps; i++) {
    const u0 = i / bumps, u1 = (i + 1) / bumps;
    const xa = p.x - mw + u0 * mw * 2, xb = p.x - mw + u1 * mw * 2;
    const hm = Math.sin(((u0 + u1) / 2) * Math.PI) * mh * (0.85 + hash(p.id + i * 7) * 0.4);
    ctx.quadraticCurveTo((xa + xb) / 2, base - hm * 1.6 - 1, xb, base - Math.sin(u1 * Math.PI) * mh * 0.75);
  }
  ctx.closePath();
  const mg = ctx.createLinearGradient(0, base - mh * 1.6, 0, base);
  mg.addColorStop(0, green(C.mossLight));
  mg.addColorStop(1, green(C.mossDark));
  ctx.fillStyle = mg;
  ctx.fill();
  inkStroke(ctx, 1);
  ctx.fillStyle = green(C.mossHi);
  for (let i = 0; i < 4 + p.size * 4; i++) {
    const u = hash(p.id * 5 + i);
    const x = p.x - mw * 0.8 + u * mw * 1.6;
    const y = base - Math.sin((u * 0.8 + 0.1) * Math.PI) * mh * (0.4 + hash(i + p.id) * 0.6);
    blob(ctx, x, y, 0.9, 0.7); ctx.fill();
  }
  // tiny moss sporophytes
  if (p.size > 0.6 && v > 0.4) {
    ctx.strokeStyle = '#b3824e'; ctx.lineWidth = 0.6;
    for (let i = 0; i < 2; i++) {
      const sx = p.x + (i ? 3 : -4);
      ctx.beginPath(); ctx.moveTo(sx, base - 5); ctx.lineTo(sx + (i ? 1 : -1), base - 13); ctx.stroke();
      ctx.fillStyle = '#c98a4b'; blob(ctx, sx + (i ? 1 : -1), base - 13.5, 0.9, 1.4); ctx.fill();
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
  // stem
  ctx.beginPath();
  ctx.moveTo(p.x, base);
  ctx.bezierCurveTo(p.x - side * 4, base - h * 0.45, tipX - side * 6, tipY - 10, tipX, tipY);
  inkStroke(ctx, 3.2, INK);
  inkStroke(ctx, 1.8, wilt > 0.3 ? '#8f9a58' : C.stem);
  // leaves
  const lsz = 10 + p.size * 10;
  for (const [k, ang] of [[0.18, -0.5], [0.3, Math.PI + 0.5]]) {
    const ly = base - h * k;
    const lx = p.x - side * 2 * k;
    leafPath(ctx, lx, ly, lsz, lsz * 0.34, ang + (k > 0.2 ? wilt : -wilt) * 0.6);
    ctx.fillStyle = wilt > 0.3 ? '#a3a062' : C.leaf;
    ctx.fill();
    inkStroke(ctx, 0.9);
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + Math.cos(ang) * lsz * 0.8, ly + Math.sin(ang) * lsz * 0.8);
    inkStroke(ctx, 0.5, 'rgba(58,42,34,0.4)');
  }
  // hanging bell (or bud)
  const swing = Math.sin(t * 1.6 + v * 6) * 0.12;
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(side * 0.35 + swing);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(side * 3, 2, side * 2, 5); inkStroke(ctx, 1.2, C.stem);
  ctx.translate(side * 2, 5);
  if (p.bloom) {
    const s = 0.85 + p.size * 0.25;
    ctx.scale(s, s);
    const bg = ctx.createLinearGradient(0, 0, 0, 14);
    bg.addColorStop(0, lerpColor(col, '#ffffff', 0.25));
    bg.addColorStop(1, col);
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(-3, 0);
    ctx.quadraticCurveTo(-5, 6, -8, 12);
    ctx.quadraticCurveTo(-6.5, 14.5, -4.5, 12.5);
    ctx.quadraticCurveTo(-2.3, 15, 0, 12.8);
    ctx.quadraticCurveTo(2.3, 15, 4.5, 12.5);
    ctx.quadraticCurveTo(6.5, 14.5, 8, 12);
    ctx.quadraticCurveTo(5, 6, 3, 0);
    ctx.quadraticCurveTo(0, -1.5, -3, 0);
    ctx.fill();
    inkStroke(ctx, 1.1);
    // inner shading + petal veins
    ctx.beginPath(); ctx.moveTo(-2, 2); ctx.quadraticCurveTo(-3, 8, -4.5, 12); inkStroke(ctx, 0.5, 'rgba(58,42,34,0.3)');
    ctx.beginPath(); ctx.moveTo(2, 2); ctx.quadraticCurveTo(3, 8, 4.5, 12); inkStroke(ctx, 0.5, 'rgba(58,42,34,0.3)');
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    blob(ctx, -3.5, 5, 1, 3, 0.3); ctx.fill();
    ctx.fillStyle = '#f7e08a';
    blob(ctx, 0, 14.5, 1.2, 1.2); ctx.fill();
  } else {
    const s = 0.6 + p.size * 0.5;
    ctx.fillStyle = '#b9d98f';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-4 * s, 5 * s, 0, 10 * s);
    ctx.quadraticCurveTo(4 * s, 5 * s, 0, 0);
    ctx.fill();
    inkStroke(ctx, 0.9);
  }
  ctx.restore();
  return { x: tipX, y: tipY + 10, col };
}

function drawMushroom(ctx, p, night) {
  const h = plantHeight(p);
  const base = SOIL_Y;
  const r = 4 + p.size * 7;
  const lean = (hash(p.id) - 0.5) * 4;
  ctx.fillStyle = '#f3e6cc';
  ctx.beginPath();
  ctx.moveTo(p.x - 2, base);
  ctx.quadraticCurveTo(p.x - 2.5 + lean * 0.3, base - h * 0.5, p.x - 1.6 + lean, base - h);
  ctx.lineTo(p.x + 1.6 + lean, base - h);
  ctx.quadraticCurveTo(p.x + 2.5 + lean * 0.3, base - h * 0.5, p.x + 2, base);
  ctx.closePath();
  ctx.fill();
  inkStroke(ctx, 0.9);
  const cx = p.x + lean, cy = base - h;
  const cg = ctx.createLinearGradient(0, cy - r, 0, cy);
  cg.addColorStop(0, '#e2805f');
  cg.addColorStop(1, '#b9503a');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(cx - r, cy + 1);
  ctx.bezierCurveTo(cx - r, cy - r * 0.95, cx + r, cy - r * 0.95, cx + r, cy + 1);
  ctx.quadraticCurveTo(cx, cy + 3, cx - r, cy + 1);
  ctx.fill();
  inkStroke(ctx, 1);
  ctx.fillStyle = '#fbf3e2';
  for (const [dx, dy, rr] of [[-0.45, -0.35, 0.16], [0.2, -0.55, 0.12], [0.5, -0.2, 0.1]]) { blob(ctx, cx + dx * r, cy + dy * r, rr * r, rr * r * 0.8); ctx.fill(); }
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

function drawNibbler(ctx, b, t) {
  const moving = !b.eat;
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
  // body
  ctx.fillStyle = '#a8d27c';
  blob(ctx, 0, -5, 6.6, 5); ctx.fill();
  inkStroke(ctx, 1);
  ctx.fillStyle = 'rgba(120,170,80,0.55)';
  blob(ctx, -1, -2.6, 5, 2); ctx.fill();
  ctx.strokeStyle = 'rgba(80,120,60,0.5)'; ctx.lineWidth = 0.6;
  for (const x of [-3, -0.5]) { ctx.beginPath(); ctx.arc(x, -5, 4.2, -0.9, 0.9); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  blob(ctx, -2.5, -8, 2, 1, -0.3); ctx.fill();
  // face
  eye(ctx, 3.4, -6.4, 1.7, t, b.id);
  ctx.fillStyle = C.cheek;
  blob(ctx, 4.8, -3.6, 1.2, 0.8); ctx.fill();
  // antennae
  ctx.beginPath(); ctx.moveTo(3, -9.5); ctx.quadraticCurveTo(4, -13, 6.5, -12.5); inkStroke(ctx, 0.7);
  ctx.fillStyle = INK; blob(ctx, 6.5, -12.5, 0.8, 0.8); ctx.fill();
  ctx.restore();
}

function drawBeetle(ctx, b, t) {
  const flying = b.y < SOIL_Y - 10;
  const bob = flying ? Math.sin(t * 6 + b.id) * 1.2 : 0;
  ctx.save();
  ctx.translate(0, bob);
  if (!flying) {
    ctx.strokeStyle = INK; ctx.lineWidth = 0.8;
    for (let i = 0; i < 3; i++) { const sw = Math.sin(t * 14 + i * 2 + b.id); ctx.beginPath(); ctx.moveTo(-3 + i * 3, -3); ctx.lineTo(-3.5 + i * 3 + sw, 0.3); ctx.stroke(); }
  }
  const open = flying ? 0.35 : 0;
  if (flying) {
    const flap = Math.sin(t * 40 + b.id) * 0.5;
    ctx.fillStyle = 'rgba(240,248,255,0.55)';
    blob(ctx, -3, -11, 6, 2.2, -0.5 + flap); ctx.fill(); inkStroke(ctx, 0.5, 'rgba(58,42,34,0.35)');
    blob(ctx, 1, -12, 6, 2.2, -0.9 - flap); ctx.fill(); inkStroke(ctx, 0.5, 'rgba(58,42,34,0.35)');
  }
  // head
  ctx.fillStyle = '#2f2622';
  blob(ctx, 5.2, -5, 3.4, 3); ctx.fill();
  eye(ctx, 6.3, -5.8, 1.15, t, b.id);
  // shell halves
  for (const sgn of [-1, 1]) {
    ctx.save();
    ctx.translate(0, -6);
    ctx.rotate(sgn * open * 0.4);
    const sg = ctx.createRadialGradient(-2, -3, 1, 0, 0, 7);
    sg.addColorStop(0, '#f07a5c');
    sg.addColorStop(1, '#c4402f');
    ctx.fillStyle = sg;
    ctx.beginPath();
    if (sgn < 0) ctx.ellipse(0, 0, 6.4, 5.6, 0, Math.PI, Math.PI * 2);
    else ctx.ellipse(0, 0, 6.4, 5.6, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    inkStroke(ctx, 1);
    ctx.restore();
  }
  ctx.beginPath(); ctx.moveTo(-6.4, -6); ctx.lineTo(6.4, -6); inkStroke(ctx, 0.8);
  ctx.fillStyle = '#2f2622';
  for (const [x, y, r] of [[-3, -8.5, 1.3], [1.5, -9, 1.1], [-2, -3.6, 1.1], [2.6, -3.4, 1.2]]) { blob(ctx, x, y, r, r); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  blob(ctx, -2.8, -10, 1.6, 0.8, -0.4); ctx.fill();
  ctx.restore();
}

function drawSnail(ctx, b, t) {
  const stretch = b.eat ? 0 : Math.sin(t * 2.5 + b.id) * 0.8;
  // body
  ctx.fillStyle = '#ecd7b3';
  ctx.beginPath();
  ctx.moveTo(-9 - stretch, 0);
  ctx.quadraticCurveTo(-10 - stretch, -3, -4, -3.5);
  ctx.lineTo(6, -3.5);
  ctx.quadraticCurveTo(10 + stretch, -4, 10.5 + stretch, -9);
  ctx.quadraticCurveTo(13 + stretch, -9, 12.5 + stretch, -3);
  ctx.quadraticCurveTo(12 + stretch, 0, 8, 0);
  ctx.closePath();
  ctx.fill();
  inkStroke(ctx, 1);
  // eye stalks
  for (const [dx, len] of [[0, 6], [1.8, 5]]) {
    const sx = 11 + stretch + dx, sy = -8.5;
    const wob = Math.sin(t * 2 + b.id + dx) * 0.6;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 0.8 + wob, sy - len); inkStroke(ctx, 0.9);
    ctx.fillStyle = INK; blob(ctx, sx + 0.8 + wob, sy - len, 1.1, 1.1); ctx.fill();
  }
  ctx.fillStyle = C.cheek; blob(ctx, 11 + stretch, -5, 1.1, 0.7); ctx.fill();
  ctx.beginPath(); ctx.arc(12 + stretch, -4.8, 0.9, 0.2, Math.PI - 0.4); inkStroke(ctx, 0.5);
  // shell with spiral
  const sx = -1.5, sy = -9.5, r = 7.2;
  const sg = ctx.createRadialGradient(sx - 2, sy - 3, 1, sx, sy, r);
  sg.addColorStop(0, '#e6b27a');
  sg.addColorStop(1, '#b97a45');
  ctx.fillStyle = sg;
  blob(ctx, sx, sy, r, r * 0.95); ctx.fill();
  inkStroke(ctx, 1);
  ctx.beginPath();
  for (let a = 0; a < Math.PI * 4.2; a += 0.2) {
    const rr = r * (1 - a / (Math.PI * 4.6));
    const x = sx + Math.cos(a + 1.2) * rr * 0.92, y = sy + Math.sin(a + 1.2) * rr * 0.88;
    a === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  inkStroke(ctx, 0.8, 'rgba(90,52,30,0.8)');
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  blob(ctx, sx - 3, sy - 4, 1.8, 1, -0.6); ctx.fill();
}

function drawFirefly(ctx, b, t, night) {
  const flap = Math.sin(t * 34 + b.id) * 0.6;
  ctx.fillStyle = 'rgba(245,250,255,0.6)';
  blob(ctx, -0.5, -3.6, 3.6, 1.5, -0.4 + flap); ctx.fill(); inkStroke(ctx, 0.4, 'rgba(58,42,34,0.35)');
  blob(ctx, 1, -3.8, 3.2, 1.3, -0.9 - flap); ctx.fill(); inkStroke(ctx, 0.4, 'rgba(58,42,34,0.35)');
  ctx.fillStyle = '#6b5440';
  blob(ctx, 0.5, 0, 3.4, 2.2); ctx.fill(); inkStroke(ctx, 0.8);
  const pulse = night ? 0.6 + 0.4 * Math.sin(t * 3 + b.id * 1.3) : 0;
  ctx.fillStyle = night ? lerpColor('#e8cf7a', '#fff3a6', pulse) : '#e3cf8e';
  blob(ctx, -3.6, 0.6, 2.6, 2.1); ctx.fill(); inkStroke(ctx, 0.8);
  ctx.fillStyle = '#3a2a22';
  blob(ctx, 4.2, -0.6, 2, 1.9); ctx.fill();
  ctx.fillStyle = '#fffaf0'; blob(ctx, 4.9, -1.1, 0.7, 0.7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(5, -2.2); ctx.quadraticCurveTo(6.5, -5, 8, -4.5); inkStroke(ctx, 0.5);
}

function drawCritter(ctx, b, t, night) {
  ctx.save();
  ctx.translate(b.x, b.y + (b.k === 'nibbler' || b.k === 'snail' ? 2 : 0));
  const sc = b.k === 'firefly' ? 1.25 : 1.15;
  ctx.scale(b.dir < 0 ? -sc : sc, sc);
  if (b.k === 'nibbler') drawNibbler(ctx, b, t);
  else if (b.k === 'hunter') drawBeetle(ctx, b, t);
  else if (b.k === 'snail') drawSnail(ctx, b, t);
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
  // glass body edges
  jarPath(ctx, GLASS / 2);
  ctx.lineWidth = GLASS;
  ctx.strokeStyle = 'rgba(214,238,230,0.28)';
  ctx.stroke();
  jarPath(ctx, GLASS);
  inkStroke(ctx, 1.6, 'rgba(58,42,34,0.7)');
  jarPath(ctx, 0);
  inkStroke(ctx, 0.9, 'rgba(58,42,34,0.28)');
  // thick base
  ctx.fillStyle = 'rgba(200,230,218,0.35)';
  roundRect(ctx, 10, H - 2, W - 20, GLASS - 1, 4);
  ctx.fill();
  // highlights
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-2, 70); ctx.quadraticCurveTo(-3, 200, -2, 300); ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-2, 318); ctx.lineTo(-2, 340); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(W + 2, 90); ctx.lineTo(W + 2, 190); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(14, 14); ctx.quadraticCurveTo(30, -2, 56, -4); ctx.stroke();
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
  // lip of the neck
  const nl = (W - NECKW) / 2;
  ctx.fillStyle = 'rgba(214,238,230,0.5)';
  roundRect(ctx, nl - GLASS - 4, -NECK - GLASS - 4, NECKW + GLASS * 2 + 8, 9, 4.5);
  ctx.fill();
  inkStroke(ctx, 1.2, 'rgba(58,42,34,0.6)');
  // cork
  const cg = ctx.createLinearGradient(0, -NECK - CORK - 6, 0, -NECK + 4);
  cg.addColorStop(0, '#e2b789');
  cg.addColorStop(1, C.corkDark);
  ctx.fillStyle = cg;
  roundRect(ctx, nl - 2, -NECK - CORK - 4, NECKW + 4, CORK + 2, 7);
  ctx.fill();
  inkStroke(ctx, 1.3);
  ctx.fillStyle = '#ecc69a';
  roundRect(ctx, nl + 2, -NECK - CORK - 3, NECKW - 4, 5, 3);
  ctx.fill();
  const rr = rng(3);
  ctx.fillStyle = 'rgba(110,70,35,0.45)';
  for (let i = 0; i < 40; i++) { blob(ctx, nl + 4 + rr() * (NECKW - 8), -NECK - CORK + 4 + rr() * (CORK - 8), 0.6 + rr(), 0.5 + rr() * 0.6); ctx.fill(); }
  // twine + bow + tag
  const ty = -NECK * 0.45;
  for (const dy of [-1.6, 1.6]) {
    ctx.beginPath(); ctx.moveTo(nl - GLASS, ty + dy); ctx.quadraticCurveTo(W / 2, ty + dy + 3, W - nl + GLASS, ty + dy);
    inkStroke(ctx, 2.4, INK); inkStroke(ctx, 1.4, C.twine);
  }
  const bx = W - nl + GLASS - 6, by = ty;
  ctx.fillStyle = C.twine;
  for (const sgn of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(bx + sgn * 5, by - 2, 5, 2.6, sgn * 0.4, 0, Math.PI * 2); inkStroke(ctx, 2.6, INK); inkStroke(ctx, 1.4, C.twine);
  }
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + 4, by + 10, bx + 10, by + 18); inkStroke(ctx, 1.1);
  // paper tag
  const swing = Math.sin(t * 0.8) * 0.04;
  ctx.save();
  ctx.translate(bx + 10, by + 18);
  ctx.rotate(0.22 + swing);
  ctx.fillStyle = C.paper;
  ctx.beginPath();
  ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.lineTo(10, 6); ctx.lineTo(10, 28); ctx.lineTo(-10, 28); ctx.lineTo(-10, 6); ctx.closePath();
  ctx.fill();
  inkStroke(ctx, 1);
  ctx.beginPath(); ctx.arc(0, 4.5, 1.6, 0, Math.PI * 2); inkStroke(ctx, 0.8);
  ctx.fillStyle = INK;
  ctx.font = 'italic 7.5px Georgia, "Palatino Linotype", serif';
  ctx.textAlign = 'center';
  ctx.fillText('No.', 0, 15.5);
  ctx.font = 'italic 9px Georgia, "Palatino Linotype", serif';
  ctx.fillText(String(Math.min(99, Math.floor(s.time / DAY_LEN) + 1)), 0, 25);
  ctx.restore();
}

// ---------- main draw ----------
const motes = Array.from({ length: 22 }, (_, i) => ({ x: hash(i * 3), y: hash(i * 5 + 1), p: hash(i * 7 + 2) * 6 }));

export function draw(ctx, s, view, dt, now) {
  if (!cache || cache.key !== view.key + ':' + view.dpr) buildCache(view);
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
  drawLitter(ctx, s);

  // plants: tall bells behind, mushrooms, then moss in front
  const glows = [];
  for (const p of s.plants) if (p.k === 'flower') { const g = drawGlowbell(ctx, p, t, night); if (p.bloom) glows.push([g.x, g.y, 26, hexRgb(g.col), 0.55]); }
  for (const p of s.plants) if (p.k === 'mushroom') { const g = drawMushroom(ctx, p, night); glows.push([g.x, g.y, 16, '150,235,215', 0.35]); }
  for (const p of s.plants) if (p.k === 'grass') drawMoss(ctx, p, t);
  for (const b of s.bugs) drawCritter(ctx, b, t, night > 0.5);
  for (const p of fx) drawFx(ctx, p);

  // night falls: multiply the jar interior toward dusk blue
  if (night > 0.01 || L < 0.95) {
    ctx.globalCompositeOperation = 'multiply';
    const dusk = L < 0.5 ? lerpColor('#ffffff', '#666da0', night) : lerpColor('#ffffff', '#f6dcc0', clamp((0.95 - L) * 2, 0, 1));
    ctx.fillStyle = dusk;
    ctx.fillRect(-20, -NECK - 20, W + 40, H + NECK + 40);
    ctx.globalCompositeOperation = 'source-over';
  }
  // glows (additive)
  if (night > 0.05) {
    ctx.globalCompositeOperation = 'screen';
    for (const [x, y, r, rgb, a] of glows) glow(ctx, x, y, r, rgb, a * night);
    for (const b of s.bugs) {
      if (b.k !== 'firefly') continue;
      const pulse = 0.6 + 0.4 * Math.sin(t * 3 + b.id * 1.3);
      const lx = b.x - (b.dir < 0 ? -1 : 1) * 4.5;
      glow(ctx, lx, b.y + 0.7, 30 + pulse * 10, '255,214,110', 0.55 * pulse * night);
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
    bg.addColorStop(0, `rgba(255,236,190,${0.32 * (L - 0.15)})`);
    bg.addColorStop(1, 'rgba(255,236,190,0)');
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
  // vignette
  const vg = ctx.createRadialGradient(cssW / 2, cssH * 0.45, Math.min(cssW, cssH) * 0.35, cssW / 2, cssH * 0.45, Math.max(cssW, cssH) * 0.75);
  vg.addColorStop(0, 'rgba(40,24,16,0)');
  vg.addColorStop(1, `rgba(40,24,16,${0.32 + night * 0.2})`);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, cssW, cssH);
  // paper grain over everything
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = ctx.createPattern(cache.grain, 'repeat');
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.globalCompositeOperation = 'source-over';
}

function hexRgb(h) {
  const [r, g, b] = hex(h);
  return `${r},${g},${b}`;
}

// ---------- toolbar icons (same art as the game) ----------
export function drawIcon(canvas, kind, locked) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = 40;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, size, size);
  const t = 1.3;
  g.save();
  if (kind === 'water') {
    wateringCan(g);
  } else if (kind === 'grass' || kind === 'flower') {
    const p = { id: kind === 'grass' ? 11 : 4, k: kind, x: 0, size: kind === 'grass' ? 0.45 : 0.15, hp: 1, bloom: true, hue: 0 };
    const h = plantHeight(p) + 14;
    const sc = Math.min(1.4, (size - 4) / h);
    g.translate(size / 2 - (kind === 'flower' ? 3 : 0), size - 3);
    g.scale(sc, sc);
    g.translate(0, -SOIL_Y);
    if (kind === 'grass') drawMoss(g, p, t); else drawGlowbell(g, p, t, 0);
  } else {
    const b = { id: 5, k: kind, x: 0, y: 0, dir: 1, eat: 1 };
    const sc = { nibbler: 2.2, hunter: 2.1, snail: 1.55, firefly: 2.6 }[kind];
    g.translate(size / 2 - (kind === 'snail' ? 2 : 1), size / 2 + (kind === 'firefly' ? 2 : 9));
    g.scale(sc, sc);
    if (kind === 'nibbler') drawNibbler(g, b, t);
    else if (kind === 'hunter') drawBeetle(g, { ...b, y: SOIL_Y }, t);
    else if (kind === 'snail') drawSnail(g, b, t);
    else drawFirefly(g, b, t, true);
  }
  g.restore();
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
