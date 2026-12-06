'use strict';
// ── procedural, point-symmetric battlefield ───────────────────
function generateMap({ size = 48, seed = 1, biome = 'verdant' }) {
  const N = size, rng = mulberry32(seed * 7919 + 13), noise = makeNoise(rng);
  const B = BIOMES[biome] || BIOMES.verdant, w = B.w;
  const terr = new Uint8Array(N * N);
  const idx = (x, y) => y * N + x;
  const inb = (x, y) => x >= 0 && y >= 0 && x < N && y < N;

  // noise layers
  const L = { f: [], s: [], h: [], c: [], n: [] };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    L.f.push(noise(x * 0.11, y * 0.11, 3));
    L.s.push(noise(x * 0.08 + 40, y * 0.08 + 40, 3));
    L.h.push(noise(x * 0.09 + 90, y * 0.09 + 90, 3));
    L.c.push(noise(x * 0.17 + 140, y * 0.17 + 140, 2));
    L.n.push(noise(x * 0.06 + 190, y * 0.06 + 190, 3));
  }
  const q = (arr, frac) => { if (frac <= 0) return Infinity; const s = arr.slice().sort((a, b) => b - a); return s[Math.min(s.length - 1, Math.floor(s.length * frac))]; };
  const th = { f: q(L.f, w.forest), s: q(L.s, w.swamp), h: q(L.h, w.hill), c: q(L.c, w.crag), n: q(L.n, w.snow) };
  for (let i = 0; i < N * N; i++) {
    let t = T.GRASS;
    if (L.c[i] > th.c) t = T.CRAG;
    else if (L.h[i] > th.h) t = T.HILL;
    else if (L.f[i] > th.f) t = T.FOREST;
    else if (L.s[i] > th.s) t = T.SWAMP;
    else if (L.n[i] > th.n) t = T.SNOW;
    terr[i] = t;
  }
  if (biome === 'mire') for (let i = 0; i < N * N; i++) if (L.s[i] > q(L.s, 0.05)) terr[i] = T.WATER;

  // river on the anti-diagonal
  const phase = rng() * 6.28;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = (x + y) - (N - 1), t = x - y;
    const m = Math.sin(t * 0.16 + phase) * 2.4;
    if (Math.abs(d - m) < 1.35) terr[idx(x, y)] = T.WATER;
  }
  // bridges: 2-wide staircases across the river
  const crossings = [0, Math.round(N * 0.4), -Math.round(N * 0.4)];
  for (const t0 of crossings) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = x - y, d = (x + y) - (N - 1);
    if ((t === t0 || t === t0 + 1) && Math.abs(d) <= 7 && terr[idx(x, y)] === T.WATER) terr[idx(x, y)] = T.BRIDGE;
  }

  // mirror the near half onto the far half (point symmetry)
  const mirror = () => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const s = x + y;
      if (s > N - 1 || (s === N - 1 && x > y)) terr[idx(x, y)] = terr[idx(N - 1 - x, N - 1 - y)];
    }
  };
  mirror();

  const M = 6;
  const kilns = [{ x: M, y: M }, { x: N - 1 - M, y: N - 1 - M }];
  const mp = (x, y) => ({ x: N - 1 - x, y: N - 1 - y });
  const mirrorRect = (x, y, w2) => ({ x: N - 1 - (x + w2 - 1), y: N - 1 - (y + w2 - 1) });

  const setT = (x, y, t) => { if (inb(x, y)) { terr[idx(x, y)] = t; const m = mp(x, y); terr[idx(m.x, m.y)] = t; } };
  const clearDisc = (cx, cy, r, keepRoad) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if (!inb(x, y) || dist(x, y, cx, cy) > r) continue;
      const t = terr[idx(x, y)];
      if (keepRoad && (t === T.ROAD || t === T.BRIDGE)) continue;
      if (t !== T.GRASS) setT(x, y, T.GRASS);
    }
  };

  // structures for player 0's half; mirrored for player 1
  const k = kilns[0];
  clearDisc(k.x, k.y, 5.2);
  const f = s => Math.round(N * s);
  const homePlinth = { x: k.x + 3, y: k.y - 1 };
  const nearPlinths = [{ x: k.x + 1, y: k.y + 5 }, { x: k.x + 8, y: k.y + 2 }];
  const midPlinths = [{ x: f(0.2), y: f(0.52) }, { x: f(0.48), y: f(0.16) }];
  const fontsHalf = [{ x: f(0.14), y: f(0.7) }];
  // a fourth shared plinth near the middle of the near half
  midPlinths.push({ x: f(0.33), y: f(0.33) });
  for (const p of [homePlinth, ...nearPlinths, ...midPlinths]) clearDisc(p.x + 0.5, p.y + 0.5, 2.2);
  for (const p of fontsHalf) clearDisc(p.x, p.y, 2.0);

  const plinths = [];
  plinths.push({ x: homePlinth.x, y: homePlinth.y, owner: 0, type: 'ironhall' });
  const hm = mirrorRect(homePlinth.x, homePlinth.y, 2); plinths.push({ x: hm.x, y: hm.y, owner: 1, type: 'ironhall' });
  for (const p of [...nearPlinths, ...midPlinths]) {
    plinths.push({ x: p.x, y: p.y, owner: -1 });
    const m = mirrorRect(p.x, p.y, 2); plinths.push({ x: m.x, y: m.y, owner: -1 });
  }
  const fonts = [];
  for (const p of fontsHalf) { fonts.push({ x: p.x, y: p.y }); fonts.push(mp(p.x, p.y)); }

  // roads: from the forge mouth to each bridge and nearby plinths (cosmetic + speed)
  const mouth = { x: k.x, y: k.y + 2 };
  const roadCost = (x, y) => {
    const t = terr[idx(x, y)];
    if (t === T.WATER || t === T.CRAG) return Infinity;
    if (x >= k.x - 1 && x <= k.x + 1 && y >= k.y - 1 && y <= k.y + 1) return Infinity;
    return t === T.ROAD || t === T.BRIDGE ? 0.6 : t === T.GRASS ? 1 : 2.2;
  };
  const roadTo = (gx, gy) => {
    const path = aStar(N, mouth.x, mouth.y, gx, gy, roadCost, 20000);
    for (const [x, y] of path) {
      if (x + y > N - 1) break;
      const t = terr[idx(x, y)];
      if (t !== T.BRIDGE && t !== T.WATER) setT(x, y, T.ROAD);
    }
  };
  for (const t0 of crossings) {
    // centre of the crossing: x - y = t0, x + y = N - 1
    const bx = Math.round((N - 1 + t0) / 2), by = N - 1 - bx;
    if (inb(bx, by)) roadTo(bx, by);
  }
  setT(mouth.x, mouth.y, T.ROAD);

  // connectivity: every key point reachable on foot from the forge mouth
  const pass = (x, y) => { const t = terr[idx(x, y)]; return t !== T.WATER && t !== T.CRAG; };
  const flood = () => {
    const seen = new Uint8Array(N * N), st = [idx(mouth.x, mouth.y)]; seen[st[0]] = 1;
    while (st.length) {
      const i = st.pop(), x = i % N, y = (i / N) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS8[d][0], ny = y + DIRS8[d][1];
        if (!inb(nx, ny)) continue; const ni = idx(nx, ny);
        if (!seen[ni] && pass(nx, ny)) { seen[ni] = 1; st.push(ni); }
      }
    }
    return seen;
  };
  const carve = (ax, ay, bx, by) => {
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2 + 1;
    for (let s = 0; s <= n; s++) {
      const x = Math.round(lerp(ax, bx, s / n)), y = Math.round(lerp(ay, by, s / n));
      const t = terr[idx(x, y)];
      if (t === T.WATER) setT(x, y, T.BRIDGE); else if (t === T.CRAG) setT(x, y, T.GRASS);
    }
  };
  const targets = [mp(mouth.x, mouth.y), ...plinths.map(p => ({ x: p.x, y: p.y })), ...fonts];
  for (let tries = 0; tries < 4; tries++) {
    const seen = flood(); let ok = true;
    for (const t of targets) if (!seen[idx(t.x, t.y)]) { ok = false; carve(mouth.x, mouth.y, t.x, t.y); }
    if (ok) break;
  }

  // relics: scattered on open ground in the near half, mirrored
  const relics = [], kindsR = ['cache', 'storm', 'vial', 'plate', 'cache', 'stride'];
  let guard = 0;
  while (relics.length < kindsR.length * 2 && guard++ < 4000) {
    const x = 2 + Math.floor(rng() * (N - 4)), y = 2 + Math.floor(rng() * (N - 4));
    if (x + y >= N - 4) continue;
    const t = terr[idx(x, y)];
    if (t === T.WATER || t === T.CRAG || t === T.BRIDGE) continue;
    if (dist(x, y, k.x, k.y) < 9) continue;
    if (plinths.some(p => Math.abs(p.x + 0.5 - x) < 3 && Math.abs(p.y + 0.5 - y) < 3) || fonts.some(f => dist(f.x, f.y, x, y) < 3)) continue;
    if (relics.some(r => dist(r.x, r.y, x, y) < 7)) continue;
    const kind = kindsR[relics.length / 2];
    relics.push({ x, y, kind }); const m = mp(x, y); relics.push({ x: m.x, y: m.y, kind });
  }
  return { N, terr, kilns, plinths, fonts, relics, biome, seed };
}
