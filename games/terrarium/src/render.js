// Canvas renderer. Everything is drawn procedurally: no image assets, tiny bundle.
import { W, H, SOIL_Y, NCOL, COLW, DAY_LEN, light, plantHeight } from './sim.js';

const GLASS = 14;  // glass thickness around the interior
const LID = 34;

export function layout(cssW, cssH) {
  const totalW = W + GLASS * 2;
  const totalH = H + GLASS + LID;
  const scale = Math.min(cssW / totalW, cssH / totalH) * 0.96;
  const ox = (cssW - totalW * scale) / 2 + GLASS * scale;
  const oy = (cssH - totalH * scale) / 2 + LID * scale;
  return { scale, ox, oy, cssW, cssH };
}

export function screenToWorld(view, sx, sy) {
  return { x: (sx - view.ox) / view.scale, y: (sy - view.oy) / view.scale };
}

const mix = (a, b, t) => a + (b - a) * t;
function rgb(c1, c2, t) {
  return `rgb(${Math.round(mix(c1[0], c2[0], t))},${Math.round(mix(c1[1], c2[1], t))},${Math.round(mix(c1[2], c2[2], t))})`;
}

// ---------- particles (visual only, never saved) ----------
const fx = [];
export function spawnFx(e) {
  if (fx.length > 300) return;
  switch (e.t) {
    case 'water':
      for (let i = 0; i < 18; i++) fx.push({ k: 'drop', x: e.x + (Math.random() - 0.5) * 30, y: 20 + Math.random() * 30, vy: 120 + Math.random() * 80, life: 3 });
      break;
    case 'drip':
      fx.push({ k: 'glassdrip', x: Math.random() < 0.5 ? 3 : W - 3, y: 10 + Math.random() * 120, vy: 18 + Math.random() * 20, life: 8 });
      break;
    case 'place': case 'born': case 'bloom': case 'mushroom':
      for (let i = 0; i < (e.t === 'born' ? 4 : 10); i++) {
        const a = Math.random() * Math.PI * 2;
        fx.push({ k: 'spark', x: e.x, y: (e.y ?? SOIL_Y) - 6, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 - 10, life: 0.8, c: e.t === 'bloom' ? '#ffd6f5' : '#e9ffd6' });
      }
      break;
    case 'pollinate':
      for (let i = 0; i < 6; i++) fx.push({ k: 'spark', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 30, vy: -Math.random() * 25, life: 1.2, c: '#fff6a0' });
      break;
    case 'eat':
      fx.push({ k: 'ring', x: e.x, y: e.y, r: 2, life: 0.4 });
      break;
  }
}

function stepFx(dt) {
  for (const p of fx) {
    p.life -= dt;
    if (p.k === 'drop') { p.y += p.vy * dt; if (p.y > SOIL_Y) p.life = 0; }
    else if (p.k === 'glassdrip') { p.y += p.vy * dt; if (p.y > SOIL_Y - 4) p.life = 0; }
    else if (p.k === 'spark') { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 20 * dt; }
    else if (p.k === 'ring') p.r += 40 * dt;
  }
  for (let i = fx.length - 1; i >= 0; i--) if (fx[i].life <= 0) fx.splice(i, 1);
}

// Static ambient motes so the jar feels alive even when nothing happens.
const motes = Array.from({ length: 24 }, (_, i) => ({ x: (i * 97) % W, y: 40 + ((i * 53) % 360), p: i * 1.7 }));

