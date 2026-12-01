// ART DIRECTION (applies to everything painted with this toolkit)
//  - One key light: the window, upper left, warm (#ffe9c4). Shadows are cool violet, never black.
//  - Ink is sepia tinted toward each material; edges facing the light are lost, shadow edges found.
//  - Hard edges where the eye should go (jar, critters), soft wet-in-wet edges in the distance.
//  - Limited palette per area, colour temperature does the modelling, small storytelling details.
//
// Watercolour toolkit: layered translucent washes with ragged edges, pigment pooling,
// granulation, lifted highlights and "lost and found" ink lines.
// Sprites are painted once into offscreen canvases (per screen size) and reused every frame.
// No ctx.filter is used, so it renders the same in Safari / iOS WebViews.

export const INK = '#3a2a22';

export function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hex(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
export function rgba(h, a) {
  const [r, g, b] = hex(h);
  return `rgba(${r},${g},${b},${a})`;
}
export function shade(h, k) {
  // k < 0 darkens toward a warm umber, k > 0 lightens toward paper
  const [r, g, b] = hex(h);
  const t = k < 0 ? [74, 46, 34] : [250, 244, 230];
  const a = Math.abs(k);
  return `#${[r + (t[0] - r) * a, g + (t[1] - g) * a, b + (t[2] - b) * a].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

// ---------- geometry ----------
export function sampleQuad(p0, c, p1, n = 8) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    out.push([
      (1 - u) * (1 - u) * p0[0] + 2 * (1 - u) * u * c[0] + u * u * p1[0],
      (1 - u) * (1 - u) * p0[1] + 2 * (1 - u) * u * c[1] + u * u * p1[1],
    ]);
  }
  return out;
}

export function ellipsePoly(cx, cy, rx, ry, n = 28) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}

export function leafPoly(len, wid, n = 10) {
  const a = sampleQuad([0, 0], [len * 0.45, -wid * 1.25], [len, 0], n);
  const b = sampleQuad([len, 0], [len * 0.45, wid * 1.25], [0, 0], n);
  return a.concat(b.slice(1, -1));
}

// Subdivide and push each vertex in/out a little: the ragged edge of a wet wash.
export function wobble(pts, amt, r) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    for (let k = 0; k < 2; k++) {
      const u = k / 2;
      out.push([
        p[0] + (q[0] - p[0]) * u + (r() - 0.5) * amt,
        p[1] + (q[1] - p[1]) * u + (r() - 0.5) * amt,
      ]);
    }
  }
  return out;
}

export function polyPath(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    g.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  g.closePath();
}

// ---------- brushes ----------
// A watercolour wash: several translucent ragged layers (darker where they overlap),
// pigment pooled at the edges, granulation specks and a lifted highlight.
export function wash(g, pts, color, o = {}) {
  const r = rng(o.seed ?? 1);
  const layers = o.layers ?? 5;
  const alpha = o.alpha ?? 0.28;
  const jit = o.jitter ?? 1.2;
  for (let i = 0; i < layers; i++) {
    g.fillStyle = rgba(color, alpha * (i === 0 ? 1.4 : 1));
    polyPath(g, wobble(pts, jit * (0.6 + i * 0.35), r));
    g.fill();
  }
  g.save();
  polyPath(g, pts);
  g.clip();
  // granulation
  const [x0, y0, x1, y1] = bounds(pts);
  const gran = o.granulate ?? 0.4;
  const n = Math.floor((x1 - x0) * (y1 - y0) * 0.35 * gran);
  for (let i = 0; i < n; i++) {
    g.fillStyle = rgba(shade(color, -0.35), 0.18 + r() * 0.2);
    g.fillRect(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), 0.35 + r() * 0.5, 0.35 + r() * 0.5);
  }
  // lifted highlight (paper showing through)
  if (o.lift) {
    const [lx, ly, lrx, lry] = o.lift;
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 3; i++) {
      g.fillStyle = `rgba(0,0,0,${0.22 + i * 0.08})`;
      polyPath(g, wobble(ellipsePoly(lx, ly, lrx * (1 - i * 0.25), lry * (1 - i * 0.25), 14), 0.8, r));
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }
  // shadow side
  if (o.shadow) {
    const [sx, sy, srx, sry] = o.shadow;
    g.fillStyle = rgba(shade(color, -0.3), 0.3);
    polyPath(g, wobble(ellipsePoly(sx, sy, srx, sry, 16), 1.5, r));
    g.fill();
  }
  g.restore();
  // pigment pooling at the edge
  g.lineJoin = 'round';
  for (let i = 0; i < 2; i++) {
    g.strokeStyle = rgba(shade(color, -0.4), 0.28 - i * 0.1);
    g.lineWidth = 0.7 + i * 0.6;
    polyPath(g, wobble(pts, jit * 0.5, r));
    g.stroke();
  }
}

function bounds(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x; if (y < y0) y0 = y;
    if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

// Ink line that thickens, thins and breaks: an illustrator's "lost and found" edge.
export function inkLine(g, pts, o = {}) {
  const r = rng(o.seed ?? 3);
  const closed = o.closed ?? true;
  const w = o.width ?? 1;
  const n = closed ? pts.length : pts.length - 1;
  const lose = o.lose ?? 0.18;
  g.lineCap = 'round';
  g.strokeStyle = o.color ?? INK;
  let phase = r() * 10;
  // Light comes from the upper left: edges facing it thin out or vanish, shadow edges get heavier.
  let cx = 0, cy = 0;
  for (const [x, y] of pts) { cx += x; cy += y; }
  cx /= pts.length; cy /= pts.length;
  const useLight = o.light ?? closed;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    let s = Math.sin(phase + i * 0.45) * 0.5 + 0.5;
    phase += (r() - 0.5) * 0.4;
    let k = 1;
    if (useLight) {
      let nx = (p[0] + q[0]) / 2 - cx, ny = (p[1] + q[1]) / 2 - cy;
      const nl = Math.hypot(nx, ny) || 1;
      const facing = (nx / nl) * -0.6 + (ny / nl) * -0.8; // 1 = faces the light
      k = 1.1 - facing * 0.55;
      if (facing > 0.55) s *= 0.6;
    }
    if (s < lose) continue; // lost edge
    g.lineWidth = w * k * (0.45 + s * 0.85);
    g.globalAlpha = (o.alpha ?? 0.9) * (0.55 + s * 0.45);
    g.beginPath();
    g.moveTo(p[0], p[1]);
    g.lineTo(q[0], q[1]);
    g.stroke();
  }
  g.globalAlpha = 1;
}

// Dry brush: a broken stroke of thin parallel hairs (used for highlights and veins).
export function dryBrush(g, pts, color, o = {}) {
  const r = rng(o.seed ?? 5);
  const hairs = o.hairs ?? 5;
  const spread = o.spread ?? 1.6;
  g.lineCap = 'round';
  for (let h = 0; h < hairs; h++) {
    const off = (h / Math.max(1, hairs - 1) - 0.5) * spread;
    g.strokeStyle = rgba(color, (o.alpha ?? 0.6) * (0.5 + r() * 0.5));
    g.lineWidth = o.width ?? 0.5;
    g.beginPath();
    let drawing = false;
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      const gap = r() < (o.gaps ?? 0.15);
      if (gap) { drawing = false; continue; }
      if (!drawing) { g.moveTo(x + off, y + off * 0.3); drawing = true; }
      else g.lineTo(x + off, y + off * 0.3);
    }
    g.stroke();
  }
}

// ---------- sprites ----------
// A sprite is painted in "world units" at a given pixel density, with an anchor point.
export function makeSprite(wU, hU, ax, ay, density, paintFn) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(wU * density));
  c.height = Math.max(1, Math.ceil(hU * density));
  const g = c.getContext('2d');
  g.setTransform(density, 0, 0, density, ax * density, ay * density);
  paintFn(g);
  return { c, w: wU, h: hU, ax, ay };
}

export function drawSprite(ctx, sp, x, y, rot = 0, sx = 1, sy = 1) {
  if (!rot && sx === 1 && sy === 1) {
    ctx.drawImage(sp.c, x - sp.ax, y - sp.ay, sp.w, sp.h);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(sx, sy);
  ctx.drawImage(sp.c, -sp.ax, -sp.ay, sp.w, sp.h);
  ctx.restore();
}

// Cheap blur without ctx.filter: stack offset copies at low alpha.
export function softCopy(src, radius, steps = 10) {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext('2d');
  g.globalAlpha = 1 / steps * 1.6;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    g.drawImage(src, Math.cos(a) * radius, Math.sin(a) * radius);
  }
  return c;
}

export function rectPoly(x, y, w, h, n = 6) {
  const pts = [];
  const edge = (ax, ay, bx, by) => { for (let i = 0; i < n; i++) pts.push([ax + (bx - ax) * (i / n), ay + (by - ay) * (i / n)]); };
  edge(x, y, x + w, y); edge(x + w, y, x + w, y + h); edge(x + w, y + h, x, y + h); edge(x, y + h, x, y);
  return pts;
}

export function rotatePoly(pts, cx, cy, ang, ox = 0, oy = 0) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return pts.map(([x, y]) => [ox + cx + (x - cx) * c - (y - cy) * s, oy + cy + (x - cx) * s + (y - cy) * c]);
}

// Big soft wash for skies and walls: no granulation, wide wobble.
export function bigWash(g, pts, color, alpha, seed, jitter = 14, layers = 4) {
  const r = rng(seed);
  for (let i = 0; i < layers; i++) {
    g.fillStyle = rgba(color, alpha);
    polyPath(g, wobble(pts, jitter * (0.6 + i * 0.3), r));
    g.fill();
  }
}
