'use strict';
// ── painted narration scenes (procedural, animated) ─────────────
const SCENES = {
  kiln:     { sky: ['#0d1b2a', '#2a2440', '#6a3a4a'], hills: ['#1a2a24', '#142019', '#0c140f'], glow: '#ff3a4a', moon: [0.78, 0.2], motif: 'tower' },
  fen:      { sky: ['#0a1416', '#18302e', '#3a5248'], hills: ['#1a2a26', '#101c1a', '#0a1210'], glow: '#bfe8ff', moon: [0.25, 0.18], motif: 'fonts' },
  throne:   { sky: ['#140606', '#3a0f0a', '#a03a14'], hills: ['#2a1210', '#1a0a08', '#0c0504'], glow: '#ff8a3a', moon: null, motif: 'volcano' },
  epilogue: { sky: ['#1a1a3a', '#6a4a6a', '#f0a070'], hills: ['#3a2a3a', '#2a1e2c', '#1a121c'], glow: '#ffe0b0', moon: null, motif: 'dawn' },
};
const sceneCache = {};
function ridge(seed, w, h, base, amp, rough) {
  const r = mulberry32(seed), n = makeNoise(r), pts = [];
  for (let x = 0; x <= w + 20; x += 8) pts.push([x, h * base - n(x * rough / w * 6, seed, 4) * h * amp]);
  return pts;
}
function paintScene(ctx, w, h, theme, t) {
  const S = SCENES[theme] || SCENES.kiln, key = theme + w + 'x' + h;
  if (!sceneCache[key]) {
    const rng = mulberry32(theme.length * 997 + 3);
    sceneCache[key] = {
      stars: Array.from({ length: 140 }, () => [rng() * w, rng() * h * 0.6, rng() * 1.3 + 0.2, rng() * 6]),
      r: [ridge(11, w, h, 0.62, 0.22, 1.2), ridge(23, w, h, 0.74, 0.16, 2), ridge(37, w, h, 0.88, 0.1, 3)],
      motes: Array.from({ length: 70 }, () => [rng() * w, rng() * h, rng() * 2 + 0.5, rng() * 6.28, rng() * 0.5 + 0.2]),
    };
  }
  const C = sceneCache[key];
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, S.sky[0]); sky.addColorStop(0.6, S.sky[1]); sky.addColorStop(1, S.sky[2]);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  if (theme !== 'throne') for (const [x, y, r, p] of C.stars) { ctx.fillStyle = `rgba(255,245,230,${0.3 + 0.3 * Math.sin(t * 1.5 + p)})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
  if (S.moon) {
    const [mx, my] = [S.moon[0] * w, S.moon[1] * h], mr = Math.min(w, h) * 0.07;
    const g = ctx.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 4); g.addColorStop(0, 'rgba(255,240,220,0.25)'); g.addColorStop(1, 'rgba(255,240,220,0)');
    ctx.fillStyle = g; ctx.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    ctx.fillStyle = '#f4ead8'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.beginPath(); ctx.arc(mx - mr * 0.3, my - mr * 0.2, mr * 0.25, 0, 7); ctx.arc(mx + mr * 0.35, my + mr * 0.3, mr * 0.18, 0, 7); ctx.fill();
  }
  if (theme === 'epilogue') {
    const sx = w * 0.62, sy = h * 0.7, g = ctx.createRadialGradient(sx, sy, 10, sx, sy, h * 0.7);
    g.addColorStop(0, 'rgba(255,230,180,0.9)'); g.addColorStop(0.2, 'rgba(255,180,120,0.35)'); g.addColorStop(1, 'rgba(255,160,100,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  const fillRidge = (pts, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, h); for (const [x, y] of pts) ctx.lineTo(x, y); ctx.lineTo(w, h); ctx.closePath(); ctx.fill(); };
  fillRidge(C.r[0], S.hills[0]);
  // motif on the far ridge
  const glow = (x, y, r, col, a) => { const g = ctx.createRadialGradient(x, y, 1, x, y, r); g.addColorStop(0, hexA(col, a)); g.addColorStop(1, hexA(col, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  const yAt = (pts, x) => { const i = clamp(Math.floor(x / 8), 0, pts.length - 1); return pts[i][1]; };
  const pulse = 0.7 + 0.3 * Math.sin(t * 2.2);
  if (S.motif === 'tower') {
    const x = w * 0.3, y = yAt(C.r[0], x);
    glow(x, y - h * 0.12, h * 0.3, '#ff5a3a', 0.35 * pulse);
    ctx.fillStyle = '#0c0a10'; ctx.beginPath(); ctx.moveTo(x - 22, y + 4); ctx.lineTo(x - 15, y - h * 0.24); ctx.lineTo(x - 3, y - h * 0.27); ctx.lineTo(x + 6, y - h * 0.22); ctx.lineTo(x + 18, y - h * 0.26); ctx.lineTo(x + 22, y + 4); ctx.fill();
    for (let k = 0; k < 4; k++) { ctx.fillStyle = `rgba(255,${120 + k * 30},60,${0.6 * pulse})`; ctx.fillRect(x - 6 + (k % 2) * 8, y - h * 0.08 - k * h * 0.04, 4, 6); }
    for (let k = 0; k < 6; k++) { const yy = y - h * 0.27 - ((t * 30 + k * 40) % (h * 0.3)); ctx.fillStyle = `rgba(60,50,60,${0.35 * (1 - (y - h * 0.27 - yy) / (h * 0.3))})`; ctx.beginPath(); ctx.arc(x + Math.sin(t + k) * 10 + k * 3, yy, 14 + k * 3, 0, 7); ctx.fill(); }
  } else if (S.motif === 'volcano') {
    const x = w * 0.55, y = h * 0.62;
    glow(x, y - h * 0.3, h * 0.5, '#ff6a2a', 0.45 * pulse);
    ctx.fillStyle = '#1c0a08'; ctx.beginPath(); ctx.moveTo(x - w * 0.35, y + h * 0.05); ctx.lineTo(x - w * 0.05, y - h * 0.32); ctx.lineTo(x + w * 0.05, y - h * 0.32); ctx.lineTo(x + w * 0.38, y + h * 0.05); ctx.fill();
    ctx.strokeStyle = `rgba(255,120,40,${0.7 * pulse})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 4, y - h * 0.32); ctx.quadraticCurveTo(x - 30, y - h * 0.15, x - 60, y); ctx.moveTo(x + 6, y - h * 0.32); ctx.quadraticCurveTo(x + 40, y - h * 0.18, x + 70, y - h * 0.02); ctx.stroke();
    // throne
    ctx.fillStyle = '#0a0404'; ctx.fillRect(x - 14, y - h * 0.38, 28, h * 0.06); ctx.fillRect(x - 14, y - h * 0.44, 6, h * 0.08); ctx.fillRect(x + 8, y - h * 0.44, 6, h * 0.08); ctx.fillRect(x - 10, y - h * 0.47, 20, h * 0.05);
    glow(x, y - h * 0.42, 30, '#ff2a3a', 0.9 * pulse);
  } else if (S.motif === 'fonts') {
    for (const fx of [0.3, 0.7]) {
      const x = w * fx, y = yAt(C.r[1], x) + 10;
      glow(x, y - 30, 120, '#a8e0ff', 0.35 * pulse);
      ctx.fillStyle = 'rgba(200,240,255,0.85)'; ctx.beginPath(); ctx.moveTo(x, y - 70 - Math.sin(t * 2 + fx * 9) * 6); ctx.lineTo(x + 10, y - 40); ctx.lineTo(x, y - 24); ctx.lineTo(x - 10, y - 40); ctx.closePath(); ctx.fill();
    }
  } else if (S.motif === 'dawn') {
    const x = w * 0.62, y = yAt(C.r[0], x);
    ctx.fillStyle = '#1c1016'; ctx.beginPath(); ctx.moveTo(x - 30, y + 2); ctx.quadraticCurveTo(x - 32, y - 50, x - 12, y - 70); ctx.lineTo(x + 12, y - 70); ctx.quadraticCurveTo(x + 32, y - 50, x + 30, y + 2); ctx.fill();
    glow(x, y - 36, 50, '#ff4a5a', 0.6 * pulse);
  }
  fillRidge(C.r[1], S.hills[1]);
  // silhouetted figures on the mid ridge: two hooded magi facing each other
  if (theme !== 'epilogue') for (const [fx, f] of [[0.18, 1], [0.84, -1]]) {
    const x = w * fx, y = yAt(C.r[1], x) + 2;
    ctx.save(); ctx.translate(x, y); ctx.scale(f, 1);
    ctx.fillStyle = '#07050a'; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-6, -36); ctx.quadraticCurveTo(0, -48, 6, -36); ctx.lineTo(12, 0); ctx.fill();
    ctx.strokeStyle = '#07050a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(14, -52); ctx.stroke();
    glow(14, -54, 14, fx < 0.5 ? '#ff3a4a' : '#5a9aff', 0.9 * pulse);
    ctx.restore();
  }
  fillRidge(C.r[2], S.hills[2]);
  // drifting motes (embers, fireflies, ash)
  for (const m of C.motes) {
    const x = (m[0] + Math.sin(t * m[4] + m[3]) * 20) % w, y = (m[1] - t * 12 * m[4] + h * 10) % h;
    const col = theme === 'throne' ? '255,140,60' : theme === 'fen' ? '200,255,180' : theme === 'epilogue' ? '255,230,200' : '255,90,100';
    ctx.fillStyle = `rgba(${col},${0.25 + 0.35 * Math.sin(t * 2 + m[3])})`; ctx.beginPath(); ctx.arc(x, y, m[2], 0, 7); ctx.fill();
  }
  // vignette
  const v = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.65)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
  const bottom = ctx.createLinearGradient(0, h * 0.5, 0, h); bottom.addColorStop(0, 'rgba(0,0,0,0)'); bottom.addColorStop(1, 'rgba(5,3,8,0.85)');
  ctx.fillStyle = bottom; ctx.fillRect(0, h * 0.5, w, h * 0.5);
}