export function draw(ctx, s, view, dt, now) {
  stepFx(dt);
  const { scale, ox, oy, cssW, cssH } = view;
  const L = light(s);
  const t = now / 1000;

  // room background
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, 0, cssH);
  bg.addColorStop(0, rgb([22, 24, 40], [62, 74, 70], L));
  bg.addColorStop(1, rgb([12, 12, 20], [34, 38, 36], L));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cssW, cssH);

  ctx.setTransform(view.dpr * scale, 0, 0, view.dpr * scale, view.dpr * ox, view.dpr * oy);

  // table shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(W / 2, H + GLASS + 4, W * 0.62, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // interior clip
  ctx.save();
  roundRect(ctx, 0, 0, W, H, 26);
  ctx.clip();

  // air
  const sky = ctx.createLinearGradient(0, 0, 0, SOIL_Y);
  sky.addColorStop(0, rgb([10, 16, 36], [168, 214, 205], L));
  sky.addColorStop(1, rgb([18, 30, 44], [214, 238, 214], L));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, SOIL_Y);

  // humidity haze
  const haze = Math.min(0.35, s.humidity * 0.02);
  ctx.fillStyle = `rgba(230,240,245,${haze * (0.4 + L * 0.6)})`;
  ctx.fillRect(0, 0, W, SOIL_Y);

  // sun rays
  if (L > 0.2) {
    ctx.save();
    ctx.globalAlpha = (L - 0.2) * 0.25;
    ctx.fillStyle = '#fff7d0';
    const tod = (s.time % DAY_LEN) / DAY_LEN;
    const sx = mix(-60, W + 60, (tod - 0.2) / 0.6);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(sx + i * 40 - 20, -10);
      ctx.lineTo(sx + i * 40 + 20, -10);
      ctx.lineTo(sx + i * 40 - 60 + (W / 2 - sx) * 0.5, SOIL_Y);
      ctx.lineTo(sx + i * 40 - 140 + (W / 2 - sx) * 0.5, SOIL_Y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // motes / stars-of-dust
  for (const m of motes) {
    const y = m.y + Math.sin(t * 0.4 + m.p) * 6;
    const x = m.x + Math.cos(t * 0.3 + m.p) * 8;
    ctx.fillStyle = L > 0.3 ? 'rgba(255,255,240,0.35)' : 'rgba(170,200,255,0.18)';
    ctx.fillRect(x, y, 1.4, 1.4);
  }

  drawSoil(ctx, s, L);
  for (const p of s.plants) drawPlant(ctx, p, L, t);
  for (const b of s.bugs) drawBug(ctx, b, L, t);

  // night tint over everything except glow
  if (L < 0.6) {
    ctx.fillStyle = `rgba(8,12,40,${(0.6 - L) * 0.75})`;
    ctx.fillRect(0, 0, W, H);
  }
  for (const b of s.bugs) if (b.k === 'firefly') drawGlow(ctx, b, L, t);
  for (const p of s.plants) if (p.k === 'flower' && p.bloom && L < 0.4) drawBellGlow(ctx, p, L);

  for (const p of fx) drawFx(ctx, p);
  ctx.restore();

  drawGlass(ctx);
}

function drawSoil(ctx, s, L) {
  const g = ctx.createLinearGradient(0, SOIL_Y, 0, H);
  g.addColorStop(0, '#5a3d27');
  g.addColorStop(0.55, '#3c281b');
  g.addColorStop(0.56, '#6b6a66'); // pebble layer
  g.addColorStop(1, '#4a4946');
  ctx.fillStyle = g;
  ctx.fillRect(0, SOIL_Y, W, H - SOIL_Y);
  // pebbles
  ctx.fillStyle = 'rgba(160,160,150,0.5)';
  for (let i = 0; i < 40; i++) {
    const x = (i * 71) % W, y = SOIL_Y + 70 + ((i * 29) % 45);
    ctx.beginPath(); ctx.ellipse(x, y, 4 + (i % 3), 3, 0, 0, Math.PI * 2); ctx.fill();
  }
  // moisture darkens each column
  const wet = ctx.createLinearGradient(0, 0, W, 0);
  const dry = ctx.createLinearGradient(0, 0, W, 0);
  for (let i = 0; i < NCOL; i++) {
    const m = s.cols[i].m;
    const at = (i + 0.5) / NCOL;
    wet.addColorStop(at, `rgba(20,12,8,${m * 0.5})`);
    dry.addColorStop(at, `rgba(205,175,125,${Math.max(0, 0.12 - m) * 4})`);
  }
  ctx.fillStyle = wet;
  ctx.fillRect(0, SOIL_Y, W, 66);
  ctx.fillStyle = dry; // pale crust where soil is parched
  ctx.fillRect(0, SOIL_Y, W, 4);
  for (let i = 0; i < NCOL; i++) {
    const c = s.cols[i];
    // leaf litter
    if (c.d > 0.03) {
      const n = Math.min(6, Math.ceil(c.d * 4));
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = j % 2 ? '#8a5a2b' : '#6e4520';
        ctx.beginPath();
        ctx.ellipse(i * COLW + ((j * 3.7) % COLW), SOIL_Y - 1 - j * 0.6, 3, 1.4, j, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, SOIL_Y, W, 2);
}

function drawPlant(ctx, p, L, t) {
  const h = plantHeight(p);
  const sway = Math.sin(t * 1.3 + p.x * 0.1) * 1.5;
  const base = SOIL_Y;
  const wilt = 1 - p.hp;
  if (p.k === 'grass') {
    const blades = 3 + Math.floor(p.size * 3);
    for (let i = 0; i < blades; i++) {
      const off = (i - blades / 2) * 2;
      const bh = h * (0.6 + ((i * 37) % 10) / 25);
      ctx.strokeStyle = rgb([120, 150, 60], [60, 160, 70], Math.max(0, 1 - wilt * 1.5) * (0.6 + (i % 2) * 0.4));
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p.x + off, base);
      ctx.quadraticCurveTo(p.x + off + sway, base - bh * 0.6, p.x + off * 1.8 + sway * 2 + wilt * 6, base - bh);
      ctx.stroke();
    }
  } else if (p.k === 'flower') {
    const tipX = p.x + sway * 1.5 + wilt * 8, tipY = base - h;
    ctx.strokeStyle = '#3f8a4a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, base);
    ctx.quadraticCurveTo(p.x - 4, base - h * 0.5, tipX, tipY);
    ctx.stroke();
    ctx.fillStyle = '#4fa35a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(p.x + side * 8, base - h * 0.3, 10 * Math.min(1, p.size + 0.3), 3.4, side * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (p.bloom) {
      ctx.fillStyle = `hsl(${p.hue},75%,${L < 0.4 ? 78 : 70}%)`;
      ctx.beginPath();
      ctx.moveTo(tipX - 10, tipY + 2);
      ctx.quadraticCurveTo(tipX, tipY - 17, tipX + 10, tipY + 2);
      ctx.quadraticCurveTo(tipX + 5, tipY + 10, tipX, tipY + 6);
      ctx.quadraticCurveTo(tipX - 5, tipY + 10, tipX - 10, tipY + 2);
      ctx.fill();
      if (p.poll) { ctx.fillStyle = '#fff6a0'; ctx.fillRect(tipX - 1, tipY + 3, 2, 2); }
    } else {
      ctx.fillStyle = '#6fbf6a';
      ctx.beginPath(); ctx.ellipse(tipX, tipY, 4, 5.5, 0, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    const r = 4 + p.size * 6;
    ctx.fillStyle = '#e8dcc8';
    ctx.fillRect(p.x - 1.5, base - h, 3, h);
    ctx.fillStyle = L < 0.3 ? '#9fd8ff' : '#c25d3c';
    ctx.beginPath(); ctx.ellipse(p.x, base - h, r, r * 0.6, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(p.x - r * 0.4, base - h - r * 0.35, 1.5, 1.5);
    ctx.fillRect(p.x + r * 0.2, base - h - r * 0.25, 1.5, 1.5);
  }
}

function drawBug(ctx, b, L, t) {
  const wob = Math.sin(t * 12 + b.id) * (b.eat ? 0.3 : 0.8);
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.scale(b.dir < 0 ? -1.6 : 1.6, 1.6);
  if (b.k === 'nibbler') {
    ctx.fillStyle = '#9be36a';
    ctx.beginPath(); ctx.ellipse(0, -2, 3.4, 2.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4c7a2e';
    ctx.fillRect(2, -3 + wob * 0.3, 1.2, 1.2);
  } else if (b.k === 'hunter') {
    ctx.fillStyle = '#d83a2e';
    ctx.beginPath(); ctx.arc(0, -2, 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(3.6, -2, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-0.3, -6, 0.6, 8);
    for (const [x, y] of [[-2, -3], [1, -4], [-1, 0], [1.5, -0.5]]) { ctx.beginPath(); ctx.arc(x, y, 0.8, 0, Math.PI * 2); ctx.fill(); }
    if (b.y < SOIL_Y - 12) { // wings blur while flying
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(-2, -6 + wob, 4, 1.6, -0.4, 0, Math.PI * 2); ctx.fill();
    }
  } else if (b.k === 'snail') {
    ctx.fillStyle = '#d9c7a0';
    ctx.beginPath(); ctx.ellipse(1, -1.5, 7, 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(6, -6, 0.8, 4); ctx.fillRect(7.5, -5.5, 0.8, 3.5);
    ctx.fillStyle = '#9a6a3a';
    ctx.beginPath(); ctx.arc(-1, -5, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5e3d1d'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(-1, -5, 2.6, 0, Math.PI * 1.6); ctx.stroke();
  } else if (b.k === 'firefly') {
    ctx.fillStyle = '#3a3428';
    ctx.beginPath(); ctx.ellipse(0, 0, 2.8, 1.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = L < 0.3 ? '#fff38a' : '#c9b25a';
    ctx.beginPath(); ctx.arc(-2.4, 0.4, 1.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.ellipse(0, -2 + wob, 3, 1.2, 0.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawGlow(ctx, b, L, t) {
  if (L > 0.45) return;
  const pulse = 0.55 + 0.45 * Math.sin(t * 3 + b.id * 1.3);
  const r = 20 + pulse * 12;
  const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
  g.addColorStop(0, `rgba(255,245,140,${0.75 * pulse * (0.45 - L) / 0.45})`);
  g.addColorStop(1, 'rgba(255,245,140,0)');
  ctx.fillStyle = g;
  ctx.fillRect(b.x - r, b.y - r, r * 2, r * 2);
}

function drawBellGlow(ctx, p, L) {
  const x = p.x, y = SOIL_Y - plantHeight(p);
  const g = ctx.createRadialGradient(x, y, 0, x, y, 20);
  g.addColorStop(0, `hsla(${p.hue},90%,75%,${(0.4 - L) * 0.9})`);
  g.addColorStop(1, `hsla(${p.hue},90%,75%,0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - 20, y - 20, 40, 40);
}

function drawFx(ctx, p) {
  if (p.k === 'drop') {
    ctx.fillStyle = 'rgba(140,200,255,0.85)';
    ctx.fillRect(p.x, p.y, 1.6, 5);
  } else if (p.k === 'glassdrip') {
    ctx.fillStyle = 'rgba(200,230,255,0.6)';
    ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(p.x - 0.4, p.y - 10, 0.8, 10);
  } else if (p.k === 'spark') {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    ctx.fillStyle = p.c;
    ctx.fillRect(p.x, p.y, 2, 2);
    ctx.globalAlpha = 1;
  } else if (p.k === 'ring') {
    ctx.strokeStyle = `rgba(255,255,255,${p.life * 2})`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawGlass(ctx) {
  // walls
  ctx.lineWidth = GLASS;
  ctx.strokeStyle = 'rgba(200,230,235,0.16)';
  roundRect(ctx, -GLASS / 2, -GLASS / 2, W + GLASS, H + GLASS, 32);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(230,250,255,0.45)';
  roundRect(ctx, -GLASS, -GLASS, W + GLASS * 2, H + GLASS * 2, 38);
  ctx.stroke();
  // highlights
  const hl = ctx.createLinearGradient(0, 20, 0, 20 + H * 0.6);
  hl.addColorStop(0, 'rgba(255,255,255,0.13)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hl;
  roundRect(ctx, 12, 24, 7, H * 0.6, 3.5);
  ctx.fill();
  roundRect(ctx, W - 22, 40, 4, H * 0.3, 2);
  ctx.fill();
  // cork lid
  const lw = W * 0.86;
  const lx = (W - lw) / 2;
  const g = ctx.createLinearGradient(0, -LID - GLASS, 0, -GLASS + 4);
  g.addColorStop(0, '#c89c66');
  g.addColorStop(1, '#8e6a3f');
  ctx.fillStyle = g;
  roundRect(ctx, lx, -LID - 4, lw, LID - 4, 8);
  ctx.fill();
  ctx.fillStyle = 'rgba(70,45,20,0.35)';
  for (let i = 0; i < 26; i++) ctx.fillRect(lx + 8 + ((i * 47) % (lw - 16)), -LID + 2 + ((i * 13) % 20), 2, 2);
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
