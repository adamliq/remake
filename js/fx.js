'use strict';
// ── spell effects and combat animation ────────────────────────
// Turns the simulation's event queue (game.fx) into slashes, impacts, debris, ground decals
// and spell set-pieces. Three layers: decals (on the ground, under units), particles, and
// effects (anything with its own draw routine).
(function () {
  const R = Renderer.prototype;
  const INK = 'rgba(22,12,18,0.85)';
  const rnd = (a = 1) => (Math.random() - 0.5) * a;
  const TAU = Math.PI * 2;
  const hx = c => rgbToHex(c);
  const ease = f => 1 - (1 - f) * (1 - f);
  const CLAY = new Set(['husk', 'bulwark', 'colossus', 'mudwright']);
  const bodyCol = k => CLAY.has(k) ? '#a8683a' : k === 'bld' ? '#8a8478' : k === 'bonewalker' || k === 'wyrm' ? '#e6e0cc' : k === 'shade' ? '#6a4a9a' : k === 'ironclad' ? '#b9c0ca' : '#9a1a26';

  R.eff = function (e) { e.max = e.life; (this.effs || (this.effs = [])).push(e); return e; };
  R.decal = function (d) { d.max = d.life; const a = this.decals || (this.decals = []); a.push(d); if (a.length > 90) a.shift(); return d; };
  const glowAt = (ctx, x, y, r, c, a) => { if (a <= 0 || r <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, hexA(c, Math.min(1, a))); g.addColorStop(1, hexA(c, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore(); };
  const ring = (ctx, x, y, rx, c, a, lw) => { if (a <= 0 || rx <= 0) return; ctx.strokeStyle = hexA(c, Math.min(1, a)); ctx.lineWidth = lw; ctx.beginPath(); ctx.ellipse(x, y, rx, rx * 0.5, 0, 0, 7); ctx.stroke(); };

  // ── building blocks ──
  R.fxChips = function (x, y, n, col, sp = 90, up = 90, size = 2.6) {
    for (let k = 0; k < n; k++) this.parts.push({ chip: true, x: x + rnd(8), y: y + rnd(6), vx: rnd(sp), vy: -Math.random() * up - 20, life: 0.6 + Math.random() * 0.5, max: 1.1, c: hx(shade(hx(col), rnd(0.4))), r: size * (0.6 + Math.random() * 0.8), grav: 260, rot: Math.random() * 6, vr: rnd(16), floor: y + 8 + rnd(8) });
  };
  R.fxSparks = function (x, y, n, col, sp = 150) {
    for (let k = 0; k < n; k++) { const a = Math.random() * TAU, s = sp * (0.4 + Math.random() * 0.6); this.parts.push({ streak: true, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7 - 30, life: 0.16 + Math.random() * 0.2, max: 0.36, c: col, r: 1.4, grav: 220, glow: true }); }
  };
  R.fxDust = function (x, y, n, col = 'rgba(150,135,115,0.5)', spread = 26, r = 8) {
    for (let k = 0; k < n; k++) { const a = Math.random() * TAU; this.parts.push({ x: x + Math.cos(a) * spread * 0.3, y: y + Math.sin(a) * spread * 0.15, vx: Math.cos(a) * spread, vy: Math.sin(a) * spread * 0.5 - 8, life: 0.7 + Math.random() * 0.6, max: 1.3, c: col, r: r * (0.6 + Math.random() * 0.7), smoke: true, drag: 2.4 }); }
  };
  R.fxMotes = function (x, y, n, col, rad, rise = 50, life = 1) {
    for (let k = 0; k < n; k++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * rad; this.parts.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.5, vx: rnd(8), vy: -rise * (0.5 + Math.random()), life: life * (0.6 + Math.random() * 0.6), max: life * 1.2, c: col, r: 1.4 + Math.random() * 1.2, glow: true, delay: Math.random() * 0.25 }); }
  };
  R.fxRing = function (x, y, r0, r1, col, life = 0.5, lw = 3, delay = 0) {
    this.eff({ life, delay, draw: (ctx, f) => ring(ctx, x, y, lerp(r0, r1, ease(1 - f)), col, f, lw * (0.4 + f)) });
  };
  R.fxFlash = function (x, y, r, col, life = 0.22, a = 0.9) { this.eff({ life, draw: (ctx, f) => glowAt(ctx, x, y, r * (1.3 - f * 0.3), col, a * f) }); };
  R.fxPillar = function (x, y, w, h, col, life = 0.9) {
    this.eff({ life, draw: (ctx, f) => {
      const a = Math.sin(Math.min(1, (1 - f) * 4) * Math.PI / 2) * f, g = ctx.createLinearGradient(0, y - h, 0, y);
      g.addColorStop(0, hexA(col, 0)); g.addColorStop(0.6, hexA(col, 0.35 * a)); g.addColorStop(1, hexA(col, 0.75 * a));
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - w * 0.55, y - h); ctx.lineTo(x + w * 0.55, y - h); ctx.lineTo(x + w, y); ctx.lineTo(x - w, y); ctx.fill();
      ctx.fillStyle = hexA('#ffffff', 0.5 * a); ctx.fillRect(x - w * 0.12, y - h * 0.9, w * 0.24, h * 0.9); ctx.restore();
    } });
  };
  // a rotating rune circle burned onto the ground for a moment
  R.fxGlyph = function (x, y, rx, col, life = 1.4, sides = 5) {
    const spin = Math.random() * TAU;
    this.decal({ life, draw: (ctx, f, t) => {
      const a = Math.min(1, (1 - f) * 6) * Math.min(1, f * 2.5), ry = rx * 0.5, rot = spin + t * 0.8;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = hexA(col, 0.85 * a); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, y, rx * 0.86, ry * 0.86, 0, 0, 7); ctx.stroke();
      ctx.beginPath(); for (let k = 0; k <= sides; k++) { const an = rot + (k * 2 % sides) / sides * TAU, px = x + Math.cos(an) * rx * 0.86, py = y + Math.sin(an) * ry * 0.86; k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke();
      ctx.fillStyle = hexA(col, 0.9 * a); for (let k = 0; k < 12; k++) { const an = -rot * 0.6 + k / 12 * TAU, px = x + Math.cos(an) * rx * 0.93, py = y + Math.sin(an) * ry * 0.93; ctx.fillRect(px - 1.5, py - 1.5, 3, 3); }
      const g = ctx.createRadialGradient(x, y, 0, x, y, rx); g.addColorStop(0, hexA(col, 0.22 * a)); g.addColorStop(1, hexA(col, 0));
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.5); ctx.translate(-x, -y); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rx, 0, 7); ctx.fill(); ctx.restore();
      ctx.restore();
    } });
  };
  R.fxScorch = function (x, y, r, life = 9, col = 'rgba(18,10,8,') {
    const blobs = []; for (let k = 0; k < 5; k++) blobs.push([rnd(r), rnd(r * 0.5), r * (0.35 + Math.random() * 0.4)]);
    this.decal({ life, draw: (ctx, f) => { ctx.fillStyle = col + (0.42 * Math.min(1, f * 3)) + ')'; for (const [dx, dy, rr] of blobs) { ctx.beginPath(); ctx.ellipse(x + dx, y + dy, rr, rr * 0.5, 0, 0, 7); ctx.fill(); } } });
  };
  R.fxCrack = function (x, y, r, life = 7) {
    const arms = []; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + rnd(0.6), pts = [0, 0]; let d = 0; while (d < r) { d += r * (0.25 + Math.random() * 0.25); const aa = a + rnd(0.7); pts.push(Math.cos(aa) * d, Math.sin(aa) * d * 0.5); } arms.push(pts); }
    this.decal({ life, draw: (ctx, f) => { ctx.strokeStyle = `rgba(20,12,8,${0.6 * Math.min(1, f * 3)})`; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; for (const pts of arms) { ctx.beginPath(); ctx.moveTo(x + pts[0], y + pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(x + pts[i], y + pts[i + 1]); ctx.stroke(); } } });
  };
  // a crescent slash; ang is the direction of travel in screen space
  R.fxSlash = function (x, y, ang, len, col, life = 0.2, wide = 5, core = '#ffffff') {
    this.eff({ life, draw: (ctx, f) => {
      const sweep = 1.25, a0 = ang - sweep / 2 + (1 - f) * 0.5, a1 = a0 + sweep * (0.45 + 0.55 * (1 - f));
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.72); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      ctx.strokeStyle = hexA(col, 0.75 * f); ctx.lineWidth = wide * (0.4 + f); ctx.beginPath(); ctx.arc(0, 0, len, a0, a1); ctx.stroke();
      ctx.strokeStyle = hexA(core, f); ctx.lineWidth = wide * 0.3 * (0.4 + f); ctx.beginPath(); ctx.arc(0, 0, len, a0 + 0.1, a1); ctx.stroke();
      ctx.restore();
    } });
  };
  R.fxThrust = function (x, y, dir, len, col, life = 0.16) {
    this.eff({ life, draw: (ctx, f) => { const q = 1 - f; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.strokeStyle = hexA(col, f); ctx.lineWidth = 3 * f + 1; ctx.beginPath(); ctx.moveTo(x - dir * len * (1 - q), y + 1); ctx.lineTo(x + dir * len * 0.25 * q, y - 1); ctx.stroke(); ctx.strokeStyle = hexA('#ffffff', f); ctx.lineWidth = 1; ctx.stroke(); ctx.restore(); } });
  };
  // a flame that flickers on the ground for a while
  R.fxFlame = function (x, y, h, life, delay = 0, cols = ['#ff5a1e', '#ffb24a', '#fff0a0']) {
    const ph = Math.random() * 9;
    this.eff({ life, delay, draw: (ctx, f, e, t) => {
      const a = Math.min(1, f * 2.5) * Math.min(1, (1 - f) * 8), hh = h * (0.7 + 0.3 * Math.sin(t * 17 + ph)) * (0.5 + 0.5 * f), w = h * 0.38;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      cols.forEach((c, i) => { const s = 1 - i * 0.3, lean = Math.sin(t * 11 + ph + i) * 2.4; ctx.fillStyle = hexA(c, 0.6 * a); ctx.beginPath(); ctx.moveTo(x - w * s, y); ctx.quadraticCurveTo(x - w * s * 0.9 + lean, y - hh * s * 0.6, x + lean, y - hh * s); ctx.quadraticCurveTo(x + w * s * 0.9 + lean, y - hh * s * 0.6, x + w * s, y); ctx.closePath(); ctx.fill(); });
      ctx.restore();
      if (Math.random() < 0.12) this.parts.push({ x: x + rnd(w), y: y - hh, vx: rnd(10), vy: -30 - Math.random() * 30, life: 0.6, max: 0.6, c: '#ffb24a', r: 1.2, glow: true });
    } });
  };

  // ── per-event handlers ──
  const SPELLFX = {
    mend(r, p, rx, c) {
      r.fxPillar(p.x, p.y, rx * 0.5, 120, c, 1.1);
      for (let k = 0; k < 22; k++) r.parts.push({ orbit: true, rise: 70, cx: p.x, cy: p.y, a: k / 22 * TAU * 2, rad: rx * (0.4 + (k % 3) * 0.25), keep: true, life: 1.3, max: 1.3, c: k % 2 ? '#b9ff9a' : c, r: 2.2, leaf: true, glow: true, delay: k * 0.025 });
      r.fxRing(p.x, p.y, rx * 0.2, rx, c, 0.7, 3);
    },
    haste(r, p, rx, c) {
      for (let k = 0; k < 3; k++) r.fxRing(p.x, p.y, rx * 0.15, rx * 1.05, c, 0.55, 3, k * 0.14);
      for (let k = 0; k < 16; k++) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * rx; r.parts.push({ chevron: true, x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.5, vx: 0, vy: -90 - Math.random() * 60, life: 0.6, max: 0.6, c, r: 4, glow: true, delay: Math.random() * 0.4 }); }
      r.fxFlash(p.x, p.y - 10, rx, c, 0.3, 0.5);
    },
    ember(r, p, rx, c) {
      // meteors streak in over 0.9s; the sim's blast lands as the last of them hit
      for (let k = 0; k < 14; k++) {
        const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * rx * 0.95, tx = p.x + Math.cos(a) * d, ty = p.y + Math.sin(a) * d * 0.5, delay = 0.1 + Math.random() * 0.6;
        r.eff({ life: 0.3, delay, tx, ty, draw: (ctx, f, e) => {
          const q = 1 - f, x = tx + 70 * f, y = ty - 280 * f;
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
          const g = ctx.createLinearGradient(x, y, x + 34, y - 136); g.addColorStop(0, 'rgba(255,220,140,0.95)'); g.addColorStop(0.3, 'rgba(255,110,40,0.6)'); g.addColorStop(1, 'rgba(255,60,20,0)');
          ctx.strokeStyle = g; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 34, y - 136); ctx.stroke(); ctx.restore();
          glowAt(ctx, x, y, 11, '#ffd28a', 1);
          if (q > 0.93 && !e.hit) { e.hit = true; r.fxFlash(tx, ty - 4, 26, '#ffb24a', 0.2); r.fxSparks(tx, ty - 3, 7, '#ffb24a', 120); r.fxRing(tx, ty, 4, 20, '#ff8a3a', 0.3, 2); r.fxScorch(tx, ty, 10, 8); r.fxFlame(tx, ty, 13, 1 + Math.random() * 1.4); }
        } });
      }
      r.eff({ life: 0.9, draw: (ctx, f) => ring(ctx, p.x, p.y, rx, c, 0.5 + 0.5 * Math.sin((1 - f) * 40), 2) });
    },
    bind(r, p, rx, c) {
      // thorned roots burst up around the circle, hold, then wither
      for (let k = 0; k < 13; k++) {
        const a = k / 13 * TAU + rnd(0.3), d = rx * (k % 3 === 0 ? 0.45 : 0.95), bx = p.x + Math.cos(a) * d, by = p.y + Math.sin(a) * d * 0.5, h = 22 + Math.random() * 16, lean = -Math.cos(a) * 14, curl = rnd(14);
        r.eff({ life: 5.6, delay: Math.random() * 0.25, draw: (ctx, f, e, t) => {
          const grow = Math.min(1, (1 - f) * 5.6 / 0.35) * Math.min(1, f * 5.6 / 0.5), sway = Math.sin(t * 2 + k) * 2;
          const ex = bx + (lean + sway) * grow, ey = by - h * grow, cx = bx + curl * grow, cy = by - h * 0.55 * grow;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = '#4e3a2c'; ctx.lineWidth = 3.2; ctx.stroke();
          ctx.strokeStyle = '#7a5a40'; ctx.lineWidth = 1; ctx.stroke();
          for (const q of [0.35, 0.6, 0.82]) { const ix = (1 - q) * (1 - q) * bx + 2 * (1 - q) * q * cx + q * q * ex, iy = (1 - q) * (1 - q) * by + 2 * (1 - q) * q * cy + q * q * ey, s = q > 0.5 ? 1 : -1; ctx.beginPath(); ctx.moveTo(ix, iy); ctx.lineTo(ix + s * 4.4 * grow, iy - 2.6 * grow); ctx.strokeStyle = hexA(c, 0.9); ctx.lineWidth = 1.3; ctx.stroke(); }
          glowAt(ctx, ex, ey, 5, c, 0.6 * grow);
        } });
      }
      r.fxDust(p.x, p.y, 10, 'rgba(90,70,50,0.45)', rx * 0.7, 7); r.fxRing(p.x, p.y, rx * 0.3, rx, c, 0.5, 3);
    },
    // unit skills
    brace(r, p, rx, c) { r.eff({ life: 0.7, draw: (ctx, f) => { const s = 1 + (1 - f) * 0.5, a = Math.min(1, f * 2); ctx.save(); ctx.translate(p.x, p.y - 20); ctx.scale(s, s); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = hexA(c, a); ctx.fillStyle = hexA(c, 0.25 * a); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-11, -13); ctx.lineTo(11, -13); ctx.lineTo(11, 2); ctx.lineTo(0, 13); ctx.lineTo(-11, 2); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); } }); r.fxSparks(p.x, p.y - 18, 6, c, 80); },
    nock(r, p, rx, c) { for (let k = 0; k < 9; k++) r.parts.push({ streak: true, x: p.x + rnd(26), y: p.y - 6 - Math.random() * 26, vx: 150 + Math.random() * 90, vy: -10, life: 0.35, max: 0.35, c, r: 1.3, glow: true, delay: Math.random() * 0.25, len: 0.08 }); r.fxRing(p.x, p.y, 6, 20, c, 0.35, 2); },
    charge(r, p, rx, c) { r.fxDust(p.x, p.y, 9, 'rgba(170,150,120,0.5)', 34, 8); for (let k = 0; k < 3; k++) r.fxRing(p.x, p.y, 6, 26, c, 0.35, 2.5, k * 0.08); r.fxSparks(p.x, p.y - 8, 8, c, 130); },
    challenge(r, p, rx, c) { for (let k = 0; k < 3; k++) r.fxRing(p.x, p.y - 4, 10, rx, c, 0.6, 4, k * 0.12); r.fxFlash(p.x, p.y - 22, 40, c, 0.3, 0.6); r.eff({ life: 0.8, draw: (ctx, f) => { ctx.save(); ctx.globalAlpha = Math.min(1, f * 2); ctx.font = `900 ${20 + (1 - f) * 10}px "Cinzel", serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.strokeText('!', p.x, p.y - 52 - (1 - f) * 10); ctx.fillStyle = c; ctx.fillText('!', p.x, p.y - 52 - (1 - f) * 10); ctx.restore(); } }); if (r.settings.shake) r.shake = Math.max(r.shake, 0.3); },
    bloom(r, p, rx, c) { r.fxGlyph(p.x, p.y, rx, c, 1.1, 6); for (let k = 0; k < 20; k++) { const a = k / 20 * TAU; r.parts.push({ leaf: true, x: p.x, y: p.y - 12, vx: Math.cos(a) * rx * 1.5, vy: Math.sin(a) * rx * 0.75 - 30, life: 0.9, max: 0.9, c: k % 3 ? '#8fe85a' : '#f4c8dc', r: 2.6, grav: 60, drag: 2.2, rot: a, vr: 6 }); } r.fxPillar(p.x, p.y, 16, 80, c, 0.7); },
    dust(r, p, rx, c) { r.fxDust(p.x, p.y - 20, 18, 'rgba(200,184,224,0.5)', rx * 0.9, 9); for (let k = 0; k < 26; k++) r.parts.push({ x: p.x + rnd(rx * 1.6), y: p.y - 30 + rnd(14), vx: rnd(30), vy: 20 + Math.random() * 26, life: 1 + Math.random() * 0.6, max: 1.6, c: k % 2 ? '#f0e2b0' : c, r: 1.3, glow: true, delay: Math.random() * 0.3, twinkle: true }); },
    dread(r, p, rx, c) {
      r.fxRing(p.x, p.y, 8, rx, '#2a1a3a', 0.6, 9); r.fxRing(p.x, p.y, 8, rx, c, 0.6, 2);
      for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + rnd(0.3); r.eff({ life: 0.9, delay: k * 0.03, draw: (ctx, f) => { const q = ease(1 - f), x = p.x + Math.cos(a) * rx * q, y = p.y - 16 + Math.sin(a) * rx * 0.5 * q - q * 10, al = Math.min(1, f * 2.5), s = 0.8 + q * 0.5; ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha = al; ctx.fillStyle = '#1c1228'; ctx.beginPath(); ctx.arc(0, -2, 6, Math.PI, 0); ctx.lineTo(6, 3); ctx.lineTo(3.4, 6.4); ctx.lineTo(1.4, 4); ctx.lineTo(-1.4, 4); ctx.lineTo(-3.4, 6.4); ctx.lineTo(-6, 3); ctx.closePath(); ctx.fill(); ctx.restore(); glowAt(ctx, x - 2.2 * s, y - 1.4 * s, 3.2, c, al); glowAt(ctx, x + 2.2 * s, y - 1.4 * s, 3.2, c, al); } }); }
      r.fxDust(p.x, p.y - 8, 10, 'rgba(50,34,74,0.5)', rx * 0.8, 10);
    },
    ward(r, p, rx, c) { r.fxGlyph(p.x, p.y, rx, c, 1.2, 6); r.eff({ life: 0.9, draw: (ctx, f) => { const a = Math.min(1, f * 2) * Math.min(1, (1 - f) * 6), h = rx * 0.9; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = hexA(c, 0.7 * a); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, h, 0, Math.PI, 0); ctx.stroke(); for (const q of [0.5, 0.8]) { ctx.beginPath(); ctx.ellipse(p.x, p.y - h * Math.sqrt(1 - q * q) * 0, rx * q, h, 0, Math.PI, 0); ctx.stroke(); } const g = ctx.createRadialGradient(p.x, p.y - h * 0.4, 0, p.x, p.y, rx); g.addColorStop(0, hexA(c, 0)); g.addColorStop(1, hexA(c, 0.22 * a)); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, h, 0, Math.PI, 0); ctx.fill(); ctx.restore(); } }); },
    tremor(r, p, rx, c) { r.fxCrack(p.x, p.y, rx, 7); r.fxRing(p.x, p.y, 8, rx, c, 0.45, 5); r.fxRing(p.x, p.y, 4, rx * 0.7, '#ffe0b0', 0.35, 2, 0.05); r.fxChips(p.x, p.y - 2, 14, '#8a7a6a', 150, 150, 3.2); r.fxDust(p.x, p.y, 14, 'rgba(150,130,105,0.55)', rx * 0.8, 9); if (r.settings.shake) r.shake = Math.max(r.shake, 0.7); },
    flare(r, p, rx, c) { r.fxFlash(p.x, p.y - 26, rx * 1.2, c, 0.4, 1); r.eff({ life: 0.6, draw: (ctx, f, e, t) => { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(p.x, p.y - 28); for (let k = 0; k < 12; k++) { const a = k / 12 * TAU + (1 - f) * 0.6, len = rx * (0.5 + 0.5 * ((k * 7) % 5) / 4) * (1.1 - f * 0.3); ctx.strokeStyle = hexA(c, 0.7 * f); ctx.lineWidth = 2.4 * f + 0.4; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6); ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len * 0.7); ctx.stroke(); } ctx.restore(); } }); r.fxRing(p.x, p.y, 6, rx, c, 0.5, 3); },
    radiance(r, p, rx, c) { r.fxPillar(p.x, p.y, rx * 0.4, 150, c, 1.2); for (let k = 0; k < 2; k++) r.eff({ life: 0.9, delay: k * 0.2, draw: (ctx, f) => { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ring(ctx, p.x, p.y - (1 - f) * 70, rx * (0.5 + 0.5 * f), c, Math.min(1, f * 2), 2.6); ctx.restore(); } }); for (let k = 0; k < 12; k++) r.parts.push({ leaf: true, x: p.x + rnd(rx * 1.6), y: p.y - 70 - Math.random() * 30, vx: rnd(24), vy: 26 + Math.random() * 20, life: 1.5, max: 1.5, c: '#fffaf0', r: 3, rot: Math.random() * 6, vr: rnd(5), sway: true, delay: Math.random() * 0.5 }); r.fxGlyph(p.x, p.y, rx, c, 1.2, 8); },
  };

  const HANDLERS = {
    text(r, f, p, g) { if (f.owner === g.human || g.human < 0) r.texts.push({ wx: f.x, wy: f.y, s: f.s, c: f.c, t: 0 }); },
    stream(r, f, p, g) {
      const k = g.map.kilns[f.owner], kb = r.w2b(k.x + 0.5, k.y + 0.5);
      r.fxRing(p.x, p.y - 4, 4, 16, '#ff3a5a', 0.35, 2);
      for (let n = 0; n < 9; n++) r.parts.push({ x: p.x + rnd(6), y: p.y - 22, tx: kb.x, ty: kb.y - 44, life: 1 + n * 0.06, max: 1 + n * 0.06, c: n % 3 ? '#ff3a5a' : '#ffb0bc', r: 2.4, glow: true, seek: true, delay: n * 0.05, tail: true });
      r.eff({ life: 0.3, delay: 1.05, draw: (ctx, q) => glowAt(ctx, kb.x, kb.y - 44, 26, '#ff3a5a', 0.7 * q) });
    },
    spark(r, f, p) { r.fxSparks(p.x, p.y - 14, 6, f.c || '#ffe0a0', 110); },
    // a melee blow landing: the look depends on who struck and what was struck
    hit(r, f, p) {
      const y = p.y - (f.tk === 'bld' ? 26 : 15) - (f.fly ? 28 : 0), x = p.x, d = f.face || 1, by = f.by, tc = bodyCol(f.tk);
      if (by === 'shade') { for (let k = -1; k <= 1; k++) r.fxThrust(x + d * 4, y + k * 5, d, 20, '#c48cff', 0.2); r.fxFlash(x, y, 16, '#a070ff', 0.18, 0.6); }
      else if (by === 'colossus' || by === 'ironclad') { r.fxRing(x, p.y, 5, by === 'colossus' ? 30 : 20, '#ffe6c0', 0.3, 3); r.fxFlash(x, y, 22, '#fff0d0', 0.14, 0.8); r.fxDust(x, p.y, 5, undefined, 22, 6); r.fxSparks(x, y, 7, '#ffe0a0', 150); if (by === 'colossus' && r.settings.shake) r.shake = Math.max(r.shake, 0.25); }
      else if (by === 'seraph') { r.fxSlash(x - d * 6, y + 4, d > 0 ? -0.9 : Math.PI - 0.35, 17, '#ff9a3a', 0.26, 7, '#fff4c0'); r.fxSparks(x, y, 6, '#ffc060', 120); r.fxFlash(x, y, 18, '#ffb24a', 0.16, 0.7); }
      else if (by === 'pikeman' || by === 'knight' || by === 'moth') { r.fxThrust(x, y, d, by === 'knight' ? 30 : 22, '#f4f8ff', by === 'knight' ? 0.2 : 0.15); r.fxSparks(x + d * 3, y, by === 'knight' ? 7 : 4, '#fff2c8', 130); if (by === 'knight') r.fxFlash(x, y, 16, '#fff2c8', 0.12, 0.6); }
      else if (by === 'husk' || by === 'mender' || by === 'runeseer' || by === 'lantern') { r.fxRing(x, y, 2, 9, '#ffe0b0', 0.18, 2); r.fxSparks(x, y, 3, '#ffe0a0', 70); }
      else { r.fxSlash(x - d * 6, y + 3, d > 0 ? -0.9 : Math.PI - 0.35, 14, '#dfe8f4', 0.18, 5); r.fxSparks(x, y, 4, '#fff2c8', 110); }
      if (f.tk === 'shade') r.parts.push({ x, y, vx: rnd(20), vy: -20, life: 0.5, max: 0.5, c: 'rgba(110,80,160,0.6)', r: 6, smoke: true });
      else r.fxChips(x, y, f.tk === 'bld' ? 4 : 3, tc, 70, 70, f.tk === 'bld' ? 2.6 : 1.8);
    },
    // a missile arriving
    impact(r, f, p) {
      const y = p.y - 14, x = p.x, k = f.kind;
      if (k === 'arrow') { r.fxSparks(x, y, 3, '#fff2c8', 70); r.fxChips(x, y, 2, '#c8a878', 50, 50, 1.4); r.eff({ life: 0.5, draw: (ctx, q) => { ctx.save(); ctx.globalAlpha = Math.min(1, q * 3); ctx.translate(x, y); ctx.rotate((f.face || 1) > 0 ? 0.5 : Math.PI - 0.5); ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(0, 0); ctx.stroke(); ctx.strokeStyle = '#d8c8a0'; ctx.lineWidth = 1.1; ctx.stroke(); ctx.fillStyle = '#e8e2d0'; ctx.fillRect(-10, -1.6, 3, 3.2); ctx.restore(); } }); }
      else if (k === 'orb') { r.fxFlash(x, y, 24, '#9adcff', 0.22, 1); r.fxRing(x, y, 3, 20, '#7ad0ff', 0.3, 2.5); r.fxSparks(x, y, 9, '#bfe9ff', 150); r.eff({ life: 0.25, draw: (ctx, q) => { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = hexA('#e8f8ff', q); ctx.lineWidth = 1.6; ctx.translate(x, y); for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(-13 * (1.3 - q), 0); ctx.lineTo(13 * (1.3 - q), 0); ctx.stroke(); } ctx.restore(); } }); }
      else if (k === 'ray') { r.fxFlash(x, y, 22, '#fff2a8', 0.25, 1); r.fxPillar(x, p.y, 7, 60, '#fff2a8', 0.35); r.fxSparks(x, y, 5, '#fff6c8', 90); }
      else r.fxSparks(x, y, 4, '#ffe0a0', 90);
    },
    death(r, f, p, g) {
      const k = f.kind, fly = UNITS[k] && UNITS[k].flier ? 28 : 0, x = p.x, y = p.y - 12 - fly, col = bodyCol(k), big = (UNITS[k] && UNITS[k].big) || 1;
      if (k === 'shade') { for (let n = 0; n < 9; n++) r.parts.push({ x: x + rnd(12), y: y + rnd(14), vx: rnd(26), vy: -30 - Math.random() * 40, life: 1 + Math.random() * 0.5, max: 1.5, c: n % 2 ? 'rgba(70,50,110,0.55)' : 'rgba(30,20,50,0.6)', r: 7, smoke: true }); r.fxFlash(x, y, 26, '#c48cff', 0.4, 0.8); r.fxMotes(x, y, 8, '#c48cff', 10, 40, 0.9); return; }
      r.fxChips(x, y, Math.round(11 * big), col, 110, 120, 2.8 * Math.sqrt(big));
      if (CLAY.has(k)) { r.fxDust(x, p.y, 7, 'rgba(160,110,70,0.5)', 24, 8); r.fxScorch(x, p.y, 9 * big, 6, 'rgba(90,52,28,'); if (k === 'colossus') { r.fxFlash(x, y, 40, '#ff9a4a', 0.3, 0.9); r.fxRing(x, p.y, 8, 40, '#ffb070', 0.5, 4); r.fxSparks(x, y, 12, '#ffb24a', 170); if (r.settings.shake) r.shake = Math.max(r.shake, 0.5); } }
      else if (k === 'bonewalker' || k === 'wyrm') { r.fxMotes(x, y, 7, k === 'wyrm' ? '#c8f05a' : '#c48cff', 8, 46, 0.9); r.parts.push({ x, y, vx: 0, vy: -10, life: 1, max: 1, c: 'rgba(120,110,100,0.4)', r: 9, smoke: true }); }
      else { for (let n = 0; n < 6; n++) r.parts.push({ x: x + rnd(6), y, vx: rnd(70), vy: -40 - Math.random() * 60, life: 0.5, max: 0.5, c: '#b01828', r: 1.8, grav: 320 }); r.fxScorch(x, p.y, 8, 7, 'rgba(110,14,22,'); if (k === 'seraph') { r.fxPillar(x, p.y, 10, 130, '#fff2a8', 0.9); r.fxFlash(x, y, 34, '#fff2a8', 0.35, 1); } }
      if (fly || k === 'seraph') for (let n = 0; n < 8; n++) r.parts.push({ leaf: true, x: x + rnd(24), y: y + rnd(10), vx: rnd(40), vy: 10 + Math.random() * 20, life: 1.4, max: 1.4, c: k === 'seraph' ? '#fffaf0' : k === 'moth' ? '#a898c0' : '#5a644c', r: 3.4, rot: Math.random() * 6, vr: rnd(6), sway: true, floor: p.y + rnd(8) });
    },
    collapse(r, f, p) {
      const kiln = f.kind === 'kiln', s = kiln ? 1.5 : 1;
      r.fxFlash(p.x, p.y - 30, 110 * s, '#ffd0a0', 0.4, 1);
      r.fxRing(p.x, p.y, 16, 100 * s, '#ffe0c0', 0.6, 6); r.fxRing(p.x, p.y, 10, 70 * s, 'rgba(60,50,45,1)', 0.8, 12, 0.05);
      r.fxChips(p.x, p.y - 26, Math.round(34 * s), kiln ? '#6a4a44' : '#8a8478', 220, 240, 4.4);
      for (let n = 0; n < 14 * s; n++) r.parts.push({ x: p.x + rnd(70), y: p.y - 10, vx: rnd(46), vy: -14 - Math.random() * 16, life: 2.4 + Math.random(), max: 3.4, c: 'rgba(92,82,76,0.5)', r: 15, smoke: true, drag: 0.8 });
      r.fxSparks(p.x, p.y - 30, 18, '#ffb24a', 240);
      for (let n = 0; n < 6 * s; n++) r.fxFlame(p.x + rnd(60 * s), p.y + rnd(28 * s), 16 + Math.random() * 12, 2 + Math.random() * 2.5, Math.random() * 0.4);
      r.fxScorch(p.x, p.y, 44 * s, 14); r.fxCrack(p.x, p.y, 54 * s, 12);
      if (kiln) { for (let n = 0; n < 40; n++) { const a = Math.random() * TAU, sp = 80 + Math.random() * 200; r.parts.push({ x: p.x, y: p.y - 40, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6 - 60, life: 1.2, max: 1.2, c: n % 3 ? '#ff2848' : '#ffb0bc', r: 2.6, glow: true, grav: 140, tail: true }); } r.fxPillar(p.x, p.y, 34, 220, '#ff3a5a', 1.6); r.fxRing(p.x, p.y, 20, 190, '#ff3a5a', 1, 5, 0.15); }
      if (r.settings.shake) r.shake = kiln ? 2 : 1;
    },
    raise(r, f, p) {
      if (f.small) { r.fxRing(p.x, p.y, 4, 22, f.c, 0.5, 2.5); r.fxMotes(p.x, p.y - 6, 12, f.c, 10, 60, 0.8); r.fxFlash(p.x, p.y - 14, 22, f.c, 0.25, 0.6); return; }
      r.fxGlyph(p.x, p.y, 58, f.c, 2, 4); r.fxPillar(p.x, p.y, 36, 190, f.c, 1.6);
      for (let k = 0; k < 3; k++) r.fxRing(p.x, p.y, 10, 70, f.c, 0.8, 3, k * 0.2);
      r.fxMotes(p.x, p.y, 46, f.c, 44, 90, 1.4); r.fxDust(p.x, p.y, 12, 'rgba(170,160,140,0.45)', 50, 11);
      if (r.settings.shake) r.shake = Math.max(r.shake, 0.4);
    },
    xform(r, f, p) {
      for (let k = 0; k < 30; k++) r.parts.push({ orbit: true, cx: p.x, cy: p.y - 14, a: k / 30 * TAU, rad: 18, life: 2.4, max: 2.4, c: f.c, r: 1.8, glow: true, delay: k * 0.03 });
      r.fxGlyph(p.x, p.y, 20, f.c, 2.4, 3);
      r.eff({ life: 2.4, draw: (ctx, q) => { const a = (1 - q); const g = ctx.createLinearGradient(0, p.y - 70, 0, p.y); g.addColorStop(0, hexA(f.c, 0)); g.addColorStop(1, hexA(f.c, 0.4 * a)); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(p.x - 9, p.y - 70, 18, 70); ctx.restore(); } });
    },
    spell(r, f, p) {
      const rx = f.r * TW / 2, unitSkill = !SPELLS[f.key];
      if (!unitSkill) { r.fxGlyph(p.x, p.y, rx, f.c, f.key === 'bind' ? 2 : 1.5, f.key === 'ember' ? 3 : f.key === 'haste' ? 4 : f.key === 'bind' ? 7 : 5); for (let k = 0; k < 22; k++) { const a = k / 22 * TAU; r.parts.push({ x: p.x + Math.cos(a) * rx, y: p.y + Math.sin(a) * rx * 0.5, vx: 0, vy: -34 - Math.random() * 20, life: 0.9, max: 0.9, c: f.c, r: 2, glow: true, delay: k * 0.012 }); } }
      const h = SPELLFX[f.key]; if (h) h(r, p, rx, f.c); else r.fxRing(p.x, p.y, rx * 0.3, rx, f.c, 0.6, 3);
    },
    blast(r, f, p) {
      if (f.small) {
        const bile = f.c === '#a8d84a', rx = Math.max(14, (f.r || 0.8) * TW / 2 * 0.8);
        if (bile) { r.fxRing(p.x, p.y, 4, rx, '#c8f05a', 0.35, 3); for (let k = 0; k < 12; k++) r.parts.push({ x: p.x, y: p.y - 8, vx: rnd(120), vy: -30 - Math.random() * 70, life: 0.5, max: 0.5, c: k % 2 ? '#a8d84a' : '#e0ff8a', r: 2.6, grav: 300 }); r.fxScorch(p.x, p.y, rx * 0.7, 5, 'rgba(96,140,30,'); for (let k = 0; k < 5; k++) r.parts.push({ x: p.x + rnd(rx), y: p.y + rnd(rx * 0.4), vx: 0, vy: -10, life: 0.8, max: 0.8, c: 'rgba(190,240,90,0.7)', r: 2.4, delay: 0.2 + Math.random() * 1.6, bubble: true }); }
        else { r.fxRing(p.x, p.y, 4, rx, '#ffe6c0', 0.3, 3); r.fxChips(p.x, p.y - 6, 9, f.c || '#c98a5a', 130, 130, 2.6); r.fxDust(p.x, p.y, 8, 'rgba(170,130,95,0.5)', rx, 8); r.fxCrack(p.x, p.y, rx * 0.7, 5); r.fxFlash(p.x, p.y - 8, rx, '#ffd8a8', 0.14, 0.6); }
        return;
      }
      // the Ember Rain's final detonation
      const rx = (f.r || 2) * TW / 2;
      r.fxFlash(p.x, p.y - 10, rx * 1.7, '#ffd08a', 0.35, 1); r.fxRing(p.x, p.y, rx * 0.2, rx * 1.25, '#ffb060', 0.5, 6); r.fxRing(p.x, p.y, rx * 0.1, rx, '#fff0c0', 0.35, 2.5, 0.04);
      for (let k = 0; k < 34; k++) { const a = Math.random() * TAU, s = 60 + Math.random() * 130; r.parts.push({ x: p.x, y: p.y - 6, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.5 - 50, life: 0.5 + Math.random() * 0.3, max: 0.8, c: Math.random() < 0.5 ? '#ffb24a' : '#ff5a2a', r: 3.4, glow: true, drag: 2 }); }
      r.fxChips(p.x, p.y - 4, 12, '#3a2a22', 160, 170, 2.8);
      for (let k = 0; k < 8; k++) r.parts.push({ x: p.x + rnd(rx), y: p.y - 6 + rnd(rx * 0.4), vx: rnd(14), vy: -20 - Math.random() * 16, life: 1.6 + Math.random(), max: 2.6, c: 'rgba(50,40,38,0.5)', r: 12, smoke: true, delay: 0.1 });
      for (let k = 0; k < 7; k++) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * rx * 0.8; r.fxFlame(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.5, 14 + Math.random() * 10, 1.6 + Math.random() * 2); }
      r.fxScorch(p.x, p.y, rx * 0.8, 12);
      if (r.settings.shake) r.shake = Math.max(r.shake, 0.6);
    },
    heal(r, f, p) { for (let k = 0; k < 5; k++) r.parts.push({ x: p.x + rnd(14), y: p.y - 10, vx: 0, vy: -26, life: 0.9, max: 0.9, c: '#7dff9a', r: 2, glow: true, plus: true, delay: k * 0.05 }); r.fxRing(p.x, p.y, 3, 14, '#7dff9a', 0.4, 2); },
    // a healer's thread of light, sagging and shimmering between the two
    beam(r, f, p) {
      const q = r.w2b(f.x2, f.y2), x1 = p.x, y1 = p.y - 30, x2 = q.x, y2 = q.y - 14, ph = Math.random() * 9;
      r.eff({ life: 0.45, draw: (ctx, a, e, t) => {
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        const path = () => { ctx.beginPath(); for (let i = 0; i <= 12; i++) { const u = i / 12, w = Math.sin(u * Math.PI) * (5 * Math.sin(u * 9 + t * 18 + ph) + 8); const x = lerp(x1, x2, u), y = lerp(y1, y2, u) - w; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } };
        path(); ctx.strokeStyle = hexA(f.c, 0.35 * a); ctx.lineWidth = 6; ctx.stroke(); path(); ctx.strokeStyle = hexA('#ffffff', 0.9 * a); ctx.lineWidth = 1.4; ctx.stroke();
        const u = 1 - a; glowAt(ctx, lerp(x1, x2, u), lerp(y1, y2, u) - Math.sin(u * Math.PI) * 8, 7, f.c, 0.9); ctx.restore();
      } });
      r.fxFlash(x2, y2, 14, f.c, 0.4, 0.6);
    },
  };

  R.ingest = function () {
    const g = this.g;
    if (g.fx.length > 300) g.fx.splice(0, g.fx.length - 300);
    for (const f of g.fx) {
      const vis = g.human < 0 || g.vis[g.idx(clamp(f.x | 0, 0, this.N - 1), clamp(f.y | 0, 0, this.N - 1))];
      if (!vis && f.t !== 'text') continue;
      const h = HANDLERS[f.t]; if (h) h(this, f, this.w2b(f.x, f.y), g);
    }
    g.fx.length = 0;
  };

  // ── drawing ──
  const baseGround = R.drawGroundMarks;
  R.drawGroundMarks = function (ctx, ui) {
    const ds = this.decals;
    if (ds) for (let k = ds.length - 1; k >= 0; k--) { const d = ds[k]; d.life -= this.dtLast || 1 / 60; if (d.life <= 0) { ds.splice(k, 1); continue; } d.draw(ctx, d.life / d.max, this.t); }
    baseGround.call(this, ctx, ui);
  };

  R.drawParticles = function (ctx, dt) {
    this.dtLast = dt;
    const ps = this.parts;
    for (let k = ps.length - 1; k >= 0; k--) {
      const p = ps[k];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life -= dt; if (p.life <= 0) { ps.splice(k, 1); continue; }
      const f = p.life / p.max;
      if (p.ring) { ring(ctx, p.x, p.y, p.r * (p.spell ? 1 : 1.6 - f), hx(p.c), f, p.spell ? 3 : 2); continue; }
      const ox = p.x, oy = p.y;
      if (p.orbit) { p.a += dt * 6; if (!p.keep) p.rad = Math.max(2, p.rad - dt * 6); p.x = p.cx + Math.cos(p.a) * p.rad; p.y = p.cy + Math.sin(p.a) * p.rad * 0.5 - (1 - f) * (p.rise || 20); }
      else if (p.seek) { const s = 1 - f; p.x = lerp(p.x, p.tx, s * 0.12); p.y = lerp(p.y, p.ty, s * 0.12) - Math.sin(s * Math.PI) * 1.2; }
      else {
        if (p.drag) { const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vy *= d; }
        p.vy += (p.grav || 0) * dt; p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt;
        if (p.sway) p.x += Math.sin(this.t * 5 + p.rot) * 22 * dt;
        if (p.floor !== undefined && p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.35; p.vx *= 0.5; if (p.vr) p.vr *= 0.4; if (Math.abs(p.vy) < 14) { p.vy = 0; p.grav = 0; p.vx = 0; p.vr = 0; } }
      }
      if (p.vr) p.rot += p.vr * dt;
      if (p.glow) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = p.smoke ? f * 0.8 : Math.min(1, f * 1.8);
      ctx.fillStyle = p.c;
      if (p.chip) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.beginPath(); ctx.moveTo(-p.r, -p.r * 0.6); ctx.lineTo(p.r * 0.8, -p.r * 0.8); ctx.lineTo(p.r, p.r * 0.5); ctx.lineTo(-p.r * 0.5, p.r * 0.8); ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(22,12,18,0.7)'; ctx.lineWidth = 0.7; ctx.stroke(); ctx.restore(); }
      else if (p.streak) { const l = p.len || 0.05; ctx.strokeStyle = p.c; ctx.lineWidth = p.r; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * l, p.y - p.vy * l); ctx.stroke(); }
      else if (p.leaf) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot !== undefined ? p.rot : p.a); ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.5, p.r * 0.6, 0, 0, 7); ctx.fill(); ctx.restore(); }
      else if (p.chevron) { ctx.strokeStyle = p.c; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x - p.r, p.y + p.r * 0.7); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x + p.r, p.y + p.r * 0.7); ctx.moveTo(p.x - p.r, p.y + p.r * 0.7 + 5); ctx.lineTo(p.x, p.y + 5); ctx.lineTo(p.x + p.r, p.y + p.r * 0.7 + 5); ctx.stroke(); }
      else if (p.plus) { ctx.fillRect(p.x - 3.4, p.y - 1.1, 6.8, 2.2); ctx.fillRect(p.x - 1.1, p.y - 3.4, 2.2, 6.8); }
      else if (p.bubble) { ctx.strokeStyle = p.c; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1.6 - f), 0, 7); ctx.stroke(); }
      else {
        const r = p.smoke ? p.r * (2 - f) : p.twinkle ? p.r * (0.6 + 0.6 * Math.abs(Math.sin(this.t * 14 + p.x))) : p.r * (p.glow ? 0.5 + 0.5 * f : 1);
        if (p.tail) { ctx.strokeStyle = p.c; ctx.lineWidth = r * 1.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - (p.x - ox) * 3, p.y - (p.y - oy) * 3); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    if (ps.length > 1800) ps.splice(0, ps.length - 1800);
    const es = this.effs;
    if (es) {
      for (let k = es.length - 1; k >= 0; k--) {
        const e = es[k];
        if (e.delay > 0) { e.delay -= dt; continue; }
        e.life -= dt; if (e.life <= 0) { es.splice(k, 1); continue; }
        ctx.save(); e.draw(ctx, e.life / e.max, e, this.t); ctx.restore();
      }
      if (es.length > 400) es.splice(0, es.length - 400);
    }
  };

  R.drawProjectiles = function (ctx) {
    const g = this.g;
    for (const p of g.projs) {
      if (g.human >= 0 && !g.vis[g.idx(clamp(p.x | 0, 0, this.N - 1), clamp(p.y | 0, 0, this.N - 1))]) continue;
      const a = this.w2b(p.x, p.y), s = this.w2b(p.sx, p.sy), e = this.w2b(p.tx, p.ty);
      const total = Math.max(0.01, dist(p.sx, p.sy, p.tx, p.ty)), prog = clamp(1 - dist(p.x, p.y, p.tx, p.ty) / total, 0, 1);
      const arcH = p.kind === 'boulder' ? 46 : p.kind === 'arrow' ? Math.min(30, 6 + total * 4) : p.kind === 'bile' ? 14 : 0;
      const lift = q => 16 + Math.sin(q * Math.PI) * arcH;
      const x = a.x, y = a.y - lift(prog) - (p.kind === 'bile' ? 22 * (1 - prog) : 0);
      // heading: where the missile will be a moment from now
      const q2 = Math.min(1, prog + 0.04), nx = lerp(s.x, e.x, q2), ny = lerp(s.y, e.y, q2) - lift(q2), cx = lerp(s.x, e.x, prog), cy = lerp(s.y, e.y, prog) - lift(prog);
      const ang = Math.atan2(ny - cy, nx - cx) || 0;
      if (arcH) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(a.x, a.y, 4, 2, 0, 0, 7); ctx.fill(); }
      ctx.save(); ctx.translate(x, y);
      if (p.kind === 'arrow' || p.kind === 'bolt') {
        ctx.rotate(ang); ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-8, 0); ctx.stroke();
        ctx.strokeStyle = INK; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(5, 0); ctx.stroke();
        ctx.strokeStyle = '#d8c8a0'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#e6eaf0'; ctx.strokeStyle = INK; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(8.4, 0); ctx.lineTo(4, -2); ctx.lineTo(4, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f0ead8'; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-11, -2.4); ctx.lineTo(-6, -0.4); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-11, 2.4); ctx.lineTo(-6, 0.4); ctx.closePath(); ctx.fill();
      } else if (p.kind === 'boulder') {
        ctx.rotate(this.t * 9 + p.sx);
        ctx.fillStyle = '#b6703c'; ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(0, 0, 5.6, 5, 0, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#7c4a2a'; ctx.beginPath(); ctx.ellipse(-1.6, 1.4, 3, 2.4, 0.5, 0, 7); ctx.fill(); ctx.fillStyle = '#dca070'; ctx.fillRect(1, -3.4, 2, 1.6);
        if (Math.random() < 0.5) this.parts.push({ x: x + rnd(4), y: y + rnd(4), vx: rnd(8), vy: 4, life: 0.5, max: 0.5, c: 'rgba(170,130,95,0.4)', r: 3.4, smoke: true });
      } else if (p.kind === 'bile') {
        const wob = Math.sin(this.t * 22 + p.sx) * 0.25;
        ctx.rotate(ang); ctx.fillStyle = '#8fc03a'; ctx.strokeStyle = 'rgba(30,50,10,0.8)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.ellipse(0, 0, 6.4 * (1 + wob), 4.4 * (1 - wob), 0, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e0ff8a'; ctx.beginPath(); ctx.ellipse(1.6, -1.2, 2.2, 1.3, 0, 0, 7); ctx.fill();
        ctx.restore(); ctx.save();
        glowAt(ctx, x, y, 12, '#b8f05a', 0.5);
        if (Math.random() < 0.7) this.parts.push({ x: x + rnd(5), y: y + rnd(5), vx: rnd(10), vy: 30, life: 0.45, max: 0.45, c: '#a8d84a', r: 1.8, grav: 160 });
      } else {
        const ray = p.kind === 'ray', c = ray ? '#fff2a8' : '#7ad0ff', c2 = ray ? '#ffffff' : '#e8f8ff';
        ctx.rotate(ang); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        const len = ray ? 30 : 18, g2 = ctx.createLinearGradient(-len, 0, 4, 0); g2.addColorStop(0, hexA(c, 0)); g2.addColorStop(1, hexA(c, 0.9));
        ctx.strokeStyle = g2; ctx.lineWidth = ray ? 4 : 5; ctx.beginPath(); ctx.moveTo(-len, 0); ctx.lineTo(0, 0); ctx.stroke();
        ctx.strokeStyle = hexA(c2, 0.9); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-len * 0.5, 0); ctx.lineTo(2, 0); ctx.stroke();
        ctx.restore(); ctx.save();
        glowAt(ctx, x, y, ray ? 10 : 12, c, 1); glowAt(ctx, x, y, 4, c2, 1);
        if (!ray) for (let k = 0; k < 2; k++) { const an = this.t * 14 + k * Math.PI + p.sx; glowAt(ctx, x + Math.cos(an) * 7, y + Math.sin(an) * 4, 2.6, c2, 0.9); }
        if (Math.random() < 0.7) this.parts.push({ x: x + rnd(4), y: y + rnd(4), vx: rnd(14), vy: rnd(14), life: 0.35, max: 0.35, c: hexA(c, 0.8), r: 2.2, glow: true });
      }
      ctx.restore();
    }
  };

  // floating numbers: pop, hang, drift
  R.drawTexts = function (ctx, dt) {
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (let k = this.texts.length - 1; k >= 0; k--) {
      const t = this.texts[k]; t.t += dt; if (t.t > 1.4) { this.texts.splice(k, 1); continue; }
      const s = this.w2s(t.wx, t.wy), pop = t.t < 0.16 ? 0.6 + t.t / 0.16 * 0.6 : Math.max(1, 1.2 - (t.t - 0.16) * 1.4), y = s.y - 46 - ease(Math.min(1, t.t / 1.4)) * 30;
      ctx.globalAlpha = Math.min(1, (1.4 - t.t) * 2.2);
      ctx.font = `700 ${Math.round(14 * pop)}px "Alegreya Sans", sans-serif`;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(16,8,12,0.85)'; ctx.strokeText(t.s, s.x, y);
      ctx.fillStyle = t.c; ctx.fillText(t.s, s.x, y);
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'start';
  };
})();
