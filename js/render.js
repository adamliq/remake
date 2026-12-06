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
  // bake(), tree(), hill(), crag(), swamp(), bridge(), drawKiln(), drawShrine(): see js/scenery.js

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
    ctx.scale(1.18, 1.18);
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
  // sprite(): unit miniatures live in js/sprites.js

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
