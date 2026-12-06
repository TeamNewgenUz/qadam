// Logotipni (PNG, alfa kanalli) rang bo'yicha qatlamlarga ajratib, konturlarini izlaydi (marching squares).
export const S = 0.01; // 1 piksel = 0.01 birlik

function classify(d, W, H) {
  const cls = new Uint8Array(W * H), al = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], a = d[i * 4 + 3];
    al[i] = a / 255; if (a < 12) continue;
    const lum = 0.3 * r + 0.59 * g + 0.11 * b, gr = g - r;
    let c = gr > 85 ? 2 : (lum > 150 && gr > 30) ? 3 : (gr >= 36 && lum >= 85) ? 4 : 1;
    if (c === 1) { // pin konturi va asos konturi bir-biriga tegib turadi: ajratamiz
      const x = i % W, y = (i / W) | 0;
      if (x < 575 && y >= 478) c = 5;        // asos konturi: pastki qism (pin uchi bilan qo'shilib ketadi)
      if (x < 575 && (y < 478 || Math.abs(x - 437) < 0.71 * (528 - y) + 5)) c = c === 5 ? 6 : 1; // 6 = ikkalasiga
    }
    cls[i] = c;
  }
  return { cls, al };
}
function field(cls, al, c, W, H) {
  const f = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) f[i] = c.includes(cls[i]) ? al[i] : 0;
  const t = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; t[i] = (f[i - (x > 0 ? 1 : 0)] + 2 * f[i] + f[i + (x < W - 1 ? 1 : 0)]) / 4; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; f[i] = (t[i - (y > 0 ? W : 0)] + 2 * t[i] + t[i + (y < H - 1 ? W : 0)]) / 4; }
  return f;
}
function march(f, W, H, thr) {
  const next = new Map(), pos = new Map();
  const T = (x, y) => (y * W + x) * 2, L = (x, y) => (y * W + x) * 2 + 1;
  const P = (id, x, y, horiz, va, vb) => { if (!pos.has(id)) { const t = (thr - va) / (vb - va); pos.set(id, horiz ? [x + t, y] : [x, y + t]); } return id; };
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const va = f[y * W + x], vb = f[y * W + x + 1], vc = f[(y + 1) * W + x + 1], vd = f[(y + 1) * W + x];
    const a = va >= thr, b = vb >= thr, c = vc >= thr, d = vd >= thr;
    const idx = (a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | d;
    if (idx === 0 || idx === 15) continue;
    const t = () => P(T(x, y), x, y, true, va, vb), bo = () => P(T(x, y + 1), x, y + 1, true, vd, vc),
      l = () => P(L(x, y), x, y, false, va, vd), r = () => P(L(x + 1, y), x + 1, y, false, vb, vc);
    const seg = (s, e) => next.set(s(), e());
    switch (idx) {
      case 8: seg(t, l); break; case 4: seg(r, t); break; case 2: seg(bo, r); break; case 1: seg(l, bo); break;
      case 12: seg(r, l); break; case 3: seg(l, r); break; case 9: seg(t, bo); break; case 6: seg(bo, t); break;
      case 14: seg(bo, l); break; case 7: seg(l, t); break; case 11: seg(t, r); break; case 13: seg(r, bo); break;
      case 10: if ((va + vb + vc + vd) / 4 >= thr) { seg(t, r); seg(bo, l); } else { seg(t, l); seg(bo, r); } break;
      case 5: if ((va + vb + vc + vd) / 4 >= thr) { seg(l, t); seg(r, bo); } else { seg(r, t); seg(l, bo); } break;
    }
  }
  const seen = new Set(), loops = [];
  for (const s of next.keys()) {
    if (seen.has(s)) continue; const pts = []; let k = s;
    while (!seen.has(k) && next.has(k)) { seen.add(k); pts.push(pos.get(k)); k = next.get(k); }
    if (k === s && pts.length > 3) loops.push(pts);
  }
  return loops;
}
const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
function dp(p, i, j, eps, keep) {
  let md = 0, mi = -1; const [x1, y1] = p[i], [x2, y2] = p[j], dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1e-9;
  for (let k = i + 1; k < j; k++) { const dd = Math.abs((p[k][0] - x1) * dy - (p[k][1] - y1) * dx) / len; if (dd > md) { md = dd; mi = k; } }
  if (md > eps) { keep[mi] = 1; dp(p, i, mi, eps, keep); dp(p, mi, j, eps, keep); }
}
function simplify(p, eps) {
  let far = 0, fd = 0; for (let i = 1; i < p.length; i++) { const dd = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (dd > fd) { fd = dd; far = i; } }
  const keep = new Uint8Array(p.length); keep[0] = 1; keep[far] = 1;
  dp(p, 0, far, eps, keep); const q = p.concat([p[0]]); const keep2 = new Uint8Array(q.length); dp(q, far, q.length - 1, eps, keep2);
  const out = []; for (let i = 0; i < p.length; i++) if (keep[i] || (i > far && keep2[i])) out.push(p[i]); return out;
}
function chaikin(p, iters) {
  for (let it = 0; it < iters; it++) {
    const n = p.length, out = [];
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
      const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
      const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / ((Math.hypot(...v1) * Math.hypot(...v2)) || 1);
      if (cos < 0.6) out.push(b); // o'tkir burchak (harf burchagi) saqlanadi
      else { out.push([b[0] + (a[0] - b[0]) * 0.25, b[1] + (a[1] - b[1]) * 0.25], [b[0] + (c[0] - b[0]) * 0.25, b[1] + (c[1] - b[1]) * 0.25]); }
    }
    p = out;
  }
  return p;
}
function inside(pt, poly) {
  let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
  } return c;
}
function components(loops, minArea) {
  loops = loops.map((p) => chaikin(simplify(p, 0.3), 2)).filter((p) => p.length > 3 && Math.abs(area(p)) > minArea);
  if (!loops.length) return [];
  const info = loops.map((p) => ({ p, a: area(p) }));
  const big = info.reduce((m, o) => Math.abs(o.a) > Math.abs(m.a) ? o : m, info[0]); const sg = Math.sign(big.a);
  const outers = info.filter((o) => Math.sign(o.a) === sg).map((o) => ({ outer: o.p, holes: [], area: Math.abs(o.a) }));
  for (const h of info.filter((o) => Math.sign(o.a) !== sg)) {
    let best = null; for (const o of outers) if (inside(h.p[0], o.outer) && (!best || o.area < best.area)) best = o;
    if (best) best.holes.push(h.p);
  }
  for (const o of outers) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, sx = 0, sy = 0;
    for (const [x, y] of o.outer) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); sx += x; sy += y; }
    o.bbox = [x0, y0, x1, y1]; o.cx = (x0 + x1) / 2; o.cy = (y0 + y1) / 2;
  }
  return outers;
}
export async function loadLogo(url) {
  const im = new Image(); im.src = url; await im.decode();
  const W = im.width, H = im.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const { cls, al } = classify(g.getImageData(0, 0, W, H).data, W, H);
  const out = { W, H };
  const names = { ink: [[1, 6], 0.4, 14], pin: [[2], 0.5, 30], base: [[3], 0.5, 30], dots: [[4], 0.5, 60], baseInk: [[5, 6], 0.4, 14] };
  for (const k in names) { const [cl, thr, minA] = names[k]; out[k] = components(march(field(cls, al, cl, W, H), W, H, thr), minA); }
  return out;
}
