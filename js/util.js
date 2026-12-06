'use strict';
// ── small helpers ─────────────────────────────────────────────
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

// Seeded 2D value noise, summed in octaves.
function makeNoise(rng) {
  const P = 256, g = new Float32Array(P * P);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  const at = (x, y) => g[((y & 255) * P) + (x & 255)];
  const sm = t => t * t * (3 - 2 * t);
  function v(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
    return lerp(lerp(at(xi, yi), at(xi + 1, yi), xf), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), xf), yf);
  }
  return (x, y, oct = 3) => {
    let s = 0, a = 1, f = 1, n = 0;
    for (let o = 0; o < oct; o++) { s += v(x * f, y * f) * a; n += a; a *= 0.5; f *= 2; }
    return s / n;
  };
}

// Binary heap for A*
class Heap {
  constructor() { this.a = []; this.p = []; }
  get size() { return this.a.length; }
  push(v, pr) {
    const a = this.a, p = this.p; a.push(v); p.push(pr);
    let i = a.length - 1;
    while (i > 0) {
      const j = (i - 1) >> 1; if (p[j] <= pr) break;
      a[i] = a[j]; p[i] = p[j]; i = j;
    }
    a[i] = v; p[i] = pr;
  }
  pop() {
    const a = this.a, p = this.p, top = a[0], lv = a.pop(), lp = p.pop();
    if (a.length) {
      let i = 0; const n = a.length;
      for (;;) {
        let l = 2 * i + 1, r = l + 1, m = i, mp = lp;
        if (l < n && p[l] < mp) { m = l; mp = p[l]; }
        if (r < n && p[r] < mp) { m = r; mp = p[r]; }
        if (m === i) break;
        a[i] = a[m]; p[i] = p[m]; i = m;
      }
      a[i] = lv; p[i] = lp;
    }
    return top;
  }
}

const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/**
 * A* on the tile grid.
 * cost(x,y) -> movement cost multiplier (Infinity = blocked)
 * Returns list of [x,y] (excluding start). If goal unreachable, path to closest reached tile.
 */
function aStar(N, sx, sy, gx, gy, cost, maxIter = 6000) {
  const total = N * N, start = sy * N + sx, goal = gy * N + gx;
  if (start === goal) return [];
  const gS = new Float32Array(total).fill(Infinity), from = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total), open = new Heap();
  const h = i => { const x = i % N, y = (i / N) | 0, dx = Math.abs(x - gx), dy = Math.abs(y - gy); return (dx + dy) + (1.4142 - 2) * Math.min(dx, dy); };
  gS[start] = 0; open.push(start, h(start));
  let best = start, bestH = h(start), it = 0;
  while (open.size && it++ < maxIter) {
    const cur = open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goal) { best = cur; break; }
    const cx = cur % N, cy = (cur / N) | 0;
    const ch = h(cur); if (ch < bestH) { bestH = ch; best = cur; }
    for (let d = 0; d < 8; d++) {
      const nx = cx + DIRS8[d][0], ny = cy + DIRS8[d][1];
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const ni = ny * N + nx; if (closed[ni]) continue;
      const c = ni === goal ? Math.min(cost(nx, ny), 1e6) : cost(nx, ny);
      if (c === Infinity) continue;
      if (d >= 4 && (cost(cx + DIRS8[d][0], cy) === Infinity || cost(cx, cy + DIRS8[d][1]) === Infinity)) continue;
      const ng = gS[cur] + c * (d >= 4 ? 1.4142 : 1);
      if (ng < gS[ni]) { gS[ni] = ng; from[ni] = cur; open.push(ni, ng + h(ni)); }
    }
  }
  const out = [];
  let i = best;
  while (i !== start && i !== -1) { out.push([i % N, (i / N) | 0]); i = from[i]; }
  out.reverse();
  return out;
}

function fmtTime(s) {
  s = Math.max(0, Math.floor(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function shade(hex, f) { // f in -1..1
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const store = {
  get(k, d) { try { const v = localStorage.getItem('kilnblood:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('kilnblood:' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
};
