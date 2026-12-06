'use strict';
// ── painted terrain and buildings ─────────────────────────────
// Same inked, two-tone style as the unit miniatures. Terrain is baked once per map;
// buildings are drawn each frame so they can glow, smoke and fly their banners.
(function () {
  const INK = 'rgba(22,12,18,0.85)';
  const sh = (hex, f) => rgbToHex(shade(hex, f));
  const poly = (c, pts, fill, ink = INK, lw = 1) => {
    c.beginPath(); c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (ink) { c.strokeStyle = ink; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke(); }
  };
  const ell = (c, x, y, rx, ry, fill, ink = INK, lw = 1, rot = 0) => {
    c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, 7);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (ink) { c.strokeStyle = ink; c.lineWidth = lw; c.stroke(); }
  };
  const line = (c, pts, col, lw) => {
    c.beginPath(); c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
  };
  const glow = (c, x, y, r, col, a) => {
    c.save(); c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, hexA(col, a)); g.addColorStop(1, hexA(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.restore();
  };
  // an iso box standing on a tile-space footprint centred at (x,y): half-width hw, half-depth hd (screen px), height h
  const box = (c, x, y, hw, hd, h, colL, colR, colT, ink = INK) => {
    poly(c, [x - hw, y, x, y + hd, x, y + hd - h, x - hw, y - h], colL, ink);
    poly(c, [x, y + hd, x + hw, y, x + hw, y - h, x, y + hd - h], colR, ink);
    if (colT) poly(c, [x - hw, y - h, x, y - hd - h, x + hw, y - h, x, y + hd - h], colT, ink);
  };
  // brick / ashlar courses on the two visible faces of such a box
  const courses = (c, x, y, hw, hd, h, gap, col) => {
    c.strokeStyle = col; c.lineWidth = 0.8; c.beginPath();
    for (let k = gap; k < h; k += gap) { c.moveTo(x - hw, y - k); c.lineTo(x, y + hd - k); c.lineTo(x + hw, y - k); }
    let row = 0;
    for (let k = 0; k < h; k += gap, row++) for (let q = (row % 2 ? 0.25 : 0.5); q < 1; q += 0.5) {
      c.moveTo(x - hw * q, y + hd * (1 - q) - k); c.lineTo(x - hw * q, y + hd * (1 - q) - Math.min(h, k + gap));
      c.moveTo(x + hw * q, y + hd * (1 - q) - k); c.lineTo(x + hw * q, y + hd * (1 - q) - Math.min(h, k + gap));
    }
    c.stroke();
  };
  const banner = (c, x, y, h, col, t, dir = 1, w = 15) => {
    line(c, [x, y, x, y - h], INK, 3); line(c, [x, y, x, y - h], '#6a4a2c', 1.6);
    ell(c, x, y - h - 1.5, 2, 2, '#e0b04c', INK, 0.7);
    const wv = Math.sin(t * 3 + x * 0.1) * 2.5;
    poly(c, [x, y - h + 1, x + dir * w + wv, y - h + 4, x + dir * (w - 2) + wv, y - h + 22, x + dir * w * 0.5 + wv * 0.5, y - h + 17, x, y - h + 24], col.main, INK, 0.9);
    poly(c, [x + dir * 3, y - h + 7, x + dir * 9 + wv * 0.6, y - h + 8, x + dir * 6 + wv * 0.5, y - h + 14], col.light, null);
  };

  // ════════════════════════ terrain ════════════════════════
  Renderer.prototype.bake = function () {
    const g = this.g, N = this.N, B = BIOMES[g.biome], rng = mulberry32(g.cfg.seed * 3 + 1);
    const nz = makeNoise(mulberry32(g.cfg.seed * 5 + 7));
    const cv = document.createElement('canvas');
    cv.width = N * TW; cv.height = N * TH + PAD + 20;
    const c = cv.getContext('2d');
    this.terrainCv = cv;
    const col = t => B.col[t], lava = B.river === 'lava';
    const tAt = (i, j) => (i < 0 || j < 0 || i >= N || j >= N) ? -1 : g.terr[j * N + i];
    const isWater = t => t === T.WATER || t === T.BRIDGE;
    const ground = t => t === T.BRIDGE ? T.WATER : t === T.CRAG ? T.HILL : t;
    const corners = (i, j) => [this.w2b(i, j), this.w2b(i + 1, j), this.w2b(i + 1, j + 1), this.w2b(i, j + 1)];
    const dia = (i, j, s = 1) => {
      const p = this.w2b(i + 0.5, j + 0.5), hw = TW / 2 * s, hh = TH / 2 * s;
      c.beginPath(); c.moveTo(p.x, p.y - hh); c.lineTo(p.x + hw, p.y); c.lineTo(p.x, p.y + hh); c.lineTo(p.x - hw, p.y); c.closePath();
      return p;
    };
    // broad light-and-shade so the land rolls instead of looking tiled
    const lightAt = (i, j) => (nz(i * 0.13, j * 0.13, 3) - 0.5) * 0.34 + (nz(i * 0.6 + 50, j * 0.6 + 50, 1) - 0.5) * 0.08;

    // pass 1: base colour
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const t = ground(tAt(i, j));
      dia(i, j, 1.05); c.fillStyle = shade(col(t), isWater(t) ? 0 : lightAt(i, j)); c.fill();
    }
    // pass 2: each tile bleeds soft blobs of its own colour over its neighbours' edges
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const t = ground(tAt(i, j)); if (isWater(t)) continue;
      const p = this.w2b(i + 0.5, j + 0.5), L = lightAt(i, j);
      for (let k = 0; k < 5; k++) {
        const x = p.x + (rng() - 0.5) * TW * 1.15, y = p.y + (rng() - 0.5) * TH * 1.15, r = 9 + rng() * 15;
        const q = this.b2w(x, y), tt = tAt(Math.floor(q.x), Math.floor(q.y));
        if (tt < 0 || isWater(tt)) continue;
        c.fillStyle = hexA(sh(col(t), L + (rng() - 0.5) * 0.16), 0.5);
        c.beginPath(); c.ellipse(x, y, r, r * 0.5, 0, 0, 7); c.fill();
      }
    }
    // pass 3: water — deep channel, pale shallows, a sandy bank and a foam line
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (!isWater(tAt(i, j))) continue;
      const p = dia(i, j, 1.03), wc = col(T.WATER);
      c.fillStyle = wc; c.fill();
      let shore = 0; for (const [dx, dy] of DIRS8) { const nt = tAt(i + dx, j + dy); if (nt >= 0 && !isWater(nt)) shore++; }
      if (!shore) { c.fillStyle = hexA(sh(wc, lava ? 0.25 : -0.28), 0.55); c.beginPath(); c.ellipse(p.x, p.y, TW * 0.52, TH * 0.52, 0, 0, 7); c.fill(); }
      if (lava) {
        for (let k = 0; k < 3; k++) { const x = p.x + (rng() - 0.5) * 40, y = p.y + (rng() - 0.5) * 14; poly(c, [x, y, x + 5 + rng() * 9, y - 2 - rng() * 3, x + 12 + rng() * 8, y + 1, x + 6, y + 3 + rng() * 2], 'rgba(46,16,10,0.75)', 'rgba(20,6,4,0.7)', 0.7); }
      } else if (rng() < 0.3) {
        line(c, [p.x - 9, p.y + (rng() - 0.5) * 8, p.x - 2, p.y - 2 + (rng() - 0.5) * 6, p.x + 7, p.y + (rng() - 0.5) * 6], 'rgba(235,245,255,0.16)', 1.1);
      }
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (!isWater(tAt(i, j))) continue;
      const [a, b, cc, d] = corners(i, j);
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const nt = tAt(i + dx, j + dy); if (nt < 0 || isWater(nt)) continue;
        const s = dy === -1 ? [a, b] : dx === 1 ? [b, cc] : dy === 1 ? [cc, d] : [d, a];
        const mx = (s[0].x + s[1].x) / 2, my = (s[0].y + s[1].y) / 2, cen = this.w2b(i + 0.5, j + 0.5);
        const ix = (cen.x - mx) * 0.3, iy = (cen.y - my) * 0.3;                     // toward the water
        const w1 = (rng() - 0.5) * 5, w2 = (rng() - 0.5) * 5;
        const curve = (off) => { c.beginPath(); c.moveTo(s[0].x + ix * off, s[0].y + iy * off); c.quadraticCurveTo(mx + ix * off + w1, my + iy * off + w2, s[1].x + ix * off, s[1].y + iy * off); };
        // shallows
        curve(1.5); c.strokeStyle = hexA(sh(col(T.WATER), lava ? 0.4 : 0.3), 0.6); c.lineWidth = 9; c.lineCap = 'round'; c.stroke();
        // bank drawn on the land side
        curve(-0.35); c.strokeStyle = lava ? 'rgba(30,14,10,0.85)' : hexA(sh(col(T.ROAD), -0.12), 0.9); c.lineWidth = 7; c.stroke();
        curve(0.25); c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 3; c.stroke();
        curve(0.7); c.strokeStyle = lava ? 'rgba(255,214,110,0.9)' : 'rgba(240,248,246,0.75)'; c.lineWidth = 1.6; c.setLineDash([7 + rng() * 6, 3 + rng() * 4]); c.stroke(); c.setLineDash([]);
        if (!lava && rng() < 0.35) { const k = rng(); ell(c, lerp(s[0].x, s[1].x, k) - ix * 0.3, lerp(s[0].y, s[1].y, k) - iy * 0.3, 3 + rng() * 2, 2 + rng(), sh(col(T.CRAG), 0.15), INK, 0.7); }
      }
    }
    // pass 4: ground detail and decorations in depth order
    for (let s = 0; s < 2 * N - 1; s++) for (let i = 0; i < N; i++) {
      const j = s - i; if (j < 0 || j >= N) continue;
      const t = tAt(i, j), p = this.w2b(i + 0.5, j + 0.5), L = lightAt(i, j);
      const jx = (m = 34) => p.x + (rng() - 0.5) * m, jy = (m = 14) => p.y + (rng() - 0.5) * m;
      if (t === T.FOREST) {
        this.groundTufts(c, p, col(T.FOREST), rng, 3);
        const n = 2 + (rng() < 0.55 ? 1 : 0), pts = [];
        for (let k = 0; k < n; k++) pts.push({ x: jx(38), y: jy(16) });
        pts.sort((a, b) => a.y - b.y);
        for (const q of pts) this.tree(c, q.x, q.y, B.tree, rng, col(T.FOREST));
      } else if (t === T.HILL) this.hill(c, p.x, p.y, col(T.HILL), rng, g.biome);
      else if (t === T.CRAG) this.crag(c, i, j, col(T.CRAG), rng, g.biome);
      else if (t === T.SWAMP) this.swamp(c, p.x, p.y, col(T.SWAMP), rng, B);
      else if (t === T.SNOW) {
        for (let k = 0; k < 3; k++) { const x = jx(), y = jy(12), r = 7 + rng() * 7; c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(x, y - 1, r, r * 0.36, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(120,150,190,0.3)'; c.beginPath(); c.ellipse(x + 1.5, y + 1.5, r * 0.9, r * 0.24, 0, 0, Math.PI); c.fill(); }
        c.fillStyle = 'rgba(255,255,255,0.9)'; for (let k = 0; k < 3; k++) c.fillRect(jx(44), jy(18), 1.2, 1.2);
        if (rng() < 0.1) { const x = jx(20), y = jy(8); ell(c, x, y, 4.5, 3, sh(col(T.CRAG), 0.05), INK, 0.8); c.fillStyle = '#f4f8fb'; c.beginPath(); c.ellipse(x - 0.5, y - 1.6, 3.4, 1.5, 0, 0, 7); c.fill(); }
      } else if (t === T.ROAD) {
        // worn flagstones laid along the iso axes
        const rc = col(T.ROAD);
        for (let u = 0; u < 3; u++) for (let v = 0; v < 3; v++) {
          if (rng() < 0.14) continue;
          const fu = (u + 0.5 + (rng() - 0.5) * 0.25) / 3, fv = (v + 0.5 + (rng() - 0.5) * 0.25) / 3;
          const q = this.w2b(i + fu, j + fv), w = 8.5 + rng() * 2.5, h = w * 0.5, f = (rng() - 0.5) * 0.22;
          poly(c, [q.x, q.y - h, q.x + w, q.y, q.x, q.y + h, q.x - w, q.y], sh(rc, f + L * 0.6), 'rgba(40,26,16,0.5)', 0.8);
          line(c, [q.x - w * 0.6, q.y - h * 0.3, q.x, q.y - h * 0.8], 'rgba(255,255,255,0.22)', 0.8);
          if (rng() < 0.18) line(c, [q.x - 3, q.y - 1, q.x + 1, q.y + 1, q.x + 4, q.y], 'rgba(40,26,16,0.5)', 0.6);
        }
        if (rng() < 0.25) this.groundTufts(c, p, col(T.GRASS), rng, 1);
      } else if (t === T.BRIDGE) this.bridge(c, i, j, B);
      else if (t === T.GRASS) {
        this.groundTufts(c, p, col(T.GRASS), rng, 4);
        const r = rng();
        if (g.biome === 'verdant' || g.biome === 'mire') {
          if (r < 0.14) { const fc = ['#f6e58a', '#f0a0c8', '#ffffff', '#b8a0f0'][(rng() * 4) | 0]; for (let k = 0; k < 4; k++) { const x = jx(30), y = jy(12); line(c, [x, y, x, y - 3], sh(col(T.GRASS), -0.25), 0.8); ell(c, x, y - 3.6, 1.5, 1.5, fc, 'rgba(40,26,16,0.5)', 0.5); } }
          else if (r < 0.18) { const x = jx(20), y = jy(8); poly(c, [x - 1, y, x + 1, y, x + 1, y - 3, x - 1, y - 3], '#f0e6d2', INK, 0.6); c.beginPath(); c.ellipse(x, y - 3, 3.6, 2.4, 0, Math.PI, 0); c.closePath(); c.fillStyle = '#c84a3a'; c.fill(); c.strokeStyle = INK; c.lineWidth = 0.6; c.stroke(); c.fillStyle = '#fff'; c.fillRect(x - 1.6, y - 4.4, 1, 1); c.fillRect(x + 0.8, y - 4, 1, 1); }
          else if (r < 0.21) { const x = jx(20), y = jy(8); ell(c, x, y - 3, 6, 4.4, sh(col(T.FOREST), 0.05), INK, 0.8); c.fillStyle = sh(col(T.FOREST), 0.28); c.beginPath(); c.ellipse(x - 1.6, y - 4.4, 3, 2, 0, 0, 7); c.fill(); }
        } else if (g.biome === 'volcanic') {
          if (r < 0.16) { const x = jx(24), y = jy(10); line(c, [x - 7, y - 1, x - 2, y + 1, x + 2, y - 1.6, x + 8, y + 1], 'rgba(20,8,6,0.75)', 1.6); c.save(); c.globalCompositeOperation = 'lighter'; line(c, [x - 7, y - 1, x - 2, y + 1, x + 2, y - 1.6, x + 8, y + 1], 'rgba(255,110,40,0.6)', 0.7); c.restore(); }
          else if (r < 0.2) { const x = jx(20), y = jy(8); line(c, [x - 3, y, x + 4, y - 1], '#e8e0cc', 1.4); ell(c, x - 3.6, y, 1.4, 1.4, '#e8e0cc', null); ell(c, x + 4.6, y - 1, 1.4, 1.4, '#e8e0cc', null); }
        } else if (g.biome === 'badlands') {
          if (r < 0.16) { const x = jx(24), y = jy(10); line(c, [x - 8, y, x - 3, y - 1.6, x, y + 1, x + 4, y - 1, x + 9, y + 0.6], 'rgba(70,40,20,0.55)', 0.9); line(c, [x, y + 1, x - 1, y + 4], 'rgba(70,40,20,0.55)', 0.9); }
          else if (r < 0.22) { const x = jx(20), y = jy(8), h = 9 + rng() * 6; line(c, [x, y, x, y - h], INK, 5); line(c, [x - 4.5, y - h * 0.45, x - 4.5, y - h * 0.75], INK, 3.6); line(c, [x - 4.5, y - h * 0.45, x, y - h * 0.4], INK, 3.6); line(c, [x, y, x, y - h], '#5e8a4a', 3.4); line(c, [x - 4.5, y - h * 0.45, x - 4.5, y - h * 0.75], '#5e8a4a', 2.2); line(c, [x - 4.5, y - h * 0.45, x, y - h * 0.4], '#5e8a4a', 2.2); line(c, [x + 0.6, y - 1, x + 0.6, y - h + 1], '#86b068', 0.8); }
        } else if (g.biome === 'tundra' && r < 0.12) { const x = jx(), y = jy(12); c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.ellipse(x, y, 8, 3, 0, 0, 7); c.fill(); }
        if (rng() < 0.06) { const x = jx(22), y = jy(8), rc = sh(col(T.CRAG), 0.1); poly(c, [x - 5, y + 1.6, x - 3.6, y - 2.6, x + 0.6, y - 4, x + 4.6, y - 1.6, x + 5, y + 1.6], rc, INK, 0.8); poly(c, [x - 3.6, y - 2.6, x + 0.6, y - 4, x + 1, y - 1, x - 2.6, y], sh(rc, 0.25), null); }
      }
    }
    // map rim
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 3;
    const a = this.w2b(0, 0), b = this.w2b(N, 0), cc = this.w2b(N, N), d = this.w2b(0, N);
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(cc.x, cc.y); c.lineTo(d.x, d.y); c.closePath(); c.stroke();
    // minimap base
    const mm = document.createElement('canvas'); mm.width = 220; mm.height = 112;
    const mc = mm.getContext('2d'), ms = mm.width / (N * TW);
    mc.drawImage(cv, 0, 0, cv.width, cv.height, 0, -PAD * ms, mm.width, cv.height * ms);
    this.miniBase = mm; this.miniScale = ms;
    this.waterTiles = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (tAt(i, j) === T.WATER) this.waterTiles.push(j * N + i);
  };

  Renderer.prototype.groundTufts = function (c, p, base, rng, n) {
    for (let k = 0; k < n; k++) {
      const x = p.x + (rng() - 0.5) * 44, y = p.y + (rng() - 0.5) * 18, d = rng() < 0.5;
      c.strokeStyle = shade(base, d ? 0.24 : -0.26); c.lineWidth = 1.1; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - 2.4, y - 4.4); c.moveTo(x, y); c.lineTo(x + 0.2, y - 5.6); c.moveTo(x, y); c.lineTo(x + 2.6, y - 4); c.stroke();
    }
  };

  Renderer.prototype.tree = function (c, x, y, kind, rng, base) {
    const h = 0.85 + rng() * 0.5, dark = sh(base, -0.3), mid = sh(base, -0.04), lite = sh(base, 0.24);
    c.fillStyle = 'rgba(0,0,0,0.24)'; c.beginPath(); c.ellipse(x + 4, y + 1.5, 11 * h, 4.4 * h, 0, 0, 7); c.fill();
    const trunk = (th, w, tc = '#5e4028') => { poly(c, [x - w, y, x + w, y, x + w * 0.7, y - th, x - w * 0.7, y - th], tc, INK, 0.9); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x - w * 0.8, y - th, w * 0.7, th); line(c, [x - w, y, x - w - 2.4, y + 1.4], INK, 1.2); line(c, [x + w, y, x + w + 2.4, y + 1.2], INK, 1.2); };
    if (kind === 'pine') {
      trunk(7 * h, 1.8);
      for (let k = 0; k < 3; k++) {
        const yy = y - 5 * h - k * 7.4 * h, w = (12.4 - k * 3.2) * h, top = yy - 13 * h;
        poly(c, [x - w, yy, x - w * 0.45, yy - 1.6, x, yy + 1.6, x + w * 0.5, yy - 1.4, x + w, yy, x, top], sh(base, -0.12 + k * 0.07), INK, 0.9);
        poly(c, [x - w, yy, x - w * 0.45, yy - 1.6, x - 0.6, yy + 1, x - 1, top + 2], sh(base, -0.32 + k * 0.05), null);
        poly(c, [x + w * 0.1, top + 0.6, x + w * 0.62, yy - 3.4, x + w * 0.18, yy - 5.4, x - w * 0.24, yy - 4], 'rgba(244,250,255,0.9)', null);
      }
    } else if (kind === 'dead') {
      const br = (pts, lw) => { line(c, pts, INK, lw + 1.6); line(c, pts, '#3a2a22', lw); };
      br([x, y, x - 1, y - 12 * h, x + 1, y - 24 * h], 3.2);
      br([x - 0.6, y - 11 * h, x - 8 * h, y - 19 * h, x - 9 * h, y - 25 * h], 1.8); br([x - 6 * h, y - 16.6 * h, x - 12 * h, y - 16 * h], 1.3);
      br([x + 0.4, y - 16 * h, x + 7 * h, y - 23 * h, x + 6 * h, y - 29 * h], 1.8); br([x + 5 * h, y - 20.6 * h, x + 11 * h, y - 21 * h], 1.3);
      line(c, [x + 0.8, y - 2, x + 0.6, y - 20 * h], 'rgba(255,255,255,0.14)', 0.8);
      glow(c, x, y - 1, 9, '#ff7a30', 0.35);
    } else if (kind === 'scrub') {
      line(c, [x, y, x - 3, y - 7 * h], '#4a3424', 1.4); line(c, [x, y, x + 3.4, y - 6 * h], '#4a3424', 1.4);
      for (const [dx, dy, r] of [[-5, -6, 6], [5, -5.4, 6.4], [0, -10, 6.6]]) ell(c, x + dx * h, y + dy * h, r * h, r * 0.74 * h, sh(base, (rng() - 0.5) * 0.2), INK, 0.9);
      for (const [dx, dy] of [[-6, -8], [3, -8], [-1, -12.4]]) { c.fillStyle = lite; c.beginPath(); c.ellipse(x + dx * h, y + dy * h, 2.8 * h, 1.7 * h, -0.3, 0, 7); c.fill(); }
    } else {
      const wil = kind === 'willow';
      trunk((wil ? 13 : 11) * h, 2.3);
      if (!wil) line(c, [x, y - 8 * h, x + 5 * h, y - 13 * h], '#5e4028', 1.4);
      const blobs = wil ? [[-8, -17, 8], [8, -16.6, 8], [0, -22, 10.6]] : [[-8, -16, 8.4], [8.4, -16.6, 8.4], [0, -14, 8], [-3.6, -24, 8.4], [4.6, -23, 8.6]];
      // one inked silhouette, then shade and highlights inside it
      c.beginPath(); for (const [dx, dy, r] of blobs) { c.moveTo(x + dx * h + r * h, y + dy * h); c.arc(x + dx * h, y + dy * h, r * h, 0, 7); }
      c.strokeStyle = INK; c.lineWidth = 2; c.stroke(); c.fillStyle = mid; c.fill();
      c.save(); c.clip();
      c.fillStyle = dark; c.beginPath(); c.ellipse(x - 5 * h, y - 12 * h, 14 * h, 7.4 * h, 0.2, 0, 7); c.fill();
      c.restore();
      for (const [dx, dy, r] of blobs) { c.fillStyle = lite; c.beginPath(); c.ellipse(x + dx * h + r * h * 0.22, y + dy * h - r * h * 0.34, r * h * 0.5, r * h * 0.34, -0.4, 0, 7); c.fill(); }
      c.fillStyle = hexA(sh(base, 0.45), 0.8); for (let k = 0; k < 5; k++) c.fillRect(x + (rng() - 0.5) * 20 * h, y - (14 + rng() * 14) * h, 1.3, 1.3);
      if (wil) { for (let k = -3; k <= 3; k++) { const sx = x + k * 3.6 * h; c.beginPath(); c.moveTo(sx, y - 15 * h); c.quadraticCurveTo(sx + k * 0.9, y - 9 * h, sx + k * 0.6 * h, y - (2.4 + rng() * 3) * h); c.strokeStyle = k % 2 ? dark : mid; c.lineWidth = 1.2; c.stroke(); } }
      else if (rng() < 0.12) { c.fillStyle = '#e8503a'; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + (rng() - 0.5) * 16 * h, y - (15 + rng() * 9) * h, 1.3, 0, 7); c.fill(); } }
    }
  };

  Renderer.prototype.hill = function (c, x, y, base, rng, biome) {
    const mounds = [];
    for (let k = 0; k < 2; k++) mounds.push({ x: x + (rng() - 0.5) * 22, y: y + (rng() - 0.5) * 8, r: 13 + rng() * 8 });
    mounds.sort((a, b) => a.y - b.y);
    for (const m of mounds) {
      const { r } = m, xx = m.x, yy = m.y, top = yy - 3 - r * 0.62;
      c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.ellipse(xx + 3, yy + 1, r * 1.02, r * 0.3, 0, 0, 7); c.fill();
      const gr = c.createLinearGradient(xx - r, top, xx + r, yy);
      gr.addColorStop(0, shade(base, -0.18)); gr.addColorStop(0.5, shade(base, 0.08)); gr.addColorStop(1, shade(base, 0.26));
      c.beginPath(); c.moveTo(xx - r, yy - 1); c.bezierCurveTo(xx - r * 0.8, top - 1, xx + r * 0.7, top - 2, xx + r, yy - 1); c.quadraticCurveTo(xx, yy + r * 0.3, xx - r, yy - 1); c.closePath();
      c.fillStyle = gr; c.fill(); c.strokeStyle = 'rgba(22,12,18,0.55)'; c.lineWidth = 0.9; c.stroke();
      for (let k = 0; k < 4; k++) { const u = (rng() - 0.5) * 1.3, v = rng() * 0.6; const sx = xx + u * r * 0.7, sy = yy - 3 - v * r * 0.5; line(c, [sx, sy, sx - 1.4, sy - 3.4], shade(base, 0.34), 1); line(c, [sx + 2, sy, sx + 2.6, sy - 3], shade(base, -0.22), 1); }
      if (rng() < 0.4) { const rx = xx + (rng() - 0.5) * r, ry = yy - 4 - rng() * 4, rc = biome === 'tundra' ? '#dfe6ec' : '#8a857c'; poly(c, [rx - 4, ry + 2, rx - 2.6, ry - 2.4, rx + 1.4, ry - 3.4, x > 0 ? rx + 4.4 : rx + 4, ry + 2], rc, INK, 0.8); line(c, [rx - 2, ry - 1.4, rx + 1, ry - 2.4], 'rgba(255,255,255,0.4)', 0.8); }
    }
  };

  Renderer.prototype.crag = function (c, i, j, base, rng, biome) {
    const p = this.w2b(i + 0.5, j + 0.5), bx = sh(base, 0);
    // rubble apron so neighbouring crags knit into one ridge
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.ellipse(p.x + 3, p.y + 3, TW * 0.52, TH * 0.5, 0, 0, 7); c.fill();
    const ap = []; for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283, r = 0.46 + rng() * 0.12; ap.push(p.x + Math.cos(a) * TW * r, p.y + Math.sin(a) * TH * r); }
    poly(c, ap, sh(bx, -0.22), INK, 0.9);
    // peaks: each a dark left face and a lit right face meeting on a ridge line
    const sp = [];
    for (let k = 0; k < 4; k++) sp.push({ x: p.x + (rng() - 0.5) * 38, y: p.y + (rng() - 0.5) * 15 + 3, w: 9 + rng() * 7, hh: 14 + rng() * 20 });
    sp.sort((a, q) => a.y - q.y);
    for (const s of sp) {
      const px = s.x + (rng() - 0.5) * 5, py = s.y - s.hh, rx = s.x + (rng() - 0.3) * 4, ry = s.y + 4;
      const kx = s.x - s.w * 0.55, ky = s.y - s.hh * 0.45;                         // a shoulder on the dark side
      poly(c, [s.x - s.w, s.y + 1, kx, ky, px, py, rx, ry], sh(bx, -0.36), INK, 1);
      poly(c, [rx, ry, px, py, s.x + s.w * 0.6, s.y - s.hh * 0.35, s.x + s.w, s.y + 1], sh(bx, 0.1), INK, 1);
      poly(c, [px, py, s.x + s.w * 0.6, s.y - s.hh * 0.35, lerp(px, rx, 0.45), lerp(py, ry, 0.45)], sh(bx, 0.3), null);
      line(c, [kx + 1, ky + 3, s.x - s.w * 0.5, s.y - 2], 'rgba(0,0,0,0.3)', 0.8);
      line(c, [s.x + s.w * 0.45, s.y - s.hh * 0.2, s.x + s.w * 0.7, s.y - 1], 'rgba(0,0,0,0.22)', 0.8);
      if (biome === 'tundra') poly(c, [px, py, lerp(px, kx, 0.6), lerp(py, ky, 0.6), px - 1, py + s.hh * 0.3, px + s.w * 0.2, py + s.hh * 0.22, lerp(px, s.x + s.w * 0.6, 0.7), lerp(py, s.y - s.hh * 0.35, 0.7)], '#f4f8fb', 'rgba(22,12,18,0.5)', 0.6);
      if (biome === 'volcanic' && rng() < 0.5) { c.save(); c.globalCompositeOperation = 'lighter'; line(c, [px, py + 5, lerp(px, rx, 0.5) + 2, lerp(py, ry, 0.5), rx, ry - 1], 'rgba(255,110,40,0.75)', 1.1); c.restore(); }
    }
    if (biome === 'verdant' || biome === 'mire') { c.fillStyle = 'rgba(86,128,58,0.8)'; for (let k = 0; k < 2; k++) { c.beginPath(); c.ellipse(p.x + (rng() - 0.5) * 34, p.y + 6 + rng() * 5, 6, 2.2, 0, 0, 7); c.fill(); } }
  };

  Renderer.prototype.swamp = function (c, x, y, base, rng, B) {
    const wc = sh(B.col[T.WATER], -0.22);
    for (let k = 0; k < 2; k++) {
      const px = x + (rng() - 0.5) * 26, py = y + (rng() - 0.5) * 10, rx = 8 + rng() * 6, ry = 3.4 + rng() * 2;
      ell(c, px, py, rx + 1.4, ry + 1, sh(base, -0.3), null); ell(c, px, py, rx, ry, wc, null);
      line(c, [px - rx * 0.5, py - ry * 0.3, px + rx * 0.2, py - ry * 0.5], 'rgba(230,245,235,0.3)', 0.9);
      if (rng() < 0.6) { const lx = px + (rng() - 0.5) * rx, ly = py + (rng() - 0.5) * ry * 0.6; c.beginPath(); c.ellipse(lx, ly, 3, 1.5, 0, 0.5, 6); c.lineTo(lx, ly); c.closePath(); c.fillStyle = '#6ea04a'; c.fill(); c.strokeStyle = 'rgba(22,12,18,0.6)'; c.lineWidth = 0.6; c.stroke(); if (rng() < 0.4) ell(c, lx + 0.6, ly - 0.8, 1.1, 1.1, '#f4c8dc', null); }
    }
    for (let k = 0; k < 5; k++) {
      const xx = x + (rng() - 0.5) * 38, yy = y + (rng() - 0.5) * 14, hh = 8 + rng() * 5, lean = (rng() - 0.5) * 4;
      c.beginPath(); c.moveTo(xx, yy); c.quadraticCurveTo(xx + lean * 0.4, yy - hh * 0.6, xx + lean, yy - hh); c.strokeStyle = shade(base, rng() < 0.5 ? 0.3 : 0.05); c.lineWidth = 1.2; c.stroke();
      if (rng() < 0.45) { line(c, [xx + lean, yy - hh, xx + lean * 1.15, yy - hh - 3.4], '#5a3a22', 2.4); }
    }
  };

  Renderer.prototype.bridge = function (c, i, j, B) {
    const wood = sh(B.col[T.BRIDGE], 0), tAt = (a, b) => (a < 0 || b < 0 || a >= this.N || b >= this.N) ? -1 : this.g.terr[b * this.N + a];
    const a = this.w2b(i, j), b = this.w2b(i + 1, j), cc = this.w2b(i + 1, j + 1), d = this.w2b(i, j + 1), L = 4;
    // deck with a visible thickness on the two near edges
    poly(c, [d.x, d.y - L, cc.x, cc.y - L, cc.x, cc.y + 3, d.x, d.y + 3], sh(wood, -0.45), INK, 0.9);
    poly(c, [cc.x, cc.y - L, b.x, b.y - L, b.x, b.y + 3, cc.x, cc.y + 3], sh(wood, -0.3), INK, 0.9);
    poly(c, [a.x, a.y - L, b.x, b.y - L, cc.x, cc.y - L, d.x, d.y - L], wood, INK, 0.9);
    // planks run across the direction of travel (x - y is constant along the bridge)
    for (let k = 1; k < 5; k++) { const f = k / 5; line(c, [lerp(a.x, d.x, f), lerp(a.y, d.y, f) - L, lerp(b.x, cc.x, f), lerp(b.y, cc.y, f) - L], 'rgba(30,16,8,0.55)', 0.9); }
    for (let k = 0; k < 5; k++) { const f = (k + 0.5) / 5, u = 0.25 + ((k * 37) % 5) / 10; const px = lerp(lerp(a.x, d.x, f), lerp(b.x, cc.x, f), u), py = lerp(lerp(a.y, d.y, f), lerp(b.y, cc.y, f), u) - L; c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(px - 4, py - 0.6, 8, 1.2); }
    // rails where the bridge edge meets open water
    const rail = (p, q) => { for (const f of [0.1, 0.9]) { const px = lerp(p.x, q.x, f), py = lerp(p.y, q.y, f) - L; line(c, [px, py, px, py - 9], INK, 3.4); line(c, [px, py, px, py - 9], sh(wood, -0.15), 2); } line(c, [lerp(p.x, q.x, 0.1), lerp(p.y, q.y, 0.1) - L - 8, lerp(p.x, q.x, 0.9), lerp(p.y, q.y, 0.9) - L - 8], INK, 2.6); line(c, [lerp(p.x, q.x, 0.1), lerp(p.y, q.y, 0.1) - L - 8, lerp(p.x, q.x, 0.9), lerp(p.y, q.y, 0.9) - L - 8], sh(wood, 0.12), 1.3); };
    if (tAt(i, j - 1) === T.WATER) rail(a, b);
    if (tAt(i - 1, j) === T.WATER) rail(a, d);
    if (tAt(i + 1, j) === T.WATER) rail(b, cc);
    if (tAt(i, j + 1) === T.WATER) rail(d, cc);
  };

  // ════════════════════════ buildings ════════════════════════
  // a stepped stone dais on a tile footprint
  const dais = (R, ctx, x, y, w, stone, lift = 5) => {
    R.diamond(ctx, x, y, w, w); const p0 = R.w2b(x, y + w), p1 = R.w2b(x + w, y + w), p2 = R.w2b(x + w, y);
    poly(ctx, [p0.x, p0.y - lift, p1.x, p1.y - lift, p1.x, p1.y, p0.x, p0.y], sh(stone, -0.42), INK, 0.9);
    poly(ctx, [p1.x, p1.y - lift, p2.x, p2.y - lift, p2.x, p2.y, p1.x, p1.y], sh(stone, -0.26), INK, 0.9);
    const t = R.w2b(x, y);
    poly(ctx, [t.x, t.y - lift, p2.x, p2.y - lift, p1.x, p1.y - lift, p0.x, p0.y - lift], stone, INK, 0.9);
    // paving joints
    ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 0.8; ctx.beginPath();
    for (let k = 1; k < w * 2; k++) { const f = k / (w * 2); ctx.moveTo(lerp(t.x, p0.x, f), lerp(t.y, p0.y, f) - lift); ctx.lineTo(lerp(p2.x, p1.x, f), lerp(p2.y, p1.y, f) - lift); ctx.moveTo(lerp(t.x, p2.x, f), lerp(t.y, p2.y, f) - lift); ctx.lineTo(lerp(p0.x, p1.x, f), lerp(p0.y, p1.y, f) - lift); }
    ctx.stroke();
  };

  // an empty plinth: a low carved slab waiting for four husks
  Renderer.prototype.drawPlinth = function (ctx, pl, t) {
    dais(this, ctx, pl.x + 0.02, pl.y + 0.02, 1.96, '#8d8676', 3);
    dais(this, ctx, pl.x + 0.2, pl.y + 0.2, 1.6, '#a9a290', 6);
    const c = this.w2b(pl.x + 1, pl.y + 1), x = c.x, y = c.y - 6, a = 0.4 + 0.25 * Math.sin(t * 2 + pl.x);
    // worn corners, moss and a crack
    ctx.fillStyle = 'rgba(86,128,58,0.6)'; ctx.beginPath(); ctx.ellipse(x - 30, y + 3, 7, 2.6, 0.45, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(x + 22, y + 11, 6, 2.2, -0.45, 0, 7); ctx.fill();
    line(ctx, [x + 10, y - 12, x + 15, y - 8, x + 14, y - 4, x + 20, y - 1], 'rgba(40,30,24,0.5)', 0.9);
    // carved binding circle with four sockets where the husks stand
    ctx.strokeStyle = 'rgba(60,50,40,0.55)'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.ellipse(x, y, 27, 13.5, 0, 0, 7); ctx.stroke();
    ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(x, y, 20, 10, 0, 0, 7); ctx.stroke();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255,214,150,${a})`; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.ellipse(x, y, 27, 13.5, 0, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 20, y); ctx.lineTo(x, y - 10); ctx.lineTo(x + 20, y); ctx.lineTo(x, y + 10); ctx.closePath(); ctx.stroke();
    for (let k = 0; k < 8; k++) { const an = k / 8 * Math.PI * 2 + t * 0.2, rx = x + Math.cos(an) * 23.5, ry = y + Math.sin(an) * 11.7; ctx.fillStyle = `rgba(255,214,150,${a + 0.15})`; ctx.fillRect(rx - 1.4, ry - 1.4, 2.8, 2.8); }
    ctx.restore();
    for (const [dx, dy] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) { const q = this.w2b(pl.x + 1 + dx, pl.y + 1 + dy); ell(ctx, q.x, q.y - 6, 6.4, 3.2, '#6e6858', 'rgba(22,12,18,0.6)', 0.9); glow(ctx, q.x, q.y - 6, 6, '#ffd696', a * 0.7); }
    // stub pillars on the two far corners (they never cover a unit)
    for (const [cx, cy] of [[pl.x + 0.14, pl.y + 0.14], [pl.x + 1.86, pl.y + 0.14], [pl.x + 0.14, pl.y + 1.86]]) { const q = this.w2b(cx, cy); box(ctx, q.x, q.y - 3, 5, 2.5, 9, '#7a7464', '#a39c8a', '#c2bba8'); }
  };

  // a Ley Font: a ring-wall well of bright water with leaning marker stones
  Renderer.prototype.drawFont = function (ctx, f, t) {
    const c = this.w2b(f.x + 0.5, f.y + 0.5), x = c.x, y = c.y;
    const own = f.owner >= 0 ? PLAYER_COLORS[f.owner] : null, oc = own ? own.light : '#cfe8ff', pulse = 0.5 + 0.5 * Math.sin(t * 2 + f.x);
    // capture ground: dashed ring in the holder's colour, progress arc while contested
    ctx.strokeStyle = hexA(oc, 0.5 + 0.2 * pulse); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y, 2.6 * TW / 2, 2.6 * TH / 2, 0, 0, 7); ctx.setLineDash([6, 6]); ctx.lineDashOffset = -t * 10; ctx.stroke(); ctx.setLineDash([]);
    if (f.capBy >= 0 && f.cap > 0) { ctx.strokeStyle = PLAYER_COLORS[f.capBy].main; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, y, 2.6 * TW / 2 + 5, 2.6 * TH / 2 + 2.5, 0, -Math.PI / 2, -Math.PI / 2 + f.cap * Math.PI * 2); ctx.stroke(); }
    // far marker stones
    const stone = (dx, dy, h, tilt) => { ctx.save(); ctx.translate(x + dx, y + dy); ctx.rotate(tilt); poly(ctx, [-4, 1, -3.4, -h, 0, -h - 3.4, 3.4, -h + 1, 4.4, 1], '#8a93a0', INK, 1); poly(ctx, [-4, 1, -3.4, -h, 0, -h - 3.4, -0.4, 1], '#5c6470', null); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = hexA(oc, 0.5 + 0.5 * pulse); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0.6, -h * 0.75); ctx.lineTo(0.6, -h * 0.3); ctx.moveTo(-1.6, -h * 0.55); ctx.lineTo(0.6, -h * 0.4); ctx.lineTo(2.8, -h * 0.55); ctx.stroke(); ctx.restore(); if (own) poly(ctx, [-3.6, -4.4, 4, -4.4, 4.2, -1.6, -3.8, -1.6], own.main, INK, 0.7); ctx.restore(); };
    stone(-52, -8, 20, -0.1); stone(50, -9, 22, 0.08); stone(0, -31, 18, 0.03);
    // flagged apron and the ring wall
    ell(ctx, x, y + 1, 37, 18.5, '#6a7078', 'rgba(22,12,18,0.6)', 1);
    ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 0.8; for (let k = 0; k < 12; k++) { const an = k / 12 * 6.283; ctx.beginPath(); ctx.moveTo(x + Math.cos(an) * 27, y + 1 + Math.sin(an) * 13.5); ctx.lineTo(x + Math.cos(an) * 37, y + 1 + Math.sin(an) * 18.5); ctx.stroke(); }
    ctx.beginPath(); ctx.ellipse(x, y, 27, 13.5, 0, 0, Math.PI); ctx.lineTo(x - 27, y - 5); ctx.ellipse(x, y - 5, 27, 13.5, 0, Math.PI, 0, true); ctx.closePath(); ctx.fillStyle = '#59606a'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.8; for (let k = 1; k < 9; k++) { const an = k / 9 * Math.PI, px = x + Math.cos(an) * 27, py = y + Math.sin(an) * 13.5; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - 5); ctx.stroke(); }
    ell(ctx, x, y - 5, 27, 13.5, '#9aa2ae', INK, 1);
    // the water: owner-tinted light welling up from below
    ell(ctx, x, y - 4.4, 21, 10.5, '#16304a', INK, 0.9);
    const wg = ctx.createRadialGradient(x, y - 4, 1, x, y - 4, 21); wg.addColorStop(0, hexA('#ffffff', 0.9)); wg.addColorStop(0.35, hexA(oc, 0.85)); wg.addColorStop(1, hexA(oc, 0.15));
    ctx.save(); ctx.beginPath(); ctx.ellipse(x, y - 4.4, 20, 10, 0, 0, 7); ctx.clip(); ctx.fillStyle = wg; ctx.fillRect(x - 22, y - 16, 44, 24);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.9; for (let k = 0; k < 3; k++) { const r = (((t * 0.35 + k / 3) % 1) + 1) % 1; ctx.globalAlpha = 1 - r; ctx.beginPath(); ctx.ellipse(x, y - 4.4, 20 * r, 10 * r, 0, 0, 7); ctx.stroke(); } ctx.restore();
    glow(ctx, x, y - 8, 34, oc, 0.3 + 0.2 * pulse);
    // rising motes and a soft column of light
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const lg = ctx.createLinearGradient(0, y - 62, 0, y - 6); lg.addColorStop(0, hexA(oc, 0)); lg.addColorStop(1, hexA(oc, 0.2 + 0.1 * pulse)); ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(x - 9, y - 62); ctx.lineTo(x + 9, y - 62); ctx.lineTo(x + 18, y - 6); ctx.lineTo(x - 18, y - 6); ctx.fill();
    for (let k = 0; k < 6; k++) { const ph = (((t * 0.4 + k * 0.37) % 1) + 1) % 1, mx = x + Math.sin(k * 2.4 + t) * 12 * (1 - ph * 0.5); ctx.fillStyle = hexA(oc, (1 - ph) * 0.9); ctx.fillRect(mx - 1, y - 6 - ph * 44, 2, 2); }
    ctx.restore();
    stone(-34, 17, 15, 0.12); stone(36, 16, 16, -0.1);
  };

  Renderer.prototype.drawKiln = function (ctx, b, c, col, t) {
    dais(this, ctx, b.x + 0.04, b.y + 0.04, 2.92, '#5a5350', 5);
    dais(this, ctx, b.x + 0.36, b.y + 0.36, 2.28, '#6c6460', 9);
    const x = c.x, y = c.y - 4, pulse = 0.6 + 0.4 * Math.sin(t * 2.4);
    // ichor channels cut into the dais, running to the four corners
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [dx, dy] of [[-58, 0], [58, 0], [0, 29], [0, -29]]) line(ctx, [x + dx * 0.55, y + dy * 0.55, x + dx, y + dy], `rgba(255,50,80,${0.35 + 0.35 * pulse})`, 2);
    ctx.restore();
    // rune ring
    ctx.strokeStyle = hexA(col.light, 0.45); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.ellipse(x, y, 60, 30, 0, 0, 7); ctx.stroke();
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 + t * 0.3, rx = x + Math.cos(a) * 60, ry = y + Math.sin(a) * 30; ctx.fillStyle = hexA(col.light, 0.75); ctx.save(); ctx.translate(rx, ry); ctx.rotate(a); ctx.fillRect(-3, -1, 6, 2); ctx.fillRect(-1, -4, 2, 8); ctx.restore(); }
    // rear banners
    banner(ctx, x - 44, y - 8, 62, col, t, -1); banner(ctx, x + 44, y - 8, 62, col, t, 1);
    // flying buttress pipes feeding the bell
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s * 50, y + 2); ctx.quadraticCurveTo(x + s * 52, y - 46, x + s * 26, y - 58); ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.stroke(); ctx.strokeStyle = s < 0 ? '#3a3234' : '#5a4e50'; ctx.lineWidth = 5.6; ctx.stroke(); ell(ctx, x + s * 50, y + 1, 6, 3.4, '#4a4244', INK, 0.9); for (const f of [0.3, 0.62]) { const px = x + s * (50 - f * 22), py = y - 14 - f * 44; ell(ctx, px, py, 4.4, 2, '#201a1c', null); } }
    // furnace: a tapered bell of fire-brick bound in iron
    const bell = () => { ctx.beginPath(); ctx.moveTo(x - 38, y - 2); ctx.quadraticCurveTo(x - 44, y - 58, x - 19, y - 90); ctx.lineTo(x + 19, y - 90); ctx.quadraticCurveTo(x + 44, y - 58, x + 38, y - 2); ctx.quadraticCurveTo(x, y + 15, x - 38, y - 2); ctx.closePath(); };
    bell(); const bg = ctx.createLinearGradient(x - 42, 0, x + 42, 0); bg.addColorStop(0, '#2c2224'); bg.addColorStop(0.45, '#5c4440'); bg.addColorStop(0.75, '#7a5a50'); bg.addColorStop(1, '#4a3836');
    ctx.fillStyle = bg; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.save(); bell(); ctx.clip();
    ctx.strokeStyle = 'rgba(20,10,12,0.4)'; ctx.lineWidth = 0.8;
    for (let k = 0, yy = y + 6; yy > y - 92; yy -= 8, k++) { ctx.beginPath(); ctx.ellipse(x, yy, 46, 9, 0, 0, Math.PI); ctx.stroke(); for (let q = -5; q <= 5; q++) { const bx2 = x + (q + (k % 2) * 0.5) * 9; ctx.beginPath(); ctx.moveTo(bx2, yy + 8.4 * Math.sqrt(Math.max(0, 1 - ((bx2 - x) / 46) ** 2))); ctx.lineTo(bx2, yy - 8 + 8.4 * Math.sqrt(Math.max(0, 1 - ((bx2 - x) / 46) ** 2))); ctx.stroke(); } }
    ctx.fillStyle = 'rgba(255,220,200,0.08)'; ctx.beginPath(); ctx.ellipse(x + 20, y - 46, 8, 40, 0.12, 0, 7); ctx.fill();
    ctx.restore();
    for (const [yy, rw] of [[-18, 41.6], [-48, 37], [-76, 27]]) { ctx.beginPath(); ctx.ellipse(x, y + yy, rw, 8.4, 0, 0.04, Math.PI - 0.04); ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = '#2e2a2e'; ctx.lineWidth = 4; ctx.stroke(); ctx.fillStyle = '#8a8690'; for (let q = -3; q <= 3; q++) { const a = Math.PI / 2 + q * 0.42; ctx.beginPath(); ctx.arc(x + Math.cos(a) * rw, y + yy + Math.sin(a) * 8.4, 1.3, 0, 7); ctx.fill(); } }
    // chimney crown
    poly(ctx, [x - 11, y - 88, x + 11, y - 88, x + 9, y - 114, x - 9, y - 114], '#3a3032', INK, 1.2);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x - 10, y - 113, 7, 25);
    poly(ctx, [x - 14, y - 114, x + 14, y - 114, x + 13, y - 120, x - 13, y - 120], '#57494a', INK, 1.2);
    for (let q = -1; q <= 1; q++) poly(ctx, [x + q * 9 - 3, y - 120, x + q * 9 + 3, y - 120, x + q * 9 + 3, y - 124, x + q * 9 - 3, y - 124], '#57494a', INK, 0.9);
    glow(ctx, x, y - 122, 12, '#ff7a40', 0.5 * pulse);
    if (Math.random() < 0.25) this.parts.push({ x: x + (Math.random() - 0.5) * 8, y: y - 124, vx: (Math.random() - 0.3) * 8, vy: -18, life: 2.4, max: 2.4, c: 'rgba(60,50,55,0.5)', r: 5, smoke: true });
    // the mouth: an arched iron door-frame around the beating heart
    glow(ctx, x, y - 36, 44, '#ff2848', 0.75 * pulse);
    ctx.beginPath(); ctx.moveTo(x - 17, y - 14); ctx.lineTo(x - 17, y - 40); ctx.arc(x, y - 40, 17, Math.PI, 0); ctx.lineTo(x + 17, y - 14); ctx.quadraticCurveTo(x, y - 8, x - 17, y - 14); ctx.closePath();
    ctx.fillStyle = '#2e2a2e'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 13, y - 16); ctx.lineTo(x - 13, y - 40); ctx.arc(x, y - 40, 13, Math.PI, 0); ctx.lineTo(x + 13, y - 16); ctx.quadraticCurveTo(x, y - 11, x - 13, y - 16); ctx.closePath();
    const mg = ctx.createRadialGradient(x, y - 34, 2, x, y - 34, 22); mg.addColorStop(0, '#5a0c1c'); mg.addColorStop(1, '#12070b'); ctx.fillStyle = mg; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#8a8690'; for (let k = 0; k < 7; k++) { const a = Math.PI + k / 6 * Math.PI; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 15, y - 40 + Math.sin(a) * 15, 1.2, 0, 7); ctx.fill(); }
    const beat = 1 + 0.12 * Math.max(0, Math.sin(t * 5.2)) ** 8;
    ctx.save(); ctx.translate(x, y - 35); ctx.scale(beat, beat);
    ctx.beginPath(); ctx.moveTo(0, 9); ctx.bezierCurveTo(-13, -2, -9, -13, 0, -6); ctx.bezierCurveTo(9, -13, 13, -2, 0, 9); ctx.fillStyle = '#ff2848'; ctx.fill(); ctx.strokeStyle = '#5a0612'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = 'rgba(255,205,215,0.85)'; ctx.beginPath(); ctx.ellipse(-4, -4.4, 2.4, 1.6, -0.6, 0, 7); ctx.fill();
    ctx.restore();
    // livery shield over the mouth
    poly(ctx, [x - 7, y - 70, x + 7, y - 70, x + 7, y - 62, x, y - 56, x - 7, y - 62], col.main, INK, 1); poly(ctx, [x - 1.2, y - 68, x + 1.2, y - 68, x + 1.2, y - 59, x - 1.2, y - 59], col.light, null);
  };

  Renderer.prototype.drawShrine = function (ctx, b, c, col, t) {
    const S = SHRINES[b.type], x = c.x, y = c.y - 2, pulse = 0.5 + 0.3 * Math.sin(t * 2 + b.id);
    const g2 = (cx, cy, r, a) => glow(ctx, cx, cy, r, S.glow, a);
    if (b.type === 'ironhall') {
      dais(this, ctx, b.x + 0.04, b.y + 0.04, 1.92, '#7d776a', 4);
      // stone hall with timber gable and slate roof
      const hw = 32, hd = 16, h = 30, by = y + 2;
      box(ctx, x, by, hw, hd, h, '#7a756c', '#a09a8e', null);
      courses(ctx, x, by, hw, hd, h, 7.5, 'rgba(30,20,16,0.28)');
      // roof: ridge runs left-right in screen space, gable faces the right wall
      const rh = 26, ex = 4;
      poly(ctx, [x - hw - ex, by - h + 1, x + ex * 0.2, by + hd - h + 3, x + hw * 0.5, by - h * 1 - rh + hd * 0.5, x - hw * 0.5 - ex, by - h - rh - hd * 0.5 + 1], '#3e4450', INK, 1.2);
      ctx.strokeStyle = 'rgba(10,8,14,0.4)'; ctx.lineWidth = 0.8; for (let k = 1; k < 5; k++) { const f = k / 5; line(ctx, [lerp(x - hw - ex, x - hw * 0.5 - ex, f), lerp(by - h + 1, by - h - rh - hd * 0.5 + 1, f), lerp(x + ex * 0.2, x + hw * 0.5, f), lerp(by + hd - h + 3, by - h - rh + hd * 0.5, f)], 'rgba(10,8,14,0.4)', 0.8); }
      poly(ctx, [x, by + hd - h, x + hw, by - h, x + hw * 0.5, by - h - rh + hd * 0.5], '#b89468', INK, 1.2);            // timber gable
      line(ctx, [x + hw * 0.5, by - h - rh + hd * 0.5, x + hw * 0.5, by - h + hd * 0.5], '#5a3c24', 2.2); line(ctx, [x + hw * 0.25, by - h + hd * 0.75 - 1, x + hw * 0.5, by - h - rh * 0.5 + hd * 0.5], '#5a3c24', 1.6); line(ctx, [x + hw * 0.75, by - h + hd * 0.25 - 1, x + hw * 0.5, by - h - rh * 0.5 + hd * 0.5], '#5a3c24', 1.6);
      line(ctx, [x + ex * 0.2, by + hd - h + 3, x + hw * 0.5, by - h - rh + hd * 0.5, x + hw + 2, by - h + 1], '#565e6c', 3);
      // forge chimney and its glow
      poly(ctx, [x - 22, by - h - 14, x - 12, by - h - 9, x - 12, by - h - 34, x - 22, by - h - 39], '#6a645c', INK, 1); poly(ctx, [x - 24, by - h - 38, x - 10, by - h - 31, x - 10, by - h - 36, x - 24, by - h - 43], '#8a847a', INK, 1);
      if (Math.random() < 0.12) this.parts.push({ x: x - 17, y: by - h - 42, vx: (Math.random() - 0.3) * 6, vy: -14, life: 2, max: 2, c: 'rgba(70,62,62,0.45)', r: 4, smoke: true });
      // great door, lit from within
      poly(ctx, [x + 9, by + hd * 0.72, x + 23, by + hd * 0.28, x + 23, by - 14, x + 16, by - 20, x + 9, by - 10], '#241812', INK, 1.2);
      g2(x + 16, by - 4, 15, 0.7 * pulse);
      poly(ctx, [x + 9, by + hd * 0.72, x + 13, by + hd * 0.6, x + 13, by - 13, x + 9, by - 10], '#5a3c24', INK, 0.8);
      // arrow slits, shield of the house, weapon rack
      for (const dx of [-25, -12]) poly(ctx, [x + dx, by + hd + dx * 0.5 - 14, x + dx + 3, by + hd + dx * 0.5 - 12.5, x + dx + 3, by + hd + dx * 0.5 - 21, x + dx, by + hd + dx * 0.5 - 22.5], '#1a1214', INK, 0.7);
      poly(ctx, [x - 20, by - 14, x - 9, by - 8.4, x - 9, by + 1, x - 14.5, by + 5, x - 20, by - 4], col.main, INK, 1); line(ctx, [x - 18, by - 10, x - 11, by - 1], col.light, 1.6); line(ctx, [x - 11, by - 6.6, x - 18, by - 3], col.light, 1.6);
      for (const k of [0, 1, 2]) { const sx = x + 27 + k * 3, sy = by + 2 - k * 1.6; line(ctx, [sx, sy, sx + 2, sy - 30], INK, 2.4); line(ctx, [sx, sy, sx + 2, sy - 30], '#8a6238', 1.2); poly(ctx, [sx + 0.6, sy - 30, sx + 2.4, sy - 37, sx + 3.6, sy - 30], '#dfe4ea', INK, 0.6); }
      // anvil in the yard
      poly(ctx, [x - 6, by + 15, x + 4, by + 15, x + 3, by + 11, x + 6, by + 8, x - 9, by + 8, x - 5, by + 11], '#3c3e46', INK, 0.9);
    } else if (b.type === 'grove') {
      this.diamond(ctx, b.x + 0.05, b.y + 0.05, 1.9, 1.9); ctx.fillStyle = '#4c6b34'; ctx.fill();
      g2(x, y - 12, 34, 0.55 * pulse);
      const pos = [[-27, -6, 1], [-11, -15, 1.12], [12, -15, 1.08], [27, -6, 1], [-18, 9, 0.92], [19, 9, 0.95]];
      const tr = ([dx, dy, s]) => {
        const tx = x + dx, ty = y + dy;
        ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(tx + 3, ty + 1, 11, 4, 0, 0, 7); ctx.fill();
        // twisted trunk with roots
        ctx.beginPath(); ctx.moveTo(tx - 4, ty + 1); ctx.quadraticCurveTo(tx - 1, ty - 9, tx - 3, ty - 20 * s); ctx.lineTo(tx + 3, ty - 20 * s); ctx.quadraticCurveTo(tx + 1, ty - 9, tx + 5, ty + 1); ctx.closePath(); ctx.fillStyle = '#5a3e28'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
        line(ctx, [tx - 1, ty - 2, tx - 0.4, ty - 16 * s], 'rgba(0,0,0,0.3)', 1.4); line(ctx, [tx - 4, ty + 1, tx - 7, ty + 2.4], INK, 1.4); line(ctx, [tx + 5, ty + 1, tx + 8, ty + 2], INK, 1.4);
        const cy = ty - 28 * s; ctx.beginPath(); for (const [ox, oy, r] of [[-7, 3, 8.4], [7, 2, 8.4], [0, -3, 10.4], [0, 5, 8]]) { ctx.moveTo(tx + ox + r, cy + oy); ctx.arc(tx + ox, cy + oy, r * s, 0, 7); }
        ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#356428'; ctx.fill();
        ctx.fillStyle = '#244a1e'; ctx.beginPath(); ctx.ellipse(tx - 5, cy + 7, 11, 4.4, 0.2, 0, 7); ctx.fill();
        for (const [ox, oy] of [[-5, 0], [5, -1], [1, -7]]) { ctx.fillStyle = '#5c9a40'; ctx.beginPath(); ctx.ellipse(tx + ox, cy + oy, 4.6, 2.8, -0.4, 0, 7); ctx.fill(); }
      };
      const back = pos.filter(p => p[1] < 0), front = pos.filter(p => p[1] >= 0);
      back.forEach(tr);
      // carved heartstone and spring at the centre
      ell(ctx, x, y + 1, 13, 6, '#3a6a78', INK, 1); ctx.fillStyle = hexA(S.glow, 0.5 + 0.3 * pulse); ctx.beginPath(); ctx.ellipse(x, y + 1, 9, 3.6, 0, 0, 7); ctx.fill();
      poly(ctx, [x - 5, y - 1, x - 4, y - 22, x, y - 27, x + 4, y - 22, x + 5, y - 1], '#8a8a7a', INK, 1.1); poly(ctx, [x - 5, y - 1, x - 4, y - 22, x, y - 27, x - 0.6, y - 1], '#6a6a5c', null);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = hexA(S.glow, 0.6 + 0.4 * pulse); ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(0.4 + x, y - 14, 2.6, 0.6, 5.4); ctx.moveTo(x + 0.4, y - 11.4); ctx.lineTo(x + 0.4, y - 6); ctx.stroke(); ctx.restore();
      poly(ctx, [x - 30, y - 2, x - 26, y - 5, x - 22, y - 2, x - 26, y + 1], col.main, INK, 0.8);
      front.forEach(tr);
      for (let k = 0; k < 4; k++) { const a = t * 0.8 + k * 1.6; g2(x + Math.cos(a) * 20, y - 22 + Math.sin(a * 1.3) * 7, 3.4, 0.9); }
    } else if (b.type === 'barrow') {
      this.diamond(ctx, b.x + 0.05, b.y + 0.05, 1.9, 1.9); ctx.fillStyle = '#4a4636'; ctx.fill();
      // dead tree behind the mound
      for (const pts of [[x - 22, y - 16, x - 24, y - 40, x - 21, y - 56], [x - 23.4, y - 36, x - 33, y - 46, x - 34, y - 54], [x - 22.6, y - 44, x - 14, y - 52, x - 13, y - 60]]) { line(ctx, pts, INK, 4); line(ctx, pts, '#3a2e2a', 2.2); }
      // turf mound
      ctx.beginPath(); ctx.moveTo(x - 40, y - 2); ctx.bezierCurveTo(x - 36, y - 40, x + 30, y - 44, x + 40, y - 2); ctx.quadraticCurveTo(x, y + 14, x - 40, y - 2); ctx.closePath();
      const mg = ctx.createLinearGradient(x - 40, y - 40, x + 40, y); mg.addColorStop(0, '#34402a'); mg.addColorStop(0.6, '#5a6a3c'); mg.addColorStop(1, '#727c48'); ctx.fillStyle = mg; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.stroke();
      for (const [dx, dy] of [[-22, -18], [-8, -28], [-28, -6], [26, -16], [-14, -10]]) { line(ctx, [x + dx, y + dy, x + dx - 1.6, y + dy - 4], '#8a9a54', 1); line(ctx, [x + dx + 2, y + dy, x + dx + 2.6, y + dy - 3.4], '#2a3420', 1); }
      // dolmen doorway
      poly(ctx, [x + 1, y + 3, x + 7, y + 4, x + 7, y - 24, x + 2, y - 25], '#9a9488', INK, 1.1); poly(ctx, [x + 22, y + 4, x + 28, y + 2, x + 27, y - 27, x + 22, y - 26], '#b4aea0', INK, 1.1);
      poly(ctx, [x + 7, y + 4, x + 22, y + 4, x + 22, y - 24, x + 7, y - 23], '#0e0812', INK, 1);
      g2(x + 14.5, y - 10, 17, 0.75 * pulse);
      poly(ctx, [x - 3, y - 24, x + 32, y - 27, x + 30, y - 34, x + 14, y - 37, x - 1, y - 32], '#a8a294', INK, 1.2); line(ctx, [x + 2, y - 30, x + 14, y - 34, x + 27, y - 31], 'rgba(255,255,255,0.25)', 1);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = hexA(S.glow, 0.5 + 0.5 * pulse); ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(x + 10, y - 31); ctx.lineTo(x + 14, y - 33); ctx.lineTo(x + 18, y - 30.6); ctx.moveTo(x + 14, y - 33); ctx.lineTo(x + 14, y - 28.4); ctx.stroke(); ctx.restore();
      if (Math.random() < 0.08) this.parts.push({ x: x + 14.5, y: y - 12, vx: (Math.random() - 0.5) * 10, vy: -12, life: 1.6, max: 1.6, c: hexA(S.glow, 0.6), r: 3 });
      // skull on a stake, headstones, livery rag
      line(ctx, [x + 34, y + 3, x + 34, y - 20], INK, 2.6); line(ctx, [x + 34, y + 3, x + 34, y - 20], '#6a4a2c', 1.3); ell(ctx, x + 34, y - 23, 3.6, 3.8, '#efe8d4', INK, 0.8); ctx.fillStyle = '#1a1016'; ctx.fillRect(x + 32.4, y - 24, 1.3, 1.5); ctx.fillRect(x + 34.6, y - 24, 1.3, 1.5);
      poly(ctx, [x + 34, y - 17, x + 41 + Math.sin(t * 3) * 1.5, y - 14, x + 38, y - 8, x + 34, y - 10], col.main, INK, 0.8);
      for (const [dx, dy, tilt] of [[-27, 3, -0.12], [-15, 9, 0.1], [-4, 11, -0.05]]) { ctx.save(); ctx.translate(x + dx, y + dy); ctx.rotate(tilt); ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-4, -10); ctx.arc(0, -10, 4, Math.PI, 0); ctx.lineTo(4, 0); ctx.closePath(); ctx.fillStyle = '#8f897c'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.stroke(); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-0.6, -11, 1.2, 6); ctx.fillRect(-2.4, -9, 4.8, 1.2); ctx.restore(); }
    } else if (b.type === 'glyph') {
      dais(this, ctx, b.x + 0.04, b.y + 0.04, 1.92, '#5c626c', 3);
      g2(x, y - 14, 38, 0.4 * pulse);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = hexA(S.glow, 0.5 + 0.3 * pulse); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.ellipse(x, y - 2, 20, 10, 0, 0, 7); ctx.stroke(); ctx.beginPath(); for (let k = 0; k < 7; k++) { const a = (k * 3 % 7) / 7 * Math.PI * 2 + t * 0.2; const px = x + Math.cos(a) * 20, py = y - 2 + Math.sin(a) * 10; k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.stroke(); ctx.restore();
      const stones = []; for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + 0.3; stones.push({ x: x + Math.cos(a) * 31, y: y - 2 + Math.sin(a) * 15.5, k }); }
      stones.sort((a, q) => a.y - q.y);
      const stone = s => { const h = 27 + (s.k % 3) * 7; poly(ctx, [s.x - 5.4, s.y + 1, s.x - 4.4, s.y - h, s.x - 0.6, s.y - h - 4, s.x + 4, s.y - h + 1, s.x + 5.6, s.y + 1], '#77808e', INK, 1.1); poly(ctx, [s.x - 5.4, s.y + 1, s.x - 4.4, s.y - h, s.x - 0.6, s.y - h - 4, s.x - 0.4, s.y + 1], '#4c535f', null); line(ctx, [s.x + 2.4, s.y - h + 3, s.x + 3.4, s.y - 4], 'rgba(255,255,255,0.22)', 0.9); ctx.save(); ctx.globalCompositeOperation = 'lighter'; const a = 0.45 + 0.55 * Math.sin(t * 3 + s.k * 1.3); ctx.strokeStyle = hexA(S.glow, Math.max(0.15, a)); ctx.lineWidth = 1.2; ctx.beginPath(); const ry = s.y - h * 0.62; if (s.k % 3 === 0) { ctx.moveTo(s.x + 0.6, ry - 4); ctx.lineTo(s.x + 0.6, ry + 5); ctx.moveTo(s.x + 0.6, ry - 4); ctx.lineTo(s.x + 3, ry - 1); ctx.lineTo(s.x + 0.6, ry + 1); } else if (s.k % 3 === 1) { ctx.moveTo(s.x - 1.4, ry - 4); ctx.lineTo(s.x + 2.6, ry); ctx.lineTo(s.x - 1.4, ry + 4); } else { ctx.moveTo(s.x + 0.6, ry - 4); ctx.lineTo(s.x + 0.6, ry + 5); ctx.moveTo(s.x - 2, ry - 2); ctx.lineTo(s.x + 0.6, ry + 1); ctx.lineTo(s.x + 3.2, ry - 2); } ctx.stroke(); ctx.restore(); };
      stones.filter(s => s.y < y - 2).forEach(stone);
      // floating crystal over the centre
      const fy = y - 30 + Math.sin(t * 1.6 + b.id) * 3;
      g2(x, fy, 20, 0.6 * pulse); line(ctx, [x, y - 2, x, fy + 12], hexA(S.glow, 0.25), 3);
      poly(ctx, [x, fy - 13, x + 6.4, fy - 2, x, fy + 12, x - 6.4, fy - 2], '#bfe9ff', INK, 1); poly(ctx, [x, fy - 13, x - 6.4, fy - 2, x, fy + 12, x - 1, fy - 2], '#6fb8e8', null); line(ctx, [x + 1.6, fy - 8, x + 3.6, fy - 2.6], '#ffffff', 1);
      stones.filter(s => s.y >= y - 2).forEach(stone);
      poly(ctx, [x + 34, y + 3, x + 40, y, x + 40, y - 9, x + 34, y - 6], col.main, INK, 0.8);
    } else if (b.type === 'chapel') {
      dais(this, ctx, b.x + 0.04, b.y + 0.04, 1.92, '#b9b09a', 4);
      const hw = 27, hd = 13.5, h = 34, by = y + 3;
      box(ctx, x, by, hw, hd, h, '#c2b89e', '#ece4cc', null);
      courses(ctx, x, by, hw, hd, h, 8.5, 'rgba(90,70,40,0.22)');
      // corner buttresses
      for (const [bx2, by2, cc] of [[x - hw, by, '#a89e86'], [x, by + hd, '#d8cfb6'], [x + hw, by, '#d8cfb6']]) poly(ctx, [bx2 - 3, by2 + 1, bx2 + 3, by2 + 1, bx2 + 2.4, by2 - h + 6, bx2 - 2.4, by2 - h + 6], cc, INK, 0.9);
      // gilded dome on a drum
      poly(ctx, [x - hw - 2, by - h, x, by + hd - h + 1, x + hw + 2, by - h, x, by - hd - h - 1], '#d8cfb6', INK, 1.1);
      ctx.beginPath(); ctx.ellipse(x, by - h - 1, 20, 9, 0, 0, Math.PI); ctx.arc(x, by - h - 3, 20, Math.PI, 0); ctx.closePath();
      const dg = ctx.createLinearGradient(x - 20, 0, x + 20, 0); dg.addColorStop(0, '#a87a2a'); dg.addColorStop(0.55, '#e8bc52'); dg.addColorStop(0.8, '#fff0b0'); dg.addColorStop(1, '#d6a84a'); ctx.fillStyle = dg; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.strokeStyle = 'rgba(110,70,10,0.45)'; ctx.lineWidth = 0.9; for (const q of [-12, -5, 4, 12]) { ctx.beginPath(); ctx.moveTo(x + q, by - h + 6); ctx.quadraticCurveTo(x + q * 0.9, by - h - 14, x + q * 0.2, by - h - 22.6); ctx.stroke(); }
      line(ctx, [x, by - h - 23, x, by - h - 38], INK, 3); line(ctx, [x, by - h - 23, x, by - h - 38], '#e8bc52', 1.6);
      const sy = by - h - 40; ell(ctx, x, sy, 4.4, 4.4, '#fff0b0', INK, 0.9); ctx.strokeStyle = '#e8bc52'; ctx.lineWidth = 1.3; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + t * 0.4; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 5.6, sy + Math.sin(a) * 5.6); ctx.lineTo(x + Math.cos(a) * 8.6, sy + Math.sin(a) * 8.6); ctx.stroke(); }
      glow(ctx, x, sy, 16, S.glow, 0.6 * pulse);
      // arched door and stained-glass lancets
      const arch = (ax, ay, w, hh, skew, fill) => { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + w, ay + skew); ctx.lineTo(ax + w, ay + skew - hh); ctx.quadraticCurveTo(ax + w * 0.5, ay + skew * 0.5 - hh - w * 0.9, ax, ay - hh); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke(); };
      arch(x + 8, by + hd - 4, 11, 17, -5.5, '#5a3c24'); line(ctx, [x + 13.5, by + hd - 6.6, x + 13.5, by + hd - 28], 'rgba(0,0,0,0.4)', 0.9); ell(ctx, x + 15.6, by + hd - 13.6, 0.9, 0.9, '#e8bc52', null);
      for (const [dx, cc] of [[-21, '#e06a7a'], [-10, '#6aa8e8']]) { const wy = by + hd + dx * 0.5 - 9; arch(x + dx, wy, 6, 13, 3, cc); ctx.fillStyle = hexA(S.glow, 0.55); ctx.beginPath(); ctx.arc(x + dx + 3, wy - 8, 2, 0, 7); ctx.fill(); line(ctx, [x + dx + 3, wy + 1.4, x + dx + 3, wy - 14], 'rgba(22,12,18,0.6)', 0.7); }
      poly(ctx, [x + 22, by - h + 14, x + 26.4, by - h + 11.8, x + 26.4, by - h + 24, x + 22, by - h + 26.2], col.main, INK, 0.8);
      // shaft of dawn
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const lg = ctx.createLinearGradient(x, y - 150, x, y - 60); lg.addColorStop(0, hexA(S.glow, 0)); lg.addColorStop(1, hexA(S.glow, 0.24 * pulse));
      ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(x - 6, y - 150); ctx.lineTo(x + 6, y - 150); ctx.lineTo(x + 17, y - 60); ctx.lineTo(x - 17, y - 60); ctx.fill(); ctx.restore();
    }
    banner(ctx, x + 36, y + 6, 44, col, t + b.id, 1, 13);
  };
})();
