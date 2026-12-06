'use strict';
// ── isometric renderer: baked terrain, procedural sprites, effects ──
const PAD = 90; // headroom above the map for tall decorations

class Renderer {
  constructor(canvas, game) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.g = game; this.N = game.N;
    this.OX = this.N * TW / 2;
    this.parts = []; this.texts = []; this.rings = [];
    this.cam = { x: 0, y: 0, z: 1 };
    this.shake = 0; this.t = 0; this.selected = new Set(); this.hover = null;
    this.settings = { shake: true, bars: 'damaged' };
    this.bake();
  }
  // tile coords (float) → baked pixel coords
  w2b(x, y) { return { x: (x - y) * TW / 2 + this.OX, y: (x + y) * TH / 2 + PAD }; }
  b2w(bx, by) { const u = (bx - this.OX) / (TW / 2), v = (by - PAD) / (TH / 2); return { x: (u + v) / 2, y: (v - u) / 2 }; }
  s2b(sx, sy) { const c = this.cam; return { x: (sx - this.cv.clientWidth / 2) / c.z + c.x, y: (sy - this.cv.clientHeight / 2) / c.z + c.y }; }
  s2w(sx, sy) { const b = this.s2b(sx, sy); return this.b2w(b.x, b.y); }
  w2s(x, y) { const b = this.w2b(x, y), c = this.cam; return { x: (b.x - c.x) * c.z + this.cv.clientWidth / 2, y: (b.y - c.y) * c.z + this.cv.clientHeight / 2 }; }
  centerOn(x, y) { const b = this.w2b(x, y); this.cam.x = b.x; this.cam.y = b.y; this.clampCam(); }
  clampCam() {
    const W = this.N * TW, H = this.N * TH + PAD;
    this.cam.x = clamp(this.cam.x, 0, W); this.cam.y = clamp(this.cam.y, PAD * 0.5, H);
    this.cam.z = clamp(this.cam.z, 0.45, 2.2);
  }

  // ── terrain bake ──────────────────────────────────────────
  bake() {
    const g = this.g, N = this.N, B = BIOMES[g.biome], rng = mulberry32(g.cfg.seed * 3 + 1);
    const cv = document.createElement('canvas');
    cv.width = N * TW; cv.height = N * TH + PAD + 20;
    const c = cv.getContext('2d');
    this.terrainCv = cv;
    const col = t => B.col[t];
    const dia = (i, j, s = 1) => {
      const p = this.w2b(i + 0.5, j + 0.5), hw = TW / 2 * s, hh = TH / 2 * s;
      c.beginPath(); c.moveTo(p.x, p.y - hh); c.lineTo(p.x + hw, p.y); c.lineTo(p.x, p.y + hh); c.lineTo(p.x - hw, p.y); c.closePath();
      return p;
    };
    const tAt = (i, j) => (i < 0 || j < 0 || i >= N || j >= N) ? -1 : g.terr[j * N + i];
    const isWater = t => t === T.WATER || t === T.BRIDGE;
    const ground = t => t === T.BRIDGE ? T.WATER : t === T.CRAG ? T.HILL : t;
    // pass 1: base
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const t = ground(tAt(i, j));
      dia(i, j, 1.04); c.fillStyle = shade(col(t), (rng() - 0.5) * 0.12); c.fill();
    }
    // pass 2: soft blending blobs so tiles read as land, not grid
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const t = ground(tAt(i, j)); if (isWater(t)) continue;
      const p = this.w2b(i + 0.5, j + 0.5);
      for (let k = 0; k < 3; k++) {
        const x = p.x + (rng() - 0.5) * TW * 0.9, y = p.y + (rng() - 0.5) * TH * 0.9, r = 8 + rng() * 14;
        c.fillStyle = hexA(rgbToHex(shade(col(t), (rng() - 0.5) * 0.18)), 0.55);
        c.beginPath(); c.ellipse(x, y, r, r * 0.5, 0, 0, 7); c.fill();
      }
    }
    // pass 3: water body + shorelines
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const t = tAt(i, j); if (!isWater(t)) continue;
      const p = dia(i, j, 1.02);
      const wc = col(T.WATER);
      c.fillStyle = shade(wc, (rng() - 0.5) * 0.05); c.fill();
      if (B.river === 'lava') {
        c.strokeStyle = 'rgba(40,10,5,0.55)'; c.lineWidth = 1.5;
        for (let k = 0; k < 3; k++) { c.beginPath(); const x = p.x + (rng() - 0.5) * 40, y = p.y + (rng() - 0.5) * 14; c.moveTo(x, y); c.lineTo(x + (rng() - 0.5) * 18, y + (rng() - 0.5) * 8); c.lineTo(x + (rng() - 0.5) * 24, y + (rng() - 0.5) * 10); c.stroke(); }
      }
      // shore edges
      const edges = [[0, -1, 'tl'], [1, 0, 'tr'], [0, 1, 'br'], [-1, 0, 'bl']];
      for (const [dx, dy, e] of edges) {
        const nt = tAt(i + dx, j + dy); if (nt < 0 || isWater(nt)) continue;
        const a = this.w2b(i, j), b = this.w2b(i + 1, j), cc = this.w2b(i + 1, j + 1), d = this.w2b(i, j + 1);
        const seg = e === 'tl' ? [a, b] : e === 'tr' ? [b, cc] : e === 'br' ? [cc, d] : [d, a];
        // actually: dy=-1 neighbour shares edge a-b? (tile corners: a=(i,j) top, b=(i+1,j) right, c=(i+1,j+1) bottom, d=(i,j+1) left)
        const s2 = dy === -1 ? [a, b] : dx === 1 ? [b, cc] : dy === 1 ? [cc, d] : [d, a];
        c.strokeStyle = B.river === 'lava' ? 'rgba(255,190,80,0.8)' : 'rgba(230,240,230,0.55)'; c.lineWidth = 2.2;
        c.beginPath(); c.moveTo(s2[0].x, s2[0].y); c.lineTo(s2[1].x, s2[1].y); c.stroke();
        c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 5;
        c.beginPath(); c.moveTo(s2[0].x, s2[0].y + 3); c.lineTo(s2[1].x, s2[1].y + 3); c.stroke();
        void seg;
      }
    }
    // pass 4: decorations in depth order
    for (let s = 0; s < 2 * N - 1; s++) for (let i = 0; i < N; i++) {
      const j = s - i; if (j < 0 || j >= N) continue;
      const t = tAt(i, j), p = this.w2b(i + 0.5, j + 0.5);
      if (t === T.FOREST) { const n = 2 + (rng() < 0.5 ? 1 : 0); const pts = []; for (let k = 0; k < n; k++) pts.push({ x: p.x + (rng() - 0.5) * 34, y: p.y + (rng() - 0.5) * 14 }); pts.sort((a, b) => a.y - b.y); for (const q of pts) this.tree(c, q.x, q.y, B.tree, rng, col(T.FOREST)); }
      else if (t === T.HILL) this.hill(c, p.x, p.y, col(T.HILL), rng);
      else if (t === T.CRAG) this.crag(c, i, j, col(T.CRAG), rng);
      else if (t === T.SWAMP) this.swamp(c, p.x, p.y, col(T.SWAMP), rng, B);
      else if (t === T.SNOW) { for (let k = 0; k < 3; k++) { c.fillStyle = 'rgba(150,175,200,0.35)'; c.beginPath(); c.ellipse(p.x + (rng() - 0.5) * 34, p.y + (rng() - 0.5) * 12, 6 + rng() * 6, 2 + rng() * 2, 0, 0, 7); c.fill(); } }
      else if (t === T.ROAD) { for (let k = 0; k < 5; k++) { c.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.14)'; c.beginPath(); c.ellipse(p.x + (rng() - 0.5) * 30, p.y + (rng() - 0.5) * 12, 3 + rng() * 3, 1.5 + rng() * 1.5, 0, 0, 7); c.fill(); } }
      else if (t === T.BRIDGE) this.bridge(c, i, j, B);
      else if (t === T.GRASS) {
        for (let k = 0; k < 4; k++) { const x = p.x + (rng() - 0.5) * 40, y = p.y + (rng() - 0.5) * 16; c.strokeStyle = shade(col(T.GRASS), rng() < 0.5 ? 0.18 : -0.2); c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 1.5, y - 4); c.moveTo(x, y); c.lineTo(x + 1.5, y - 4); c.stroke(); }
        if (g.biome === 'verdant' && rng() < 0.12) { c.fillStyle = ['#f2e6a0', '#e89ac0', '#ffffff'][(rng() * 3) | 0]; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(p.x + (rng() - 0.5) * 30, p.y + (rng() - 0.5) * 12, 1.4, 0, 7); c.fill(); } }
        if (rng() < 0.05) { c.fillStyle = shade(col(T.CRAG), 0.1); c.beginPath(); c.ellipse(p.x + (rng() - 0.5) * 20, p.y, 4, 2.5, 0, 0, 7); c.fill(); }
      }
    }
    // map rim
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 3;
    const a = this.w2b(0, 0), b = this.w2b(N, 0), cc = this.w2b(N, N), d = this.w2b(0, N);
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(cc.x, cc.y); c.lineTo(d.x, d.y); c.closePath(); c.stroke();
    // minimap base
    const mm = document.createElement('canvas'); mm.width = 220; mm.height = 112;
    const mc = mm.getContext('2d'), ms = mm.width / (N * TW);
    mc.drawImage(cv, 0, PAD * 0 - 0, cv.width, cv.height, 0, -PAD * ms, mm.width, cv.height * ms);
    this.miniBase = mm; this.miniScale = ms;
    this.waterTiles = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (tAt(i, j) === T.WATER) this.waterTiles.push(j * N + i);
  }
  tree(c, x, y, kind, rng, base) {
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.ellipse(x + 3, y + 1, 9, 4, 0, 0, 7); c.fill();
    const h = 0.8 + rng() * 0.5;
    if (kind === 'pine') {
      c.fillStyle = '#4a3424'; c.fillRect(x - 1.5, y - 6 * h, 3, 7 * h);
      for (let k = 0; k < 3; k++) {
        const yy = y - 6 * h - k * 7 * h, w = (11 - k * 3) * h;
        c.fillStyle = shade(base, -0.1 + k * 0.08); c.beginPath(); c.moveTo(x - w, yy); c.lineTo(x, yy - 12 * h); c.lineTo(x + w, yy); c.closePath(); c.fill();
        c.fillStyle = 'rgba(240,248,255,0.75)'; c.beginPath(); c.moveTo(x - w * 0.5, yy - 6 * h); c.lineTo(x, yy - 12 * h); c.lineTo(x + w * 0.2, yy - 8 * h); c.closePath(); c.fill();
      }
    } else if (kind === 'dead') {
      c.strokeStyle = '#2a201c'; c.lineWidth = 2.5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 22 * h); c.moveTo(x, y - 12 * h); c.lineTo(x - 8 * h, y - 20 * h); c.moveTo(x, y - 16 * h); c.lineTo(x + 7 * h, y - 25 * h); c.moveTo(x - 4 * h, y - 16 * h); c.lineTo(x - 9 * h, y - 15 * h); c.stroke();
      c.fillStyle = 'rgba(255,120,40,0.25)'; c.beginPath(); c.ellipse(x, y, 6, 2.5, 0, 0, 7); c.fill();
    } else if (kind === 'scrub') {
      for (let k = 0; k < 3; k++) { c.fillStyle = shade(base, (rng() - 0.5) * 0.3); c.beginPath(); c.ellipse(x + (k - 1) * 5, y - 4 - rng() * 3, 6 * h, 4.5 * h, 0, 0, 7); c.fill(); }
    } else {
      c.fillStyle = '#4a3424'; c.fillRect(x - 2, y - 10 * h, 4, 11 * h);
      const blobs = kind === 'willow' ? [[0, -20, 11], [-6, -15, 8], [6, -15, 8]] : [[0, -22, 10], [-7, -16, 8], [7, -16, 8], [0, -14, 8]];
      for (const [dx, dy, r] of blobs) { c.fillStyle = shade(base, -0.12); c.beginPath(); c.arc(x + dx * h, y + dy * h, r * h, 0, 7); c.fill(); }
      for (const [dx, dy, r] of blobs) { c.fillStyle = shade(base, 0.15); c.beginPath(); c.arc(x + dx * h - 2, y + dy * h - 3, r * h * 0.55, 0, 7); c.fill(); }
      if (kind === 'willow') { c.strokeStyle = shade(base, -0.2); c.lineWidth = 1; for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(x + k * 4 * h, y - 16 * h); c.lineTo(x + k * 5 * h, y - 4 * h); c.stroke(); } }
    }
  }
  hill(c, x, y, base, rng) {
    for (let k = 0; k < 2; k++) {
      const xx = x + (rng() - 0.5) * 22, yy = y + (rng() - 0.5) * 8, r = 12 + rng() * 8;
      const gr = c.createRadialGradient(xx - r * 0.3, yy - r * 0.35, 2, xx, yy, r);
      gr.addColorStop(0, shade(base, 0.25)); gr.addColorStop(1, shade(base, -0.15));
      c.fillStyle = gr; c.beginPath(); c.ellipse(xx, yy - 3, r, r * 0.55, 0, Math.PI, 0); c.ellipse(xx, yy - 3, r, r * 0.25, 0, 0, Math.PI); c.fill();
    }
  }
  crag(c, i, j, base, rng) {
    const top = this.w2b(i, j), r = this.w2b(i + 1, j), b = this.w2b(i + 1, j + 1), l = this.w2b(i, j + 1);
    const h = 14 + rng() * 10;
    c.fillStyle = shade(base, -0.35); c.beginPath(); c.moveTo(l.x, l.y); c.lineTo(b.x, b.y); c.lineTo(b.x, b.y - h); c.lineTo(l.x, l.y - h); c.closePath(); c.fill();
    c.fillStyle = shade(base, -0.15); c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(r.x, r.y); c.lineTo(r.x, r.y - h); c.lineTo(b.x, b.y - h); c.closePath(); c.fill();
    c.fillStyle = shade(base, 0.12); c.beginPath(); c.moveTo(top.x, top.y - h); c.lineTo(r.x, r.y - h); c.lineTo(b.x, b.y - h); c.lineTo(l.x, l.y - h); c.closePath(); c.fill();
    for (let k = 0; k < 3; k++) {
      const x = lerp(l.x, r.x, 0.2 + rng() * 0.6), y = lerp(top.y, b.y, 0.3 + rng() * 0.4) - h;
      c.fillStyle = shade(base, (rng() - 0.3) * 0.4); c.beginPath(); c.moveTo(x - 6, y + 3); c.lineTo(x - 2, y - 7 - rng() * 6); c.lineTo(x + 5, y + 3); c.closePath(); c.fill();
    }
  }
  swamp(c, x, y, base, rng, B) {
    for (let k = 0; k < 2; k++) { c.fillStyle = hexA(rgbToHex(shade(B.col[T.WATER], -0.2)), 0.6); c.beginPath(); c.ellipse(x + (rng() - 0.5) * 26, y + (rng() - 0.5) * 10, 7 + rng() * 6, 3 + rng() * 2, 0, 0, 7); c.fill(); }
    c.strokeStyle = shade(base, 0.25); c.lineWidth = 1.2;
    for (let k = 0; k < 4; k++) { const xx = x + (rng() - 0.5) * 34, yy = y + (rng() - 0.5) * 12; c.beginPath(); c.moveTo(xx, yy); c.quadraticCurveTo(xx + 1, yy - 5, xx + (rng() - 0.5) * 4, yy - 9); c.stroke(); }
  }
  bridge(c, i, j, B) {
    const p = this.w2b(i + 0.5, j + 0.5);
    const wood = B.col[T.BRIDGE];
    c.save(); c.translate(p.x, p.y - 3);
    c.fillStyle = shade(wood, -0.35); c.beginPath(); c.moveTo(-TW / 2 + 4, 3); c.lineTo(0, TH / 2 + 1); c.lineTo(TW / 2 - 4, 3); c.lineTo(TW / 2 - 4, 7); c.lineTo(0, TH / 2 + 5); c.lineTo(-TW / 2 + 4, 7); c.closePath(); c.fill();
    c.fillStyle = wood; c.beginPath(); c.moveTo(0, -TH / 2 + 3); c.lineTo(TW / 2 - 4, 0 + 3); c.lineTo(0, TH / 2 + 1); c.lineTo(-TW / 2 + 4, 0 + 3); c.closePath(); c.fill();
    c.strokeStyle = shade(wood, -0.3); c.lineWidth = 1;
    for (let k = -3; k <= 3; k++) { c.beginPath(); c.moveTo(-TW / 4 + k * 4, -TH / 4 + 3 + k * 2); c.lineTo(TW / 4 + k * 4 - 8, TH / 4 + 3 + k * 2 - 4); c.stroke(); }
    c.restore();
  }

  // ── frame ──────────────────────────────────────────────────
  frame(dt, ui) {
    const g = this.g, ctx = this.ctx, cv = this.cv, dpr = Math.min(2, window.devicePixelRatio || 1);
    this.t += dt;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    this.ingest();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = BIOMES[g.biome].sky, gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, sky[0]); gr.addColorStop(1, sky[1]);
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    let sx = 0, sy = 0;
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 2); sx = (Math.random() - 0.5) * this.shake * 10; sy = (Math.random() - 0.5) * this.shake * 10; }
    const z = this.cam.z;
    ctx.setTransform(z * dpr, 0, 0, z * dpr, (W / 2 - this.cam.x * z + sx) * dpr, (H / 2 - this.cam.y * z + sy) * dpr);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.terrainCv, 0, 0);
    // view bounds in tiles
    const c0 = this.s2w(0, 0), c1 = this.s2w(W, 0), c2 = this.s2w(0, H), c3 = this.s2w(W, H);
    const vb = { x0: Math.floor(Math.min(c0.x, c1.x, c2.x, c3.x)) - 2, x1: Math.ceil(Math.max(c0.x, c1.x, c2.x, c3.x)) + 2, y0: Math.floor(Math.min(c0.y, c1.y, c2.y, c3.y)) - 2, y1: Math.ceil(Math.max(c0.y, c1.y, c2.y, c3.y)) + 4 };
    this.vb = vb;
    this.drawWater(ctx, vb);
    this.drawGroundMarks(ctx, ui);
    this.drawEntities(ctx, ui);
    this.drawProjectiles(ctx);
    this.drawParticles(ctx, dt);
    this.drawFog(ctx);
    this.drawOverlays(ctx, ui);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawTexts(ctx, dt);
    if (ui && ui.box) {
      const b = ui.box; ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(255,200,140,0.08)';
      ctx.fillRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      ctx.strokeRect(Math.min(b.x0, b.x1) + 0.5, Math.min(b.y0, b.y1) + 0.5, Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
    }
  }
  inView(x, y, m = 3) { const v = this.vb; return x >= v.x0 - m && x <= v.x1 + m && y >= v.y0 - m && y <= v.y1 + m; }
  drawWater(ctx, vb) {
    const N = this.N, lava = BIOMES[this.g.biome].river === 'lava', t = this.t;
    ctx.lineWidth = 1.2;
    for (const i of this.waterTiles) {
      const x = i % N, y = (i / N) | 0;
      if (x < vb.x0 || x > vb.x1 || y < vb.y0 || y > vb.y1) continue;
      const p = this.w2b(x + 0.5, y + 0.5);
      const ph = Math.sin(t * 1.3 + x * 0.7 + y * 0.4);
      if (lava) {
        ctx.fillStyle = `rgba(255,${150 + ph * 50 | 0},40,${0.12 + 0.1 * ph})`;
        ctx.beginPath(); ctx.ellipse(p.x + ph * 6, p.y, 14, 5, 0, 0, 7); ctx.fill();
      } else {
        ctx.strokeStyle = `rgba(220,240,255,${0.1 + 0.1 * ph})`;
        ctx.beginPath(); ctx.moveTo(p.x - 10 + ph * 4, p.y - 2); ctx.quadraticCurveTo(p.x + ph * 4, p.y - 5, p.x + 10 + ph * 4, p.y - 2); ctx.stroke();
      }
    }
  }
  diamond(ctx, x, y, w = 1, h = 1) { // tile-space rect → iso polygon
    const a = this.w2b(x, y), b = this.w2b(x + w, y), c = this.w2b(x + w, y + h), d = this.w2b(x, y + h);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath();
  }
  drawGroundMarks(ctx, ui) {
    const g = this.g, t = this.t;
    // plinths
    for (const pl of g.plinths) {
      if (pl.shrine || !this.inView(pl.x, pl.y)) continue;
      this.diamond(ctx, pl.x, pl.y, 2, 2); ctx.fillStyle = '#8d8676'; ctx.fill();
      this.diamond(ctx, pl.x + 0.12, pl.y + 0.12, 1.76, 1.76); ctx.fillStyle = '#a49d8b'; ctx.fill();
      ctx.strokeStyle = '#5c564a'; ctx.lineWidth = 2; this.diamond(ctx, pl.x, pl.y, 2, 2); ctx.stroke();
      const c = this.w2b(pl.x + 1, pl.y + 1);
      ctx.strokeStyle = `rgba(255,220,170,${0.35 + 0.15 * Math.sin(t * 2 + pl.x)})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, 26, 13, 0, 0, 7); ctx.stroke();
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + t * 0.2; ctx.fillStyle = 'rgba(255,220,170,0.5)'; ctx.fillRect(c.x + Math.cos(a) * 20 - 1.5, c.y + Math.sin(a) * 10 - 1.5, 3, 3); }
      if (ui && ui.plinthHover === g.plinths.indexOf(pl)) { ctx.strokeStyle = '#ffe2a0'; ctx.lineWidth = 2.5; this.diamond(ctx, pl.x, pl.y, 2, 2); ctx.stroke(); }
    }
    // forge mouths
    for (const P of g.players) {
      if (!P.mouth || P.defeated) continue;
      const m = P.mouth, pulse = 0.35 + 0.2 * Math.sin(t * 3);
      this.diamond(ctx, m.x, m.y); ctx.fillStyle = `rgba(255,70,80,${pulse})`; ctx.fill();
    }
    // ley fonts
    for (const f of g.fonts) {
      if (!g.explored[g.idx(f.x, f.y)]) continue;
      const c = this.w2b(f.x + 0.5, f.y + 0.5);
      const oc = f.owner >= 0 ? PLAYER_COLORS[f.owner].light : '#cfe8ff';
      ctx.fillStyle = 'rgba(40,60,90,0.7)'; ctx.beginPath(); ctx.ellipse(c.x, c.y, 30, 15, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = hexA(oc, 0.5 + 0.2 * Math.sin(t * 2)); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, 2.6 * TW / 2, 2.6 * TH / 2, 0, 0, 7); ctx.setLineDash([6, 6]); ctx.lineDashOffset = -t * 10; ctx.stroke(); ctx.setLineDash([]);
      if (f.capBy >= 0 && f.cap > 0) { ctx.strokeStyle = PLAYER_COLORS[f.capBy].main; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(c.x, c.y, 36, 18, 0, -Math.PI / 2, -Math.PI / 2 + f.cap * Math.PI * 2); ctx.stroke(); }
    }
    // relics lying on the field
    for (const r of g.relics) {
      if (!g.explored[g.idx(r.x, r.y)] || !this.inView(r.x, r.y)) continue;
      const c = this.w2b(r.x + 0.5, r.y + 0.5), R = RELICS[r.kind], bob = Math.sin(t * 2.4 + r.x * 1.7) * 2.5;
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(c.x, c.y + 2, 8, 4, 0, 0, 7); ctx.fill();
      const gl = ctx.createRadialGradient(c.x, c.y - 9, 1, c.x, c.y - 9, 20); gl.addColorStop(0, hexA(R.color, 0.5)); gl.addColorStop(1, hexA(R.color, 0));
      ctx.fillStyle = gl; ctx.fillRect(c.x - 20, c.y - 29, 40, 40);
      this.relicGlyph(ctx, c.x, c.y - 9 + bob, r.kind, 1);
    }
    // selection rings
    for (const id of this.selected) {
      const e = g.ents.get(id); if (!e) continue;
      const own = e.owner === g.human;
      ctx.strokeStyle = own ? '#9dff8a' : e.owner < 0 ? '#ffe08a' : '#ff7a6a'; ctx.lineWidth = 1.6;
      if (e.cls === 'unit') { const p = this.w2b(e.x, e.y), r = 13 * (e.def.big || 1); ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.5, 0, 0, 7); ctx.stroke(); }
      else { this.diamond(ctx, e.x - 0.1, e.y - 0.1, e.w + 0.2, e.h + 0.2); ctx.stroke(); }
    }
    // rally / waypoint pings
    for (let k = this.rings.length - 1; k >= 0; k--) {
      const r = this.rings[k]; r.t += 1 / 60; if (r.t > 0.7) { this.rings.splice(k, 1); continue; }
      const p = this.w2b(r.x, r.y), s = 1 - r.t / 0.7;
      ctx.strokeStyle = hexA(r.c, s); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.x, p.y, 18 * (1.4 - s * 0.6), 9 * (1.4 - s * 0.6), 0, 0, 7); ctx.stroke();
    }
    const P = g.players[g.human];
    if (P && P.rally && ui && ui.kilnSelected) {
      const p = this.w2b(P.rally.x + 0.5, P.rally.y + 0.5);
      ctx.strokeStyle = '#ffd08a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 26); ctx.stroke();
      ctx.fillStyle = P.color.main; ctx.beginPath(); ctx.moveTo(p.x, p.y - 26); ctx.lineTo(p.x + 14, p.y - 21); ctx.lineTo(p.x, p.y - 16); ctx.fill();
    }
  }
  drawEntities(ctx, ui) {
    const g = this.g, list = [];
    for (const b of g.blds) if (this.inView(b.x, b.y, 4) && g.visibleTo(g.human, b)) list.push({ d: b.x + b.y + b.w + b.h - 1.5, e: b });
    for (const u of g.units) if (this.inView(u.x, u.y) && g.visibleTo(g.human, u)) list.push({ d: u.x + u.y + (u.flier ? 1.5 : 0), e: u });
    list.sort((a, b) => a.d - b.d);
    for (const { e } of list) e.cls === 'unit' ? this.drawUnit(ctx, e) : this.drawBuilding(ctx, e);
    // overhead info
    for (const { e } of list) this.drawBars(ctx, e, ui);
  }
  relicGlyph(ctx, x, y, kind, s) {
    const R = RELICS[kind];
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(20,10,20,0.85)'; ctx.fillStyle = R.color;
    ctx.beginPath();
    if (kind === 'cache') { ctx.rect(-6, -3, 12, 8); ctx.moveTo(-6, -3); ctx.quadraticCurveTo(0, -9, 6, -3); }
    else if (kind === 'vial') { ctx.moveTo(-2, -8); ctx.lineTo(2, -8); ctx.lineTo(2, -3); ctx.lineTo(5, 4); ctx.lineTo(-5, 4); ctx.lineTo(-2, -3); ctx.closePath(); }
    else if (kind === 'storm') { ctx.moveTo(1, -8); ctx.lineTo(-5, 1); ctx.lineTo(-1, 1); ctx.lineTo(-2, 7); ctx.lineTo(5, -2); ctx.lineTo(1, -2); ctx.closePath(); }
    else if (kind === 'plate') { ctx.moveTo(0, -7); ctx.lineTo(6, -4); ctx.lineTo(5, 2); ctx.lineTo(0, 7); ctx.lineTo(-5, 2); ctx.lineTo(-6, -4); ctx.closePath(); }
    else { ctx.moveTo(-3, -7); ctx.lineTo(1, -7); ctx.lineTo(1, 1); ctx.lineTo(6, 3); ctx.lineTo(6, 6); ctx.lineTo(-3, 6); ctx.closePath(); }
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  drawBars(ctx, e, ui) {
    const g = this.g, sel = this.selected.has(e.id), hov = ui && ui.hoverId === e.id;
    if (e.cls === 'unit') {
      const p = this.w2b(e.x, e.y), lift = e.flier ? 30 : 0, h = 30 * (e.def.big || 1);
      if (e.kind === 'husk' && e.owner === g.human && (e.settled || e.charge > 0.5)) {
        const n = Math.floor(e.charge), y = p.y - lift - (e.settled ? 40 : 30);
        for (let k = 0; k < 10; k++) { ctx.fillStyle = k < n ? (n >= 10 ? '#ff4a6a' : '#e03050') : 'rgba(0,0,0,0.45)'; ctx.fillRect(p.x - 15 + k * 3, y, 2.4, 3.5); }
        if (e.awaiting) { ctx.fillStyle = '#ffd08a'; ctx.font = 'bold 12px sans-serif'; ctx.fillText('?', p.x - 3, y - 4); }
      }
      if (e.awaiting && e.kind === 'husk' && e.owner === g.human) { ctx.fillStyle = '#ffd08a'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('…', p.x, p.y - 46); ctx.textAlign = 'start'; }
      const show = sel || hov || (e.hp < e.maxhp && (this.settings.bars !== 'selected'));
      if (show) this.bar(ctx, p.x, p.y - lift - h - 8, 26 * Math.min(1.5, (e.def.big || 1)), e.hp / e.maxhp, e.owner);
      if (e.bind > 0) { ctx.strokeStyle = '#b98cff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(p.x, p.y, 11, 5, 0, 0, 7); ctx.stroke(); }
      const top = p.y - lift - h - 14;
      if (e.relic) this.relicGlyph(ctx, p.x + 12 * (e.def.big || 1), p.y - lift - h + 4, e.relic, 0.6);
      if (e.armorBuff > 0) { ctx.strokeStyle = 'rgba(190,225,255,0.85)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(p.x, p.y - lift - h * 0.45, 12 * (e.def.big || 1), h * 0.55, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
      if (e.fear > 0) { ctx.fillStyle = '#d0a0ff'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', p.x, top + Math.sin(this.t * 14) * 1.5); ctx.textAlign = 'start'; }
      else if (e.daze > 0) { for (let k = 0; k < 3; k++) { const a = this.t * 5 + k * 2.09; ctx.fillStyle = '#e8e0f0'; ctx.fillRect(p.x + Math.cos(a) * 7 - 1, top - 2 + Math.sin(a) * 2.5, 2.2, 2.2); } }
      if (e.poison > 0 && Math.random() < 0.25) this.parts.push({ x: p.x + (Math.random() - 0.5) * 10, y: p.y - lift - 12, vx: 0, vy: 14, life: 0.5, max: 0.5, c: '#8fe04a', r: 1.6 });
      if (e.haste > 0 && Math.random() < 0.3) this.parts.push({ x: p.x + (Math.random() - 0.5) * 10, y: p.y - 4, vx: 0, vy: -10, life: 0.4, max: 0.4, c: '#ffe27a', r: 1.5 });
    } else {
      const c = this.w2b(e.x + e.w / 2, e.y + e.h / 2);
      if (e.hp < e.maxhp || sel || hov) this.bar(ctx, c.x, c.y - (e.kind === 'kiln' ? 110 : 80), e.kind === 'kiln' ? 70 : 50, e.hp / e.maxhp, e.owner);
    }
  }
  bar(ctx, x, y, w, f, owner) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
    ctx.fillStyle = f > 0.6 ? '#6fdc5a' : f > 0.3 ? '#f2c84a' : '#ee4a3a'; ctx.fillRect(x - w / 2, y, w * clamp(f, 0, 1), 3);
    ctx.fillStyle = PLAYER_COLORS[owner]?.main || '#ccc'; ctx.fillRect(x - w / 2 - 1, y - 1, 2, 5);
  }

  // ── buildings ──────────────────────────────────────────────
  drawBuilding(ctx, b) {
    const t = this.t, col = PLAYER_COLORS[b.owner], c = this.w2b(b.x + b.w / 2, b.y + b.h / 2);
    ctx.save();
    if (b.raise < 1) {
      ctx.globalAlpha = 0.4 + 0.6 * b.raise;
      const gl = ctx.createRadialGradient(c.x, c.y - 30, 4, c.x, c.y - 30, 70);
      gl.addColorStop(0, hexA(SHRINES[b.type].glow, 0.5)); gl.addColorStop(1, hexA(SHRINES[b.type].glow, 0));
      ctx.fillStyle = gl; ctx.fillRect(c.x - 70, c.y - 100, 140, 140);
    }
    // footing shadow & platform
    this.diamond(ctx, b.x - 0.05, b.y - 0.05, b.w + 0.1, b.h + 0.1); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fill();
    if (b.kind === 'kiln') this.drawKiln(ctx, b, c, col, t);
    else this.drawShrine(ctx, b, c, col, t);
    if (b.hitFlash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,200,180,${b.hitFlash * 2})`; ctx.beginPath(); ctx.ellipse(c.x, c.y - 30, 50, 40, 0, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  drawKiln(ctx, b, c, col, t) {
    // stone dais
    this.diamond(ctx, b.x + 0.1, b.y + 0.1, 2.8, 2.8); ctx.fillStyle = '#4a4444'; ctx.fill();
    this.diamond(ctx, b.x + 0.35, b.y + 0.35, 2.3, 2.3); ctx.fillStyle = '#5c5552'; ctx.fill();
    const x = c.x, y = c.y + 6;
    // rune ring
    ctx.strokeStyle = hexA(col.light, 0.5); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(x, y, 72, 36, 0, 0, 7); ctx.stroke();
    for (let k = 0; k < 10; k++) {
      const a = k / 10 * Math.PI * 2 + t * 0.3, rx = x + Math.cos(a) * 72, ry = y + Math.sin(a) * 36;
      ctx.fillStyle = hexA(col.light, 0.7); ctx.save(); ctx.translate(rx, ry); ctx.rotate(a); ctx.fillRect(-3, -1, 6, 2); ctx.fillRect(-1, -4, 2, 8); ctx.restore();
    }
    // furnace body: tapered iron bell
    const pulse = 0.6 + 0.4 * Math.sin(t * 2.4);
    ctx.fillStyle = '#2b2627';
    ctx.beginPath(); ctx.moveTo(x - 40, y - 4); ctx.quadraticCurveTo(x - 44, y - 60, x - 18, y - 92); ctx.lineTo(x + 18, y - 92); ctx.quadraticCurveTo(x + 44, y - 60, x + 40, y - 4); ctx.quadraticCurveTo(x, y + 14, x - 40, y - 4); ctx.fill();
    ctx.fillStyle = '#3d3537';
    ctx.beginPath(); ctx.moveTo(x - 40, y - 4); ctx.quadraticCurveTo(x - 44, y - 60, x - 18, y - 92); ctx.lineTo(x - 4, y - 92); ctx.quadraticCurveTo(x - 20, y - 50, x - 14, y + 4); ctx.closePath(); ctx.fill();
    // iron bands
    ctx.strokeStyle = '#151213'; ctx.lineWidth = 3;
    for (const yy of [-20, -48, -74]) { ctx.beginPath(); ctx.ellipse(x, y + yy, 42 - (yy < -60 ? 16 : yy < -30 ? 4 : 0), 9, 0, 0, Math.PI); ctx.stroke(); }
    // chimney
    ctx.fillStyle = '#211d1e'; ctx.fillRect(x - 10, y - 116, 20, 26);
    ctx.fillStyle = '#3a3233'; ctx.fillRect(x - 13, y - 120, 26, 6);
    if (Math.random() < 0.25) this.parts.push({ x: x + (Math.random() - 0.5) * 8, y: y - 120, vx: (Math.random() - 0.3) * 8, vy: -18, life: 2.4, max: 2.4, c: 'rgba(60,50,55,0.5)', r: 5, smoke: true });
    // the heart: glowing mouth
    const gl = ctx.createRadialGradient(x, y - 38, 2, x, y - 38, 40);
    gl.addColorStop(0, `rgba(255,220,200,${pulse})`); gl.addColorStop(0.3, `rgba(255,40,70,${0.8 * pulse})`); gl.addColorStop(1, 'rgba(255,0,40,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y - 38, 40, 0, 7); ctx.fill();
    ctx.fillStyle = '#140c0e'; ctx.beginPath(); ctx.ellipse(x, y - 34, 14, 18, 0, 0, 7); ctx.fill();
    // beating heart
    const beat = 1 + 0.12 * Math.max(0, Math.sin(t * 5.2)) ** 8;
    ctx.save(); ctx.translate(x, y - 36); ctx.scale(beat, beat);
    ctx.fillStyle = '#ff2848'; ctx.beginPath(); ctx.moveTo(0, 8); ctx.bezierCurveTo(-12, -2, -8, -12, 0, -6); ctx.bezierCurveTo(8, -12, 12, -2, 0, 8); ctx.fill();
    ctx.fillStyle = 'rgba(255,200,210,0.8)'; ctx.beginPath(); ctx.arc(-4, -4, 2, 0, 7); ctx.fill();
    ctx.restore();
    // banners
    for (const s of [-1, 1]) {
      const bx = x + s * 46, by = y - 6;
      ctx.strokeStyle = '#1a1617'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - 58); ctx.stroke();
      const wv = Math.sin(t * 3 + s) * 3;
      ctx.fillStyle = col.main; ctx.beginPath(); ctx.moveTo(bx, by - 56); ctx.lineTo(bx + s * 16 + wv, by - 52); ctx.lineTo(bx + s * 14 + wv, by - 30); ctx.lineTo(bx + s * 7, by - 35); ctx.lineTo(bx, by - 28); ctx.closePath(); ctx.fill();
      ctx.fillStyle = col.dark; ctx.fillRect(bx + (s > 0 ? 3 : -9), by - 48, 6, 6);
    }
  }
  drawShrine(ctx, b, c, col, t) {
    const S = SHRINES[b.type], x = c.x, y = c.y + 4;
    this.diamond(ctx, b.x + 0.05, b.y + 0.05, 1.9, 1.9); ctx.fillStyle = '#7d776a'; ctx.fill();
    // team pennant stone
    const flag = () => { ctx.strokeStyle = '#222'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + 30, y); ctx.lineTo(x + 30, y - 46); ctx.stroke(); ctx.fillStyle = col.main; const wv = Math.sin(t * 3 + b.id) * 2; ctx.beginPath(); ctx.moveTo(x + 30, y - 46); ctx.lineTo(x + 44 + wv, y - 42); ctx.lineTo(x + 30, y - 36); ctx.fill(); };
    const glow = (cx, cy, r, a) => { const gl = ctx.createRadialGradient(cx, cy, 1, cx, cy, r); gl.addColorStop(0, hexA(S.glow, a)); gl.addColorStop(1, hexA(S.glow, 0)); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); };
    const pulse = 0.5 + 0.3 * Math.sin(t * 2 + b.id);
    if (b.type === 'ironhall') {
      // hall: box with gabled roof
      ctx.fillStyle = '#6d6a66'; ctx.beginPath(); ctx.moveTo(x - 34, y - 4); ctx.lineTo(x, y + 12); ctx.lineTo(x, y - 26); ctx.lineTo(x - 34, y - 42); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8a8680'; ctx.beginPath(); ctx.moveTo(x, y + 12); ctx.lineTo(x + 34, y - 4); ctx.lineTo(x + 34, y - 42); ctx.lineTo(x, y - 26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a3e48'; ctx.beginPath(); ctx.moveTo(x - 38, y - 40); ctx.lineTo(x - 4, y - 72); ctx.lineTo(x + 2, y - 24); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#525866'; ctx.beginPath(); ctx.moveTo(x - 4, y - 72); ctx.lineTo(x + 38, y - 40); ctx.lineTo(x + 2, y - 24); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2a2220'; ctx.beginPath(); ctx.moveTo(x + 12, y + 2); ctx.lineTo(x + 22, y - 3); ctx.lineTo(x + 22, y - 20); ctx.lineTo(x + 12, y - 15); ctx.closePath(); ctx.fill();
      glow(x + 17, y - 10, 12, 0.5 * pulse);
      // crossed spears emblem
      ctx.strokeStyle = '#d8d0c0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 24, y - 12); ctx.lineTo(x - 10, y - 30); ctx.moveTo(x - 10, y - 12); ctx.lineTo(x - 24, y - 30); ctx.stroke();
    } else if (b.type === 'grove') {
      glow(x, y - 10, 30, 0.6 * pulse);
      ctx.fillStyle = '#6c6458'; ctx.beginPath(); ctx.ellipse(x, y - 2, 12, 6, 0, 0, 7); ctx.fill();
      ctx.fillStyle = hexA(S.glow, 0.8); ctx.beginPath(); ctx.ellipse(x, y - 4, 7, 3, 0, 0, 7); ctx.fill();
      const pos = [[-26, -6], [-10, -16], [12, -16], [26, -6], [-18, 8], [18, 8]];
      for (const [dx, dy] of pos.sort((a, b) => a[1] - b[1])) {
        const tx = x + dx, ty = y + dy;
        ctx.fillStyle = '#4a3424'; ctx.fillRect(tx - 2, ty - 18, 4, 18);
        ctx.strokeStyle = '#3a2a1c'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(tx, ty - 10); ctx.quadraticCurveTo(tx + 8, ty - 14, tx + 6, ty - 22); ctx.stroke();
        ctx.fillStyle = '#2f5a26'; ctx.beginPath(); ctx.arc(tx, ty - 26, 11, 0, 7); ctx.fill();
        ctx.fillStyle = '#4f8a3a'; ctx.beginPath(); ctx.arc(tx - 3, ty - 29, 6, 0, 7); ctx.fill();
      }
      for (let k = 0; k < 3; k++) { const a = t * 0.8 + k * 2.1; ctx.fillStyle = hexA(S.glow, 0.8); ctx.beginPath(); ctx.arc(x + Math.cos(a) * 18, y - 20 + Math.sin(a * 1.3) * 6, 1.8, 0, 7); ctx.fill(); }
    } else if (b.type === 'barrow') {
      const gr = ctx.createRadialGradient(x - 10, y - 30, 4, x, y - 10, 46);
      gr.addColorStop(0, '#6a6450'); gr.addColorStop(1, '#3a3628');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, y - 4, 40, 22, 0, Math.PI, 0); ctx.ellipse(x, y - 4, 40, 12, 0, 0, Math.PI); ctx.fill();
      ctx.fillStyle = '#4c6a38'; ctx.beginPath(); ctx.ellipse(x - 6, y - 22, 24, 6, -0.1, Math.PI, 0); ctx.fill();
      // stone door
      ctx.fillStyle = '#9a9488'; ctx.fillRect(x + 4, y - 22, 4, 22); ctx.fillRect(x + 22, y - 26, 4, 22); ctx.fillRect(x + 2, y - 28, 26, 5);
      ctx.fillStyle = '#100c14'; ctx.fillRect(x + 8, y - 23, 14, 22);
      glow(x + 15, y - 12, 16, 0.7 * pulse);
      if (Math.random() < 0.08) this.parts.push({ x: x + 15, y: y - 12, vx: (Math.random() - 0.5) * 10, vy: -12, life: 1.6, max: 1.6, c: hexA(S.glow, 0.6), r: 3 });
      // grave markers
      for (const [dx, dy] of [[-26, -2], [-16, 6]]) { ctx.fillStyle = '#8a8478'; ctx.fillRect(x + dx - 3, y + dy - 12, 6, 12); ctx.beginPath(); ctx.arc(x + dx, y + dy - 12, 3, Math.PI, 0); ctx.fill(); }
    } else if (b.type === 'glyph') {
      glow(x, y - 10, 34, 0.45 * pulse);
      ctx.strokeStyle = hexA(S.glow, 0.6); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, y, 18, 9, 0, 0, 7); ctx.stroke();
      const n = 7;
      const stones = [];
      for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; stones.push({ x: x + Math.cos(a) * 30, y: y + Math.sin(a) * 15, k }); }
      stones.sort((a, b) => a.y - b.y);
      for (const s of stones) {
        const h = 26 + (s.k % 3) * 6;
        ctx.fillStyle = '#4e5560'; ctx.beginPath(); ctx.moveTo(s.x - 5, s.y); ctx.lineTo(s.x - 4, s.y - h); ctx.lineTo(s.x + 3, s.y - h - 3); ctx.lineTo(s.x + 5, s.y); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#6d7684'; ctx.fillRect(s.x - 4, s.y - h, 3, h);
        ctx.fillStyle = hexA(S.glow, 0.5 + 0.5 * Math.sin(t * 3 + s.k)); ctx.fillRect(s.x - 1, s.y - h * 0.6, 2, 6);
      }
      for (let k = 0; k < 4; k++) { const a = t * 0.9 + k * 1.57; ctx.fillStyle = hexA(S.glow, 0.85); ctx.font = '10px serif'; ctx.fillText('ᚱᛟᚾᛉ'[k], x + Math.cos(a) * 12 - 3, y - 34 + Math.sin(a) * 4); }
    } else if (b.type === 'chapel') {
      ctx.fillStyle = '#c9c0a8'; ctx.beginPath(); ctx.moveTo(x - 26, y - 2); ctx.lineTo(x, y + 10); ctx.lineTo(x, y - 30); ctx.lineTo(x - 26, y - 42); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e6dec8'; ctx.beginPath(); ctx.moveTo(x, y + 10); ctx.lineTo(x + 26, y - 2); ctx.lineTo(x + 26, y - 42); ctx.lineTo(x, y - 30); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d6a84a'; ctx.beginPath(); ctx.ellipse(x, y - 40, 22, 10, 0, Math.PI, 0); ctx.arc(x, y - 44, 17, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#f2d27a'; ctx.beginPath(); ctx.arc(x - 5, y - 50, 5, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d6a84a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - 61); ctx.lineTo(x, y - 74); ctx.moveTo(x - 5, y - 69); ctx.lineTo(x + 5, y - 69); ctx.stroke();
      ctx.fillStyle = hexA(S.glow, 0.85); ctx.beginPath(); ctx.moveTo(x + 10, y - 6); ctx.lineTo(x + 18, y - 10); ctx.lineTo(x + 18, y - 24); ctx.quadraticCurveTo(x + 14, y - 30, x + 10, y - 20); ctx.closePath(); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      const lg = ctx.createLinearGradient(x, y - 120, x, y - 40); lg.addColorStop(0, hexA(S.glow, 0)); lg.addColorStop(1, hexA(S.glow, 0.22 * pulse));
      ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(x - 6, y - 120); ctx.lineTo(x + 6, y - 120); ctx.lineTo(x + 16, y - 44); ctx.lineTo(x - 16, y - 44); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    flag();
  }

  // ── units ──────────────────────────────────────────────────
  drawUnit(ctx, u) {
    const p = this.w2b(u.x, u.y), col = PLAYER_COLORS[u.owner];
    const big = u.def.big || 1;
    const bob = u.moving ? Math.abs(Math.sin(u.anim * 2)) * 1.5 : 0;
    const fly = u.flier ? 28 + Math.sin(this.t * 3 + u.id) * 3 : 0;
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, 10 * big * (u.flier ? 0.8 : 1), 4.5 * big, 0, 0, 7); ctx.fill();
    ctx.save();
    ctx.translate(p.x + (u.lunge > 0 ? u.face * 3 : 0), p.y - bob - fly);
    if (u.xform) {
      const f = u.xform.t / u.xform.total;
      ctx.globalCompositeOperation = 'lighter';
      const gl = ctx.createRadialGradient(0, -14, 1, 0, -14, 24); gl.addColorStop(0, `rgba(255,255,255,${0.7 * f})`); gl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, -14, 24, 0, 7); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      if (f > 0.5 && !u.xform.back) { ctx.globalAlpha = (f - 0.5) * 2; this.sprite(ctx, u.xform.form, col, u, big); ctx.globalAlpha = 1 - (f - 0.5) * 2; }
      this.sprite(ctx, u.xform.back && f > 0.5 ? 'husk' : u.kind, col, u, big);
      ctx.globalAlpha = 1;
    } else this.sprite(ctx, u.kind, col, u, big);
    if (u.hitFlash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,180,160,${u.hitFlash * 3})`; ctx.beginPath(); ctx.ellipse(0, -14 * big, 10 * big, 14 * big, 0, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  sprite(ctx, kind, col, u, big) {
    const f = u.face, a = u.anim, step = u.moving ? Math.sin(a * 2) : 0;
    ctx.save(); ctx.scale(f, 1);
    const S = (fn) => fn();
    const legs = (c, h = 8, w = 3) => { ctx.fillStyle = c; ctx.fillRect(-4, -h, w, h - step * 2); ctx.fillRect(1, -h, w, h + step * 2 - 0.5); };
    const head = (c, y, r = 4) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, y, r, 0, 7); ctx.fill(); };
    const body = (c, y0, y1, w0, w1) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(-w0, y0); ctx.lineTo(w0, y0); ctx.lineTo(w1, y1); ctx.lineTo(-w1, y1); ctx.closePath(); ctx.fill(); };
    const skin = '#e0b48c';
    switch (kind) {
      case 'husk': {
        if (u.settled && !u.xform) {
          // wardstone obelisk: tapered fired clay with a filling rune
          const ch = u.charge / ECON.huskCap;
          ctx.fillStyle = '#7a4a2a'; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.lineTo(5, -30); ctx.lineTo(0, -36); ctx.lineTo(-5, -30); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#a2643a'; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(0, 0); ctx.lineTo(0, -36); ctx.lineTo(-5, -30); ctx.closePath(); ctx.fill();
          ctx.fillStyle = col.main; ctx.fillRect(-8, -6, 16, 3);
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = `rgba(255,40,70,${0.25 + 0.75 * ch})`;
          ctx.beginPath(); ctx.moveTo(0, -27); ctx.lineTo(3, -20); ctx.lineTo(0, -12); ctx.lineTo(-3, -20); ctx.closePath(); ctx.fill();
          if (ch >= 1) { const gl = ctx.createRadialGradient(0, -20, 1, 0, -20, 14); gl.addColorStop(0, 'rgba(255,60,90,0.6)'); gl.addColorStop(1, 'rgba(255,60,90,0)'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, -20, 14, 0, 7); ctx.fill(); }
          ctx.globalCompositeOperation = 'source-over';
        } else {
          legs('#8a5430', 7, 4);
          ctx.fillStyle = '#b0703f'; ctx.beginPath(); ctx.ellipse(0, -14, 8, 9, 0, 0, 7); ctx.fill();
          ctx.fillStyle = '#c98a55'; ctx.beginPath(); ctx.ellipse(-2, -17, 4, 5, 0, 0, 7); ctx.fill();
          ctx.fillStyle = '#8a5430'; ctx.fillRect(-10, -16 + step, 3, 8); ctx.fillRect(7, -16 - step, 3, 8);
          ctx.fillStyle = '#b0703f'; ctx.beginPath(); ctx.arc(0, -25, 5, 0, 7); ctx.fill();
          ctx.fillStyle = '#ff3a5a'; ctx.fillRect(0, -26, 4, 1.6);
          ctx.fillStyle = col.main; ctx.fillRect(-6, -10, 12, 2);
        }
        break;
      }
      case 'bulwark': {
        ctx.fillStyle = '#6a5f54'; ctx.beginPath(); ctx.moveTo(-14, -2); ctx.lineTo(0, 5); ctx.lineTo(0, -19); ctx.lineTo(-14, -26); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#857a6c'; ctx.beginPath(); ctx.moveTo(0, 5); ctx.lineTo(14, -2); ctx.lineTo(14, -26); ctx.lineTo(0, -19); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#a59a88'; ctx.beginPath(); ctx.moveTo(-14, -26); ctx.lineTo(0, -33); ctx.lineTo(14, -26); ctx.lineTo(0, -19); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-14, -14); ctx.lineTo(0, -7); ctx.lineTo(14, -14); ctx.moveTo(-7, -22); ctx.lineTo(-7, -10); ctx.moveTo(7, -10); ctx.lineTo(7, -22); ctx.stroke();
        ctx.fillStyle = col.main; ctx.fillRect(-3, -17, 6, 8);
        break;
      }
      case 'pikeman': {
        legs('#4a3a30');
        body(col.main, -18, -7, 5, 6);
        ctx.fillStyle = '#8a8e96'; ctx.fillRect(-5, -18, 10, 3);
        head(skin, -21);
        ctx.fillStyle = '#9aa0a8'; ctx.beginPath(); ctx.ellipse(0, -23, 6.5, 2.2, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(0, -23, 4, Math.PI, 0); ctx.fill();
        ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(-6, -2); ctx.lineTo(10, -40); ctx.stroke();
        ctx.fillStyle = '#d0d4da'; ctx.beginPath(); ctx.moveTo(10, -40); ctx.lineTo(9, -46); ctx.lineTo(12.5, -40); ctx.fill();
        ctx.fillStyle = col.dark; ctx.beginPath(); ctx.ellipse(-6, -13, 4, 6, 0, 0, 7); ctx.fill();
        ctx.fillStyle = col.light; ctx.fillRect(-7, -14, 2, 2);
        break;
      }
      case 'archer': {
        legs('#3a3024');
        body('#4a5a30', -18, -7, 4.5, 5.5);
        ctx.fillStyle = col.main; ctx.fillRect(-5, -12, 10, 2);
        head(skin, -21);
        ctx.fillStyle = '#3e4c28'; ctx.beginPath(); ctx.arc(0, -22, 5, Math.PI * 0.9, Math.PI * 2.1); ctx.lineTo(-4, -16); ctx.fill();
        ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(5, -15, 10, -1.2, 1.2); ctx.stroke();
        ctx.strokeStyle = '#ddd'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(5 + 10 * Math.cos(-1.2), -15 + 10 * Math.sin(-1.2)); ctx.lineTo(5 + 10 * Math.cos(1.2), -15 + 10 * Math.sin(1.2)); ctx.stroke();
        ctx.fillStyle = '#6b4a2a'; ctx.fillRect(-6, -20, 3, 9);
        break;
      }
      case 'knight': {
        // horse
        const gl = u.moving ? Math.sin(a * 2.5) * 3 : 0;
        ctx.fillStyle = '#e8e0d0';
        ctx.fillRect(-10 + gl * 0.5, -9, 2.5, 9); ctx.fillRect(-6 - gl * 0.5, -9, 2.5, 9); ctx.fillRect(6 + gl * 0.5, -9, 2.5, 9); ctx.fillRect(10 - gl * 0.5, -9, 2.5, 9);
        ctx.beginPath(); ctx.ellipse(0, -12, 13, 6, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.moveTo(9, -14); ctx.lineTo(16, -24); ctx.lineTo(20, -22); ctx.lineTo(14, -11); ctx.fill();
        ctx.fillStyle = col.main; ctx.beginPath(); ctx.moveTo(-12, -14); ctx.lineTo(10, -14); ctx.lineTo(8, -6); ctx.lineTo(-10, -6); ctx.fill();
        ctx.fillStyle = '#c9b27a'; ctx.fillRect(-14, -16, 3, 7);
        // rider
        body('#c8ccd2', -28, -16, 4, 5);
        ctx.fillStyle = '#d6dae0'; ctx.beginPath(); ctx.arc(0, -31, 4, 0, 7); ctx.fill();
        ctx.fillStyle = col.main; ctx.fillRect(-1, -38, 2, 5);
        ctx.strokeStyle = '#d6a84a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-4, -20); ctx.lineTo(24, -30); ctx.stroke();
        ctx.fillStyle = col.light; ctx.beginPath(); ctx.moveTo(6, -24); ctx.lineTo(12, -26); ctx.lineTo(8, -20); ctx.fill();
        break;
      }
      case 'ironclad': {
        ctx.scale(big, big);
        legs('#5a5e66', 9, 4);
        body('#7a808a', -22, -8, 7, 7);
        ctx.fillStyle = col.main; ctx.fillRect(-6, -16, 12, 4);
        ctx.fillStyle = '#9aa0aa'; ctx.beginPath(); ctx.arc(-7, -21, 4, 0, 7); ctx.arc(7, -21, 4, 0, 7); ctx.fill();
        ctx.fillStyle = '#8a909a'; ctx.fillRect(-4.5, -31, 9, 9); ctx.fillStyle = '#222'; ctx.fillRect(-3, -27, 6, 1.5);
        ctx.fillStyle = col.light; ctx.fillRect(-1, -35, 2, 4);
        ctx.strokeStyle = '#5a3a20'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(6, -12); ctx.lineTo(12, -30); ctx.stroke();
        ctx.fillStyle = '#6a7078'; ctx.fillRect(8, -36, 9, 7);
        break;
      }
      case 'mender': case 'runeseer': case 'lantern': {
        const robe = u.def.robe;
        body(robe, -20, 0, 4, 7.5);
        ctx.fillStyle = shade(robe, -0.25); ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(7.5, 0); ctx.lineTo(1, 0); ctx.fill();
        ctx.fillStyle = col.main; ctx.fillRect(-5, -11, 10, 2);
        head(skin, -23);
        ctx.fillStyle = shade(robe, -0.1); ctx.beginPath(); ctx.arc(0, -24, 5, Math.PI, 0); ctx.lineTo(5, -20); ctx.lineTo(-5, -20); ctx.fill();
        if (kind === 'mender') {
          ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(8, 0); ctx.quadraticCurveTo(10, -18, 8, -34); ctx.stroke();
          ctx.fillStyle = '#7ad04a'; for (const [dx, dy] of [[6, -34], [11, -32], [8, -38]]) { ctx.beginPath(); ctx.ellipse(dx, dy, 3, 1.6, 0.6, 0, 7); ctx.fill(); }
        } else if (kind === 'runeseer') {
          ctx.strokeStyle = '#3a2a1c'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(7, -28); ctx.stroke();
          const ob = Math.sin(this.t * 3 + u.id) * 2;
          ctx.globalCompositeOperation = 'lighter';
          const gl = ctx.createRadialGradient(11, -30 + ob, 0, 11, -30 + ob, 8); gl.addColorStop(0, 'rgba(200,240,255,1)'); gl.addColorStop(1, 'rgba(60,160,255,0)');
          ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(11, -30 + ob, 8, 0, 7); ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
        } else {
          ctx.strokeStyle = '#5a4a30'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(4, -14); ctx.lineTo(10, -22); ctx.stroke();
          ctx.fillStyle = '#d6a84a'; ctx.fillRect(8, -21, 5, 7);
          ctx.globalCompositeOperation = 'lighter';
          const gl = ctx.createRadialGradient(10.5, -17, 0, 10.5, -17, 12); gl.addColorStop(0, 'rgba(255,245,180,0.95)'); gl.addColorStop(1, 'rgba(255,220,120,0)');
          ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(10.5, -17, 12, 0, 7); ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
        }
        break;
      }
      case 'moth': {
        const fl = Math.sin(this.t * 14 + u.id) * 0.5 + 0.5;
        ctx.fillStyle = '#7a6a8a';
        for (const s of [-1, 1]) {
          ctx.save(); ctx.scale(s, 1);
          ctx.fillStyle = '#8a7a9a'; ctx.beginPath(); ctx.ellipse(10, -16 - fl * 4, 13, 7 + fl * 3, -0.5 - fl * 0.4, 0, 7); ctx.fill();
          ctx.fillStyle = '#a89ab8'; ctx.beginPath(); ctx.ellipse(8, -8, 8, 4.5, 0.4, 0, 7); ctx.fill();
          ctx.fillStyle = col.light; ctx.beginPath(); ctx.arc(12, -17 - fl * 4, 2.5, 0, 7); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#4a3a50'; ctx.beginPath(); ctx.ellipse(0, -11, 3.5, 9, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = '#4a3a50'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(1, -19); ctx.quadraticCurveTo(6, -26, 9, -24); ctx.moveTo(-1, -19); ctx.quadraticCurveTo(2, -28, 5, -27); ctx.stroke();
        body(col.main, -24, -16, 2.5, 3.5); head(skin, -26, 3);
        ctx.strokeStyle = '#ccc'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(2, -21); ctx.lineTo(10, -30); ctx.stroke();
        break;
      }
      case 'bonewalker': {
        ctx.strokeStyle = '#e6e0cc'; ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-2, -9); ctx.lineTo(-3 - step, 0); ctx.moveTo(2, -9); ctx.lineTo(3 + step, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, -20); ctx.stroke();
        ctx.lineWidth = 1.2; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(-4, -18 + k * 3); ctx.lineTo(4, -18 + k * 3); ctx.stroke(); }
        ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-4, -19); ctx.lineTo(-7, -11 + step); ctx.moveTo(4, -19); ctx.lineTo(8, -14); ctx.stroke();
        ctx.fillStyle = '#efe8d4'; ctx.beginPath(); ctx.arc(0, -24, 4.5, 0, 7); ctx.fill(); ctx.fillRect(-2.5, -21, 5, 3);
        ctx.fillStyle = '#c48cff'; ctx.fillRect(-2.5, -25, 1.6, 1.6); ctx.fillRect(1, -25, 1.6, 1.6);
        ctx.strokeStyle = '#7a6a5a'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(8, -14); ctx.lineTo(13, -24); ctx.stroke();
        ctx.fillStyle = col.main; ctx.fillRect(-4, -13, 8, 2);
        ctx.lineCap = 'butt';
        break;
      }
      case 'shade': {
        ctx.globalAlpha *= 0.85;
        const w = Math.sin(this.t * 4 + u.id) * 2;
        const gr = ctx.createLinearGradient(0, -30, 0, 2); gr.addColorStop(0, '#2a2236'); gr.addColorStop(1, 'rgba(40,30,60,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(-7, -20); ctx.quadraticCurveTo(-9, -6, -6 + w, 2); ctx.lineTo(-2, -4); ctx.lineTo(1 - w, 2); ctx.lineTo(4, -4); ctx.lineTo(7 + w, 1); ctx.quadraticCurveTo(9, -10, 7, -20); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2a2236'; ctx.beginPath(); ctx.arc(0, -23, 7, Math.PI, 0); ctx.lineTo(7, -18); ctx.lineTo(-7, -18); ctx.fill();
        ctx.fillStyle = '#c48cff'; ctx.shadowColor = '#c48cff'; ctx.shadowBlur = 6; ctx.fillRect(-3, -22, 2, 2); ctx.fillRect(2, -22, 2, 2); ctx.shadowBlur = 0;
        ctx.strokeStyle = '#3a3048'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(5, -16); ctx.quadraticCurveTo(14, -16, 14, -8); ctx.stroke();
        ctx.fillStyle = col.main; ctx.fillRect(-4, -13, 8, 1.6);
        ctx.globalAlpha = 1;
        break;
      }
      case 'wyrm': {
        const fl = Math.sin(this.t * 6 + u.id);
        ctx.fillStyle = '#4a5240';
        for (const s of [-1, 1]) { ctx.save(); ctx.scale(s, 1); ctx.beginPath(); ctx.moveTo(2, -16); ctx.lineTo(22, -30 - fl * 8); ctx.lineTo(18, -16 - fl * 3); ctx.lineTo(24, -12 - fl * 2); ctx.lineTo(8, -10); ctx.closePath(); ctx.fill(); ctx.restore(); }
        ctx.strokeStyle = '#5e6650'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-16, -6 + fl); ctx.quadraticCurveTo(-6, -18, 4, -12); ctx.quadraticCurveTo(12, -8, 14, -18); ctx.stroke();
        ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-16, -6 + fl); ctx.lineTo(-22, -2 - fl); ctx.stroke();
        ctx.fillStyle = '#6e7660'; ctx.beginPath(); ctx.ellipse(16, -20, 6, 4, -0.3, 0, 7); ctx.fill();
        ctx.fillStyle = '#c8f05a'; ctx.fillRect(17, -22, 2, 2);
        ctx.fillStyle = '#d8d0b8'; for (let k = 0; k < 4; k++) ctx.fillRect(-10 + k * 5, -15 + Math.abs(k - 1.5), 2, 2);
        ctx.fillStyle = col.main; ctx.fillRect(-2, -16, 5, 3);
        ctx.lineCap = 'butt';
        break;
      }
      case 'mudwright': {
        ctx.scale(big, big);
        legs('#5a4030', 7, 4);
        body('#8a6a48', -18, -6, 6, 7);
        ctx.fillStyle = col.main; ctx.fillRect(-6, -12, 12, 2.5);
        head(skin, -21, 4.5);
        ctx.fillStyle = '#6a5038'; ctx.beginPath(); ctx.ellipse(0, -24, 6, 2, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#a05a32'; ctx.beginPath(); ctx.arc(-7, -10, 5, 0, 7); ctx.fill();
        ctx.strokeStyle = '#4a3020'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(5, -16); ctx.lineTo(12, -28); ctx.lineTo(16, -22); ctx.stroke();
        ctx.fillStyle = '#b07040'; ctx.beginPath(); ctx.arc(16, -22, 2.5, 0, 7); ctx.fill();
        break;
      }
      case 'colossus': {
        ctx.scale(big, big);
        ctx.fillStyle = '#3a3a40'; ctx.fillRect(-7, -9, 5, 9 - step); ctx.fillRect(2, -9, 5, 9 + step);
        ctx.fillStyle = '#4a4a52'; ctx.beginPath(); ctx.moveTo(-10, -8); ctx.lineTo(10, -8); ctx.lineTo(12, -24); ctx.lineTo(0, -28); ctx.lineTo(-12, -24); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#5c5c66'; ctx.beginPath(); ctx.moveTo(-10, -8); ctx.lineTo(0, -8); ctx.lineTo(0, -28); ctx.lineTo(-12, -24); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#4a4a52'; ctx.beginPath(); ctx.arc(-13, -22, 5, 0, 7); ctx.arc(13, -22, 5, 0, 7); ctx.fill();
        ctx.fillRect(-17, -20, 5, 12); ctx.fillRect(12, -20, 5, 12);
        ctx.fillStyle = '#55555e'; ctx.beginPath(); ctx.moveTo(-5, -28); ctx.lineTo(5, -28); ctx.lineTo(4, -35); ctx.lineTo(-4, -35); ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(255,120,60,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-6, -22); ctx.lineTo(-2, -16); ctx.lineTo(-4, -11); ctx.moveTo(4, -24); ctx.lineTo(6, -17); ctx.stroke();
        ctx.fillStyle = '#ff9a4a'; ctx.fillRect(-3, -33, 2, 1.5); ctx.fillRect(1, -33, 2, 1.5);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = col.main; ctx.fillRect(-6, -14, 12, 2);
        break;
      }
      case 'seraph': {
        const fl = Math.sin(this.t * 5 + u.id) * 0.5 + 0.5;
        for (const s of [-1, 1]) {
          ctx.save(); ctx.scale(s, 1);
          ctx.fillStyle = '#f4efe2'; ctx.beginPath(); ctx.moveTo(2, -20); ctx.quadraticCurveTo(18, -34 - fl * 6, 24, -26 - fl * 6); ctx.quadraticCurveTo(16, -22, 18, -12); ctx.quadraticCurveTo(10, -14, 2, -14); ctx.fill();
          ctx.strokeStyle = '#d8cfb8'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(6, -18); ctx.lineTo(18, -24 - fl * 4); ctx.moveTo(6, -16); ctx.lineTo(16, -16); ctx.stroke();
          ctx.restore();
        }
        body('#f2e8d0', -20, 0, 3.5, 6);
        ctx.fillStyle = col.main; ctx.fillRect(-4, -12, 8, 2);
        head(skin, -23);
        ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(0, -29, 5, 1.6, 0, 0, 7); ctx.stroke();
        ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(4, -14); ctx.lineTo(12, -30); ctx.stroke();
        break;
      }
      default: { legs('#444'); body(col.main, -18, -7, 5, 6); head(skin, -21); }
    }
    void S;
    ctx.restore();
  }

  // ── projectiles & particles ───────────────────────────────
  drawProjectiles(ctx) {
    const g = this.g;
    for (const p of g.projs) {
      if (g.human >= 0 && !g.vis[g.idx(clamp(p.x | 0, 0, this.N - 1), clamp(p.y | 0, 0, this.N - 1))]) continue;
      const a = this.w2b(p.x, p.y);
      const total = Math.max(0.01, dist(p.sx, p.sy, p.tx, p.ty)), prog = clamp(1 - dist(p.x, p.y, p.tx, p.ty) / total, 0, 1);
      const h = p.kind === 'boulder' ? 18 + Math.sin(prog * Math.PI) * 40 : 16;
      const y = a.y - h;
      if (p.kind === 'arrow' || p.kind === 'bolt') {
        const b = this.w2b(p.tx, p.ty), ang = Math.atan2(b.y - a.y, b.x - a.x);
        ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(a.x - Math.cos(ang) * 7, y - Math.sin(ang) * 7); ctx.lineTo(a.x + Math.cos(ang) * 3, y + Math.sin(ang) * 3); ctx.stroke();
      } else if (p.kind === 'boulder') {
        ctx.fillStyle = '#a0603a'; ctx.beginPath(); ctx.arc(a.x, y, 4, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(a.x, a.y, 4, 2, 0, 0, 7); ctx.fill();
      } else {
        const c = p.kind === 'orb' ? '120,200,255' : p.kind === 'bile' ? '170,220,70' : '255,240,170';
        ctx.globalCompositeOperation = 'lighter';
        const gl = ctx.createRadialGradient(a.x, y, 0, a.x, y, 9); gl.addColorStop(0, `rgba(${c},1)`); gl.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(a.x, y, 9, 0, 7); ctx.fill();
        if (Math.random() < 0.6) this.parts.push({ x: a.x, y, vx: 0, vy: 0, life: 0.3, max: 0.3, c: `rgba(${c},0.7)`, r: 2.5, glow: true });
        ctx.globalCompositeOperation = 'source-over';
      }
    }
  }
  ingest() {
    const g = this.g;
    if (g.fx.length > 300) g.fx.splice(0, g.fx.length - 300);
    for (const f of g.fx) {
      const vis = g.human < 0 || g.vis[g.idx(clamp(f.x | 0, 0, this.N - 1), clamp(f.y | 0, 0, this.N - 1))];
      if (!vis && f.t !== 'text') continue;
      const p = this.w2b(f.x, f.y);
      switch (f.t) {
        case 'text': if (f.owner === g.human || g.human < 0) this.texts.push({ wx: f.x, wy: f.y, s: f.s, c: f.c, t: 0 }); break;
        case 'stream': {
          const k = g.map.kilns[f.owner], kb = this.w2b(k.x + 0.5, k.y + 0.5);
          for (let n = 0; n < 8; n++) this.parts.push({ x: p.x, y: p.y - 20, tx: kb.x, ty: kb.y - 40, life: 1 + n * 0.06, max: 1 + n * 0.06, c: '#ff3a5a', r: 2.2, glow: true, seek: true, delay: n * 0.05 });
          break;
        }
        case 'spark': for (let n = 0; n < 6; n++) this.parts.push({ x: p.x, y: p.y - 14, vx: (Math.random() - 0.5) * 80, vy: -Math.random() * 60, life: 0.3, max: 0.3, c: f.c || '#ffe0a0', r: 1.6, grav: 160, glow: true }); break;
        case 'death': {
          const clay = f.kind === 'husk' || f.kind === 'bulwark' || f.kind === 'colossus';
          for (let n = 0; n < 14; n++) this.parts.push({ x: p.x + (Math.random() - 0.5) * 10, y: p.y - 10, vx: (Math.random() - 0.5) * 60, vy: -Math.random() * 70, life: 0.8, max: 0.8, c: clay ? '#a8683a' : f.kind === 'bonewalker' ? '#e6e0cc' : f.kind === 'shade' ? '#4a3a60' : '#7a1a22', r: 2.4, grav: 180 });
          this.parts.push({ x: p.x, y: p.y - 6, vx: 0, vy: -8, life: 1.2, max: 1.2, c: 'rgba(120,110,100,0.4)', r: 10, smoke: true });
          break;
        }
        case 'collapse': {
          for (let n = 0; n < 50; n++) this.parts.push({ x: p.x + (Math.random() - 0.5) * 60, y: p.y - Math.random() * 40, vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 120, life: 1.4, max: 1.4, c: n % 3 ? '#7a6a5a' : '#ff8a4a', r: 3, grav: 200 });
          for (let n = 0; n < 12; n++) this.parts.push({ x: p.x + (Math.random() - 0.5) * 60, y: p.y - 10, vx: (Math.random() - 0.5) * 20, vy: -15, life: 3, max: 3, c: 'rgba(90,80,75,0.5)', r: 14, smoke: true });
          if (this.settings.shake) this.shake = f.kind === 'kiln' ? 2 : 1;
          break;
        }
        case 'raise': {
          const n = f.small ? 14 : 40;
          for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, r = Math.random() * (f.small ? 10 : 30); this.parts.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r * 0.5, vx: 0, vy: -40 - Math.random() * 60, life: 1, max: 1, c: f.c, r: 2, glow: true }); }
          this.parts.push({ ring: true, x: p.x, y: p.y, life: 0.8, max: 0.8, c: f.c, r: f.small ? 22 : 50 });
          break;
        }
        case 'xform': for (let k = 0; k < 30; k++) this.parts.push({ orbit: true, cx: p.x, cy: p.y - 14, a: k / 30 * 6.28, rad: 18, life: 2.4, max: 2.4, c: f.c, r: 1.8, glow: true, delay: k * 0.03 }); break;
        case 'spell': this.parts.push({ ring: true, x: p.x, y: p.y, life: 1, max: 1, c: f.c, r: f.r * TW / 2, spell: true }); for (let k = 0; k < 24; k++) { const a = k / 24 * 6.28; this.parts.push({ x: p.x + Math.cos(a) * f.r * TW / 2, y: p.y + Math.sin(a) * f.r * TH / 2, vx: 0, vy: -30, life: 0.9, max: 0.9, c: f.c, r: 2, glow: true }); } if (f.key === 'ember') for (let k = 0; k < 26; k++) { const ox = (Math.random() - 0.5) * f.r * TW, oy = (Math.random() - 0.5) * f.r * TH; this.parts.push({ x: p.x + ox + 60, y: p.y + oy - 260, vx: -60 / 0.9, vy: 260 / 0.9, life: 0.9, max: 0.9, c: '#ff7a3a', r: 3.5, glow: true, delay: Math.random() * 0.3 }); } break;
        case 'blast': for (let k = 0; k < (f.small ? 12 : 40); k++) { const a = Math.random() * 6.28, s = Math.random() * (f.small ? 60 : 140); this.parts.push({ x: p.x, y: p.y - 6, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.5 - 30, life: 0.6, max: 0.6, c: f.c || (Math.random() < 0.5 ? '#ffb24a' : '#ff5a2a'), r: f.small ? 2.5 : 3.5, glow: true }); } if (!f.small && this.settings.shake) this.shake = Math.max(this.shake, 0.6); break;
        case 'heal': for (let k = 0; k < 5; k++) this.parts.push({ x: p.x + (Math.random() - 0.5) * 14, y: p.y - 10, vx: 0, vy: -26, life: 0.9, max: 0.9, c: '#7dff9a', r: 2, glow: true, plus: true }); break;
        case 'beam': { const q = this.w2b(f.x2, f.y2); this.parts.push({ beam: true, x: p.x, y: p.y - 22, x2: q.x, y2: q.y - 14, life: 0.35, max: 0.35, c: f.c }); break; }
      }
    }
    g.fx.length = 0;
  }
  drawParticles(ctx, dt) {
    const ps = this.parts;
    for (let k = ps.length - 1; k >= 0; k--) {
      const p = ps[k];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life -= dt; if (p.life <= 0) { ps.splice(k, 1); continue; }
      const f = p.life / p.max;
      if (p.ring) {
        ctx.strokeStyle = hexA(rgbToHex(p.c), f); ctx.lineWidth = p.spell ? 3 : 2;
        const s = p.spell ? 1 : 1.6 - f;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r * s, p.r * s * 0.5, 0, 0, 7); ctx.stroke();
        continue;
      }
      if (p.beam) { ctx.strokeStyle = hexA(rgbToHex(p.c), f); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x2, p.y2); ctx.stroke(); continue; }
      if (p.orbit) { p.a += dt * 6; p.rad = Math.max(2, p.rad - dt * 6); p.x = p.cx + Math.cos(p.a) * p.rad; p.y = p.cy + Math.sin(p.a) * p.rad * 0.5 - (1 - f) * 20; }
      else if (p.seek) { const s = 1 - f; p.x = lerp(p.x, p.tx, s * 0.12); p.y = lerp(p.y, p.ty, s * 0.12) - Math.sin(s * Math.PI) * 1.2; }
      else { p.vy += (p.grav || 0) * dt; p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt; }
      if (p.glow) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = p.smoke ? f * 0.8 : Math.min(1, f * 1.5);
      ctx.fillStyle = p.c;
      const r = p.smoke ? p.r * (2 - f) : p.r;
      if (p.plus) { ctx.fillRect(p.x - 3, p.y - 1, 6, 2); ctx.fillRect(p.x - 1, p.y - 3, 2, 6); }
      else { ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    if (ps.length > 1500) ps.splice(0, ps.length - 1500);
  }
  drawTexts(ctx, dt) {
    ctx.font = '600 13px "Alegreya Sans", sans-serif'; ctx.textAlign = 'center';
    for (let k = this.texts.length - 1; k >= 0; k--) {
      const t = this.texts[k]; t.t += dt; if (t.t > 1.3) { this.texts.splice(k, 1); continue; }
      const s = this.w2s(t.wx, t.wy);
      ctx.globalAlpha = 1 - t.t / 1.3; ctx.fillStyle = '#000'; ctx.fillText(t.s, s.x + 1, s.y - 44 - t.t * 24 + 1);
      ctx.fillStyle = t.c; ctx.fillText(t.s, s.x, s.y - 44 - t.t * 24);
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'start';
  }
  fogTexture() {
    const g = this.g, N = this.N;
    if (!this.fogTex) { this.fogTex = document.createElement('canvas'); this.fogTex.width = N; this.fogTex.height = N; this.fogImg = this.fogTex.getContext('2d').createImageData(N, N); }
    const d = this.fogImg.data;
    for (let i = 0; i < N * N; i++) { const o = i * 4; d[o] = 10; d[o + 1] = 8; d[o + 2] = 16; d[o + 3] = g.vis[i] ? 0 : g.explored[i] ? 120 : 255; }
    this.fogTex.getContext('2d').putImageData(this.fogImg, 0, 0);
    return this.fogTex;
  }
  drawFog(ctx) {
    const g = this.g; if (g.human < 0) return;
    const tex = this.fogTexture();
    ctx.save();
    ctx.transform(TW / 2, TH / 2, -TW / 2, TH / 2, this.OX, PAD);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tex, 0, 0);
    ctx.restore();
  }
  drawOverlays(ctx, ui) {
    if (!ui) return;
    if (ui.spell) {
      const S = SPELLS[ui.spell], w = ui.mouseW; if (!w) return;
      const p = this.w2b(w.x, w.y);
      ctx.fillStyle = hexA(S.color, 0.15); ctx.strokeStyle = hexA(S.color, 0.9); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, S.radius * TW / 2, S.radius * TH / 2, 0, 0, 7); ctx.fill(); ctx.stroke();
    }
    if (ui.placing === 'amove' && ui.mouseW) {
      const p = this.w2b(ui.mouseW.x, ui.mouseW.y);
      ctx.strokeStyle = '#ff8a6a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.x, p.y, 14, 7, 0, 0, 7); ctx.stroke();
    }
  }
  ping(x, y, c = '#9dff8a') { this.rings.push({ x, y, c, t: 0 }); }

  // ── minimap ─────────────────────────────────────────────────
  drawMinimap(mc, w, h) {
    const g = this.g, s = this.miniScale * (w / this.miniBase.width), N = this.N;
    mc.setTransform(1, 0, 0, 1, 0, 0);
    mc.clearRect(0, 0, w, h);
    mc.drawImage(this.miniBase, 0, 0, w, h);
    const tb = (x, y) => { const b = this.w2b(x, y); return { x: b.x * s, y: (b.y - PAD) * s }; };
    if (g.human >= 0 && this.fogTex) {
      mc.save(); mc.transform(TW / 2 * s, TH / 2 * s, -TW / 2 * s, TH / 2 * s, this.OX * s, 0);
      mc.imageSmoothingEnabled = true; mc.drawImage(this.fogTex, 0, 0); mc.restore();
    }
    for (const b of g.blds) {
      if (!g.visibleTo(g.human, b)) continue;
      const p = tb(b.x + b.w / 2, b.y + b.h / 2);
      mc.fillStyle = PLAYER_COLORS[b.owner].main; mc.fillRect(p.x - (b.kind === 'kiln' ? 4 : 3), p.y - 2.5, b.kind === 'kiln' ? 8 : 6, 5);
      mc.strokeStyle = '#000'; mc.lineWidth = 1; mc.strokeRect(p.x - (b.kind === 'kiln' ? 4 : 3), p.y - 2.5, b.kind === 'kiln' ? 8 : 6, 5);
    }
    for (const r of g.relics) if (g.explored[g.idx(r.x, r.y)]) { const p = tb(r.x + 0.5, r.y + 0.5); mc.fillStyle = RELICS[r.kind].color; mc.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); }
    for (const f of g.fonts) { const p = tb(f.x + 0.5, f.y + 0.5); mc.fillStyle = f.owner >= 0 ? PLAYER_COLORS[f.owner].light : '#cfe8ff'; mc.beginPath(); mc.arc(p.x, p.y, 2.5, 0, 7); mc.fill(); }
    for (const pl of g.plinths) if (!pl.shrine && g.explored[g.idx(pl.x, pl.y)]) { const p = tb(pl.x + 1, pl.y + 1); mc.strokeStyle = '#e8dcc0'; mc.lineWidth = 1; mc.strokeRect(p.x - 2, p.y - 1.5, 4, 3); }
    for (const u of g.units) {
      if (!g.visibleTo(g.human, u)) continue;
      const p = tb(u.x, u.y);
      mc.fillStyle = this.selected.has(u.id) ? '#ffffff' : u.kind === 'husk' ? PLAYER_COLORS[u.owner].light : PLAYER_COLORS[u.owner].main;
      mc.fillRect(p.x - 1, p.y - 1, 2.2, 2.2);
    }
    // camera footprint
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    const corners = [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => { const b = this.s2b(x, y); return { x: b.x * s, y: (b.y - PAD) * s }; });
    mc.strokeStyle = 'rgba(255,240,210,0.9)'; mc.lineWidth = 1;
    mc.beginPath(); corners.forEach((c, k) => k ? mc.lineTo(c.x, c.y) : mc.moveTo(c.x, c.y)); mc.closePath(); mc.stroke();
    // alert pings
    if (this.miniPings) for (let k = this.miniPings.length - 1; k >= 0; k--) {
      const pg = this.miniPings[k]; pg.t += 1 / 60; if (pg.t > 2) { this.miniPings.splice(k, 1); continue; }
      const p = tb(pg.x, pg.y); mc.strokeStyle = `rgba(255,80,80,${1 - pg.t / 2})`; mc.lineWidth = 1.5; mc.beginPath(); mc.arc(p.x, p.y, 3 + (pg.t % 0.7) * 14, 0, 7); mc.stroke();
    }
  }
  miniToWorld(mx, my, w) {
    const s = this.miniScale * (w / this.miniBase.width);
    return this.b2w(mx / s, my / s + PAD);
  }
}
function rgbToHex(c) {
  if (c[0] === '#') return c;
  const m = c.match(/\d+(\.\d+)?/g); if (!m) return '#ffffff';
  return '#' + m.slice(0, 3).map(v => Math.round(+v).toString(16).padStart(2, '0')).join('');
}
