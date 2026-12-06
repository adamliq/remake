'use strict';
// ── unit miniatures ───────────────────────────────────────────
// Hand-drawn in code: inked outlines, two-tone shading, livery in the owner's colours,
// walk cycles and a weapon swing on every strike. Feet at (0,0), facing +x, y up is negative.
Renderer.prototype.sprite = function (ctx, kind, col, u, big) {
  const t = this.t || 0, a = u.anim || 0;
  const step = u.moving ? Math.sin(a * 2) : 0;
  const sw = clamp((u.lunge || 0) / 0.18, 0, 1);            // 1 at the moment of a strike, easing to 0
  const br = u.moving ? 0 : Math.sin(t * 2.2 + (u.id || 0)) * 0.45; // idle breathing
  const INK = 'rgba(22,12,18,0.9)', skin = '#e2b690', skinD = '#b98862';
  const steel = '#b9c0ca', steelD = '#7c8490', steelL = '#e6eaf0', leather = '#6b4528', leatherD = '#42291a', wood = '#7a5230', gold = '#e0b04c';
  ctx.save(); ctx.scale(u.face || 1, 1);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';

  const poly = (pts, fill, ink = INK, lw = 0.9) => {
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (ink) { ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke(); }
  };
  const ell = (x, y, rx, ry, fill, ink = INK, rot = 0, lw = 0.9) => {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, 7);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (ink) { ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke(); }
  };
  const line = (pts, c, lw) => {
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.stroke();
  };
  const inked = (pts, c, lw) => { line(pts, INK, lw + 1.4); line(pts, c, lw); };
  const glow = (x, y, r, c0, c1) => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, c0); g.addColorStop(1, c1);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore();
  };
  // a striding pair of legs with boots
  const legs = (c, boot, h = 9, w = 3.4, gap = 0.6) => {
    for (const s of [-1, 1]) {
      const ph = step * s, fx = s * (w / 2 + gap) - w / 2 + ph * 2.2, lift = Math.max(0, -ph) * 1.6;
      poly([s * (w / 2 + gap) - w / 2, -h, s * (w / 2 + gap) + w / 2, -h, fx + w, -lift - 2.2, fx, -lift - 2.2], c);
      poly([fx - 0.4, -lift - 2.6, fx + w + 1.6, -lift - 2.6, fx + w + 2.2, -lift, fx - 0.4, -lift], boot);
    }
  };
  const head = (y, r = 4.1, c = skin) => {
    ell(0, y, r, r * 1.05, c);
    ctx.fillStyle = skinD; ctx.beginPath(); ctx.ellipse(-r * 0.35, y + r * 0.2, r * 0.55, r * 0.75, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#20141a'; ctx.fillRect(r * 0.38, y - r * 0.2, 1.1, 1.3);
  };
  // rotate a limb or weapon about a pivot
  const at = (x, y, ang, fn) => { ctx.save(); ctx.translate(x, y); ctx.rotate(ang); fn(); ctx.restore(); };
  const tabard = (y0, y1, w0, w1, c) => {
    poly([-w0, y0, w0, y0, w1, y1, -w1, y1], c);
    ctx.fillStyle = shade(c, -0.28); ctx.beginPath(); ctx.moveTo(-w0, y0); ctx.lineTo(-w0 * 0.2, y0); ctx.lineTo(-w1 * 0.3, y1); ctx.lineTo(-w1, y1); ctx.closePath(); ctx.fill();
  };
  const robe = (c, y0, w0, w1, sway = 0) => {
    poly([-w0, y0, w0, y0, w1 + sway, -0.5, w1 * 0.4 + sway, 0.8, 0, -0.6, -w1 * 0.5 + sway, 0.8, -w1 + sway, -0.5], c);
    ctx.fillStyle = shade(c, -0.3); ctx.beginPath(); ctx.moveTo(-w0, y0); ctx.lineTo(-w0 * 0.1, y0); ctx.lineTo(-w1 * 0.4 + sway, 0); ctx.lineTo(-w1 + sway, -0.5); ctx.closePath(); ctx.fill();
    line([w0 * 0.3, y0 + 3, w1 * 0.55 + sway, -1.5], shade(c, 0.22), 0.8);
  };

  switch (kind) {
    case 'husk': {
      if (u.settled && !u.xform) {
        // wardstone: a fired-clay obelisk whose carved rune fills with ichor
        const ch = u.charge / ECON.huskCap;
        poly([-10, 0, 10, 0, 11, -3, -11, -3], '#5e3a22');
        poly([-8.5, -3, 8.5, -3, 5.2, -31, 0, -38, -5.2, -31], '#a8683c');
        ctx.fillStyle = '#7c4a2a'; ctx.beginPath(); ctx.moveTo(-8.5, -3); ctx.lineTo(-1.2, -3); ctx.lineTo(-0.8, -37); ctx.lineTo(-5.2, -31); ctx.closePath(); ctx.fill();
        line([2, -30, 4.4, -10], '#c88a58', 0.9);
        line([-6, -9, -3, -12, -4.5, -16], '#5e3a22', 0.7); line([4, -6, 2.5, -9], '#5e3a22', 0.7);
        poly([-7.6, -8.5, 7.6, -8.5, 7.9, -5.5, -7.9, -5.5], col.main, INK, 0.7);
        ctx.fillStyle = '#3c2416'; ctx.beginPath(); ctx.moveTo(0, -28.5); ctx.lineTo(3.6, -20.5); ctx.lineTo(0, -12); ctx.lineTo(-3.6, -20.5); ctx.closePath(); ctx.fill();
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,44,74,${0.22 + 0.78 * ch})`;
        ctx.beginPath(); ctx.moveTo(0, -27); ctx.lineTo(2.8, -20.5); ctx.lineTo(0, -13.5); ctx.lineTo(-2.8, -20.5); ctx.closePath(); ctx.fill();
        ctx.restore();
        if (ch >= 1) glow(0, -20.5, 15, 'rgba(255,60,90,0.6)', 'rgba(255,60,90,0)');
      } else {
        // clay husk: a squat kiln-golem with a cracked, glowing chest
        legs('#8a5430', '#6a3e22', 7.5, 4.4, 0.8);
        at(-7.5, -19 + br, 0.25 + step * 0.35, () => { poly([-2.3, 0, 2.3, 0, 2.8, 9, -2.8, 9], '#96592f'); ell(0, 10.5, 3.1, 2.8, '#8a5430'); });
        poly([-8, -9, 8, -9, 9.5, -19 + br, 6, -24 + br, -6, -24 + br, -9.5, -19 + br], '#b6743f');
        ctx.fillStyle = '#8f5830'; ctx.beginPath(); ctx.moveTo(-8, -9); ctx.lineTo(-2, -9); ctx.lineTo(-3, -24 + br); ctx.lineTo(-6, -24 + br); ctx.lineTo(-9.5, -19 + br); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#d09a62'; ctx.beginPath(); ctx.ellipse(3.5, -20 + br, 3.2, 2.2, -0.3, 0, 7); ctx.fill();
        line([-1, -21 + br, 1.5, -17 + br, -0.5, -14 + br, 2, -11], '#5e3a22', 0.8);
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; line([1.5, -17 + br, -0.5, -14 + br], 'rgba(255,60,80,0.9)', 1.1); ctx.restore();
        poly([-8.2, -11.5, 8.2, -11.5, 8, -9, -8, -9], col.main, INK, 0.7);
        at(7.5, -19 + br, -0.25 - step * 0.35, () => { poly([-2.3, 0, 2.3, 0, 2.8, 9, -2.8, 9], '#b6743f'); ell(0, 10.5, 3.1, 2.8, '#a8683c'); });
        poly([-5, -24 + br, 5, -24 + br, 5.6, -30 + br, 3, -33 + br, -3, -33 + br, -5.6, -30 + br], '#b6743f');
        ctx.fillStyle = '#8f5830'; ctx.fillRect(-5, -31 + br, 3.4, 6.5);
        ctx.fillStyle = '#2a160e'; ctx.fillRect(0.2, -29.6 + br, 5, 2.4);
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#ff3a5a'; ctx.fillRect(1.2, -29.2 + br, 3.4, 1.5); ctx.restore();
      }
      break;
    }
    case 'bulwark': {
      poly([-14, -2, 0, 5, 0, -19, -14, -26], '#655a50');
      poly([0, 5, 14, -2, 14, -26, 0, -19], '#877c6e');
      poly([-14, -26, 0, -33, 14, -26, 0, -19], '#aba08e');
      // merlons
      for (const [x, y] of [[-10.5, -27.7], [-3.5, -31.2], [3.5, -31.2], [10.5, -27.7]]) { poly([x - 3, y, x, y - 1.5, x + 3, y, x + 3, y - 3.5, x, y - 5, x - 3, y - 3.5], '#b9ae9a', INK, 0.7); }
      ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(-14, -18); ctx.lineTo(0, -11); ctx.lineTo(14, -18); ctx.moveTo(-14, -10); ctx.lineTo(0, -3); ctx.lineTo(14, -10);
      ctx.moveTo(-7, -22.5); ctx.lineTo(-7, -14.5); ctx.moveTo(7, -14.5); ctx.lineTo(7, -22.5); ctx.moveTo(-10, -12); ctx.lineTo(-10, -4); ctx.moveTo(-3.5, -8.8); ctx.lineTo(-3.5, -1); ctx.moveTo(4, -5); ctx.lineTo(4, 3); ctx.moveTo(10, -16); ctx.lineTo(10, -8); ctx.stroke();
      ctx.fillStyle = 'rgba(90,130,60,0.55)'; ctx.beginPath(); ctx.ellipse(-9, -3, 4, 1.8, 0.45, 0, 7); ctx.fill();
      poly([2.5, -17.5, 9.5, -21, 9.5, -11, 6, -7.2, 2.5, -7.5], col.main, INK, 0.7);
      ctx.fillStyle = col.light; ctx.fillRect(5.2, -16, 1.6, 5);
      break;
    }
    case 'pikeman': {
      legs('#5a4a3c', leatherD);
      // pike behind the body, thrust forward on a strike
      at(1, -14, 0.38 + sw * 0.75, () => {
        inked([0, 14, 0, -31], wood, 1.5);
        poly([0, -38, -1.9, -31, 1.9, -31], steelL, INK, 0.7);
        poly([0.6, -29.5, 6, -28, 0.6, -25.5], col.main, INK, 0.6);
      });
      tabard(-19 + br, -7, 5, 6, '#9aa2ac');                   // mail hauberk
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; for (let y = -17; y < -8; y += 2.4) ctx.fillRect(0, y + br, 4.6, 0.7);
      poly([-4.2, -19 + br, 4.2, -19 + br, 4.6, -8.5, 0, -6.2, -4.6, -8.5], col.main);   // tabard
      ctx.fillStyle = col.dark; ctx.fillRect(-4.2, -12.6, 8.6, 1.5);
      ctx.fillStyle = col.light; ctx.fillRect(-0.8, -17.5 + br, 1.6, 4.2);
      head(-22.5 + br);
      poly([-6.6, -23.4 + br, 6.6, -23.4 + br, 5.2, -24.8 + br, -5.2, -24.8 + br], steelD);          // kettle-helm brim
      ctx.beginPath(); ctx.arc(0, -24.8 + br, 4.5, Math.PI, 0); ctx.closePath(); ctx.fillStyle = steel; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.stroke();
      line([-2, -28 + br, 1, -28.6 + br], steelL, 0.8);
      // kite shield
      poly([-10, -19, -3.4, -19.6, -3, -11, -6.5, -4.8, -10.2, -11], col.dark);
      poly([-9, -18, -6.7, -18.2, -6.6, -6.6, -9.2, -11.2], col.main, null);
      ell(-6.6, -14, 1.3, 1.3, gold, INK, 0, 0.6);
      break;
    }
    case 'archer': {
      const draw = sw;                                           // string snaps forward as the arrow leaves
      legs('#4a3c2a', leatherD);
      poly([-5.4, -19 + br, -1, -20 + br, -6.6, -4, -8.6, -6.5], '#35472a');       // cloak tail
      poly([-7.4, -19, -4.4, -19.6, -3.8, -8, -6.6, -7.4], leather, INK, 0.7);    // quiver
      for (const x of [-6.6, -5.4, -4.4]) { line([x, -19.4, x - 0.4, -22.6], '#d8d2c0', 0.7); }
      tabard(-19 + br, -7, 4.6, 5.4, '#587038');
      ctx.fillStyle = leather; ctx.fillRect(-5.2, -11.6, 10.6, 1.8);
      poly([-1.2, -11.8, 1.4, -11.8, 1.4, -9.4, -1.2, -9.4], col.main, INK, 0.6);
      line([-4.2, -18.5 + br, 3.6, -11], leatherD, 1.1);
      head(-22.3 + br);
      poly([-5.4, -20.2 + br, -5.2, -25.4 + br, -1.4, -28.4 + br, 3.6, -26.6 + br, 4.6, -23.2 + br, 2.2, -24.6 + br, -2.2, -23.8 + br, -3.2, -19.6 + br], '#3e5430');   // hood
      ctx.fillStyle = col.main; ctx.fillRect(-4.6, -20.6 + br, 3.2, 1.3);
      // longbow, string and nocked arrow
      const bx = 6.5, by = -15.5;
      ctx.beginPath(); ctx.arc(bx - 4, by, 12.5, -1.12, 1.12); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(bx - 4, by, 12.5, -1.12, 1.12); ctx.strokeStyle = '#9a6a3a'; ctx.lineWidth = 1.7; ctx.stroke();
      const tx = bx - 4 + 12.5 * Math.cos(1.12), ty0 = by - 12.5 * Math.sin(1.12), ty1 = by + 12.5 * Math.sin(1.12), pull = tx - 5.5 * (1 - draw);
      line([tx, ty0, pull, by, tx, ty1], '#efe9d8', 0.6);
      if (draw < 0.6) { line([pull, by, pull + 12, by], '#d8c8a0', 0.9); poly([pull + 12, by - 1.3, pull + 14.6, by, pull + 12, by + 1.3], steelL, INK, 0.5); }
      inked([1.5, -16.5 + br, pull, by], '#587038', 1.9);
      ell(pull, by, 1.3, 1.3, skin, INK, 0, 0.6);
      break;
    }
    case 'knight': {
      const g = u.moving ? Math.sin(a * 2.5) : 0, g2 = u.moving ? Math.cos(a * 2.5) : 0, hb = u.moving ? Math.abs(g) * 1.2 : 0;
      const hc = '#ece4d2', hd = '#c8bea8';
      const hleg = (x, ph, c) => at(x, -10, ph * 0.55, () => { poly([-1.5, 0, 1.5, 0, 1.2, 8, -1.2, 8], c, INK, 0.8); poly([-1.6, 8, 1.8, 8, 2.2, 10, -1.6, 10], '#3a2c22', INK, 0.6); });
      hleg(-9, -g, hd); hleg(8, g2, hd);
      // tail
      ctx.beginPath(); ctx.moveTo(-13, -15 - hb); ctx.quadraticCurveTo(-21, -15 - hb + g * 2, -19, -4); ctx.quadraticCurveTo(-16, -9, -12.5, -11 - hb); ctx.closePath(); ctx.fillStyle = '#b8ac90'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke();
      ell(0, -13 - hb, 13.5, 6.2, hc);
      // neck and head
      poly([8, -17 - hb, 15, -27 - hb, 19.5, -24.5 - hb, 14.5, -11 - hb], hc);
      poly([14.6, -28.6 - hb, 19.6, -27 - hb, 24.4, -21.6 - hb, 22.6, -19.4 - hb, 17.4, -21.4 - hb], hc);
      poly([15.2, -28.4 - hb, 16.2, -32 - hb, 17.8, -28 - hb], hc, INK, 0.7);
      ctx.fillStyle = '#20141a'; ctx.fillRect(19.2, -25.4 - hb, 1.2, 1.3);
      poly([15.2, -28.2 - hb, 19.8, -27 - hb, 21.8, -24.4 - hb, 17.8, -24.2 - hb], steel, INK, 0.7);     // chanfron
      line([8.6, -18 - hb, 14, -27.4 - hb], '#b8ac90', 2.2);                                        // mane
      // caparison in livery
      poly([-12.6, -17.5 - hb, 10.6, -17.5 - hb, 12.4, -6.4 - hb, 8, -4.6 - hb, 3.4, -6.6 - hb, -1.4, -4.6 - hb, -6, -6.6 - hb, -10.4, -4.6 - hb, -13.6, -7 - hb], col.main);
      poly([-12.6, -17.5 - hb, -5, -17.5 - hb, -6, -6.6 - hb, -10.4, -4.6 - hb, -13.6, -7 - hb], col.dark, null);
      line([-12, -9.4 - hb, 11.6, -9.4 - hb], gold, 0.9);
      line([19.6, -22.6 - hb, 5.5, -19 - hb], leatherD, 0.8);                                       // reins
      hleg(-6, g, hc); hleg(11, -g2, hc);
      // rider
      const ry = -hb;
      poly([-2.6, -18 + ry, 2.4, -18 + ry, 4.4, -10 + ry, 1.2, -9.4 + ry], steelD);                // leg
      poly([0.8, -10 + ry, 5.2, -10.4 + ry, 5.8, -8.2 + ry, 0.8, -8 + ry], steelD, INK, 0.7);
      tabard(-29 + ry, -17, 4.4, 5, steel);
      poly([-3.4, -28.6 + ry, 3.4, -28.6 + ry, 3.8, -18.4 + ry, -3.8, -18.4 + ry], col.main, INK, 0.7);
      ctx.fillStyle = gold; ctx.fillRect(-0.7, -27 + ry, 1.4, 6.4); ctx.fillRect(-2.4, -25.2 + ry, 4.8, 1.3);
      // lance: couched, dips and drives forward on a strike
      at(1, -22 + ry, -0.3 + sw * 0.3, () => {
        ctx.translate(sw * 5, 0);
        inked([-10, 0, 25, 0], '#e2c070', 1.9);
        poly([25, -1.6, 30.5, 0, 25, 1.6], steelL, INK, 0.6);
        poly([0, -2.6, 3.6, -2.2, 3.6, 2.2, 0, 2.6], steelD, INK, 0.6);
        poly([20, -1, 20, -6.4, 14, -4.4, 15.4, -1], col.light, INK, 0.6);
      });
      poly([-7.4, -27 + ry, -1.6, -27.6 + ry, -1.2, -20 + ry, -4.4, -15.6 + ry, -7.6, -20 + ry], col.dark);   // shield
      ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(-4.4, -22.4 + ry, 1.5, 0, 7); ctx.fill();
      poly([-4, -29 + ry, 4.2, -29 + ry, 4.6, -35 + ry, 2.4, -37.4 + ry, -2.4, -37.4 + ry, -4.4, -35 + ry], steelL);   // great helm
      ctx.fillStyle = steelD; ctx.fillRect(-4, -36 + ry, 2.6, 7);
      ctx.fillStyle = '#20141a'; ctx.fillRect(0.4, -34 + ry, 4, 1.2);
      ctx.beginPath(); ctx.moveTo(0, -37.4 + ry); ctx.quadraticCurveTo(-3, -44 + ry, -9 - g * 1.5, -40 + ry); ctx.quadraticCurveTo(-5, -39.4 + ry, -1.6, -37.2 + ry); ctx.closePath(); ctx.fillStyle = col.main; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.7; ctx.stroke();
      break;
    }
    case 'ironclad': {
      ctx.scale(big, big);
      legs(steelD, '#4e545e', 9.5, 4.4, 0.7);
      poly([-7.6, -9, 7.6, -9, 8.4, -22 + br, -8.4, -22 + br], steel);                               // cuirass
      ctx.fillStyle = steelD; ctx.beginPath(); ctx.moveTo(-7.6, -9); ctx.lineTo(-2, -9); ctx.lineTo(-2.6, -22 + br); ctx.lineTo(-8.4, -22 + br); ctx.closePath(); ctx.fill();
      line([2.6, -20 + br, 3.4, -11], steelL, 1);
      poly([-7.8, -9.4, 7.8, -9.4, 8.6, -5.4, 4.4, -4.4, 0, -6, -4.4, -4.4, -8.6, -5.4], steelD);    // tassets
      poly([-3, -21.6 + br, 3, -21.6 + br, 3.4, -7, 0, -5.2, -3.4, -7], col.main, INK, 0.7);
      ctx.fillStyle = gold; ctx.fillRect(-1.9, -17 + br, 3.8, 1.3); ctx.fillRect(-0.65, -19.4 + br, 1.3, 6);
      ell(-8.4, -21.6 + br, 4.6, 3.8, steel); ell(8.4, -21.6 + br, 4.6, 3.8, steelL);                // pauldrons
      line([-11, -22.6 + br, -6.4, -24 + br], steelL, 0.8);
      // visored helm with crest
      poly([-4.8, -23.5 + br, 4.8, -23.5 + br, 5.4, -30 + br, 3.2, -33.6 + br, -3.2, -33.6 + br, -5.4, -30 + br], steel);
      ctx.fillStyle = steelD; ctx.fillRect(-4.8, -32 + br, 3, 8.2);
      poly([0.2, -30.4 + br, 6.6, -29 + br, 5.6, -25.4 + br, 0.2, -25.8 + br], steelL, INK, 0.7);
      ctx.fillStyle = '#16101a'; ctx.fillRect(1.4, -29 + br, 4.2, 1.1); for (let k = 0; k < 3; k++) ctx.fillRect(2 + k * 1.3, -27.2 + br, 0.6, 1.2);
      poly([-1, -33.6 + br, 1, -33.6 + br, 1.6, -38.4 + br, -5.4, -36.6 + br], col.main, INK, 0.7);
      // warhammer: raised at rest, swung down on a strike
      at(8.4, -15 + br, 0.42 + sw * 1.25, () => {
        inked([0, 4, 0, -19], wood, 2);
        poly([-4.6, -24, 4.4, -24, 4.4, -17.6, -4.6, -17.6], steelD);
        poly([4.4, -22.6, 8.4, -20.8, 4.4, -19], steelL, INK, 0.7);
        ctx.fillStyle = steelL; ctx.fillRect(-3.6, -23.2, 1.6, 4.8);
        ell(0, -1.5, 2.6, 2.6, steelD);
      });
      break;
    }
    case 'mender': {
      const rc = u.def.robe || '#3f7a44', sway = step * 1.2;
      // living staff with a budding crook
      at(8.4, 0, 0.04 - sw * 0.3, () => {
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(1.6, -18, 0, -32); ctx.quadraticCurveTo(-0.6, -39, 4.6, -38.4); ctx.quadraticCurveTo(7.4, -36.4, 4.6, -34.4);
        ctx.strokeStyle = INK; ctx.lineWidth = 3.2; ctx.stroke(); ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 1.8; ctx.stroke();
        for (const [x, y, r] of [[-2.6, -33.4, -0.7], [3, -40.6, 0.5], [7.6, -37.4, 1.2], [1.6, -22, 0.9]]) ell(x, y, 3, 1.5, '#86d84e', INK, r, 0.6);
        glow(4.4, -36.2, 6 + sw * 6, 'rgba(160,255,150,0.85)', 'rgba(90,220,90,0)');
      });
      robe(rc, -20 + br, 4.4, 7.6, sway);
      poly([-6.2, -20.6 + br, 6.2, -20.6 + br, 7, -15.4 + br, 3.4, -13.6 + br, 0, -15 + br, -3.4, -13.6 + br, -7, -15.4 + br], '#8a6a48');   // fur mantle
      ctx.fillStyle = '#6a4e34'; ctx.fillRect(-6.4, -19.6 + br, 4, 4.4);
      ctx.fillStyle = col.main; ctx.fillRect(-5.4, -11, 10.8, 1.8);
      ell(0.2, -10.1, 1.3, 1.3, gold, INK, 0, 0.6);
      head(-23.4 + br);
      poly([1.2, -21.6 + br, 4.4, -22.4 + br, 3.4, -16.4 + br, 0.8, -17.6 + br], '#d8d2c0', INK, 0.6);     // beard
      poly([-5, -22 + br, -5.4, -26.4 + br, -1.2, -28.6 + br, 3.6, -27 + br, 4.4, -24.4 + br, -1.2, -25.6 + br, -3, -21.6 + br], shade(rc, -0.18));
      for (const s of [-1, 1]) inked([s * 2.6 - 0.6, -28 + br, s * 5.4 - 0.6, -32.6 + br, s * 4 - 0.6, -34.6 + br], '#c8b48a', 0.9);   // antlers
      for (const s of [-1, 1]) line([s * 4.6 - 0.6, -31.4 + br, s * 6.8 - 0.6, -32.2 + br], '#c8b48a', 0.9);
      inked([3.4, -16 + br, 8.4, -17.4], rc, 2);
      break;
    }
    case 'runeseer': {
      const rc = u.def.robe || '#3a4f9a', sway = step * 1.2, ob = Math.sin(t * 3 + (u.id || 0)) * 1.6;
      at(8.6, 0, 0.03 - sw * 0.35, () => {
        inked([0, 0, 0, -29], '#4a3424', 1.7);
        poly([-2.6, -29, 2.6, -29, 4, -32.6, 0, -31.4, -4, -32.6], gold, INK, 0.6);
        ell(0, -35 + ob * 0.4, 3.2, 3.2, '#bfe9ff', INK, 0, 0.7);
        glow(0, -35 + ob * 0.4, 8 + sw * 7, 'rgba(190,235,255,0.95)', 'rgba(60,150,255,0)');
      });
      robe(rc, -20 + br, 4.4, 7.8, sway);
      ctx.fillStyle = gold; for (const [x, y] of [[2.4, -8], [4.6, -3.6], [-0.6, -4.6]]) { ctx.beginPath(); ctx.moveTo(x, y - 1.3); ctx.lineTo(x + 1, y); ctx.lineTo(x, y + 1.3); ctx.lineTo(x - 1, y); ctx.fill(); }
      line([-7 + sway, -1.6, 7 + sway, -1.6], gold, 0.9);
      ctx.fillStyle = col.main; ctx.fillRect(-5.2, -12, 10.6, 1.8);
      poly([1.6, -11.6, 4.4, -11.6, 4.8, -6, 1.2, -6], '#6a4a2c', INK, 0.6);      // satchel / tome
      head(-23.2 + br);
      poly([0.4, -21.8 + br, 4.6, -22.4 + br, 2.6, -13 + br, 0.4, -16 + br], '#e8e4da', INK, 0.6);     // long beard
      // pointed hat with a bent tip
      poly([-7.6, -24.6 + br, 7.6, -24.6 + br, 5, -26.2 + br, -5, -26.2 + br], shade(rc, -0.25));
      poly([-4.6, -26 + br, 4.6, -26 + br, 1, -36 + br, -3.6, -39.4 + br, -1.6, -34 + br], rc);
      poly([-4.6, -26 + br, 4.6, -26 + br, 4, -28 + br, -4.2, -28 + br], col.main, INK, 0.6);
      ctx.fillStyle = gold; ctx.fillRect(-0.9, -27.7 + br, 1.8, 1.5);
      inked([3.4, -16 + br, 8.6, -18], rc, 2);
      break;
    }
    case 'lantern': {
      const rc = u.def.robe || '#d8cfa8', sway = step * 1.1;
      robe(rc, -20 + br, 4.6, 7.4, sway);
      poly([-3, -20 + br, 3, -20 + br, 3.6, -3, 0, -1.2, -3.6, -3], col.main, INK, 0.7);            // scapular
      ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(0, -13.4 + br, 1.9, 0, 7); ctx.fill();
      for (let k = 0; k < 8; k++) { const an = k / 8 * 6.283; line([Math.cos(an) * 2.5, -13.4 + br + Math.sin(an) * 2.5, Math.cos(an) * 3.7, -13.4 + br + Math.sin(an) * 3.7], gold, 0.6); }
      ctx.fillStyle = leather; ctx.fillRect(-5, -9.6, 10.2, 1.5);
      head(-23.2 + br);
      poly([-4.9, -21.6 + br, -5.2, -26 + br, -1.6, -28.4 + br, 3.2, -27.2 + br, 4.5, -24.6 + br, -0.6, -25.2 + br, -3, -21.2 + br], shade(rc, -0.12));   // cowl
      // mace at the hip
      inked([-6.4, -15, -8.4, -4.6], wood, 1.4); ell(-8.8, -3.4, 2.3, 2.3, steel, INK, 0, 0.7);
      // lantern on a hooked pole, lifted high on a strike
      at(6.4, 0, 0.12 - sw * 0.4, () => {
        inked([0, 0, 0, -33, 4.4, -35.4, 6.4, -33], '#5a4630', 1.5);
        line([6.4, -33, 6.4, -30.4], gold, 0.8);
        poly([3.6, -30.4, 9.2, -30.4, 8.6, -23.6, 4.2, -23.6], gold, INK, 0.7);
        ctx.fillStyle = '#fff6c8'; ctx.fillRect(5.1, -29.2, 2.6, 4.4);
        poly([3, -30.4, 9.8, -30.4, 6.4, -33], shade(gold, -0.25), INK, 0.6);
        glow(6.4, -27, 13 + sw * 9, 'rgba(255,246,190,0.95)', 'rgba(255,220,120,0)');
      });
      inked([3.4, -16 + br, 6.6, -18.6], rc, 2);
      break;
    }
    case 'moth': {
      const fl = Math.sin(t * 14 + (u.id || 0)) * 0.5 + 0.5;
      for (const s of [-1, 1]) {
        ctx.save(); ctx.scale(s, 1);
        // hindwing, then forewing with an eyespot in livery
        ell(8.4, -7.6, 8.6, 4.8, '#b3a4c6', INK, 0.42);
        ctx.fillStyle = 'rgba(70,50,90,0.4)'; ctx.beginPath(); ctx.ellipse(11, -6.4, 3.6, 2, 0.42, 0, 7); ctx.fill();
        ctx.save(); ctx.translate(2, -14); ctx.rotate(-0.5 - fl * 0.42);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(8, -13 - fl * 2, 22, -7); ctx.quadraticCurveTo(25, 0, 17, 5.4); ctx.quadraticCurveTo(8, 6.6, 0, 2.4); ctx.closePath();
        ctx.fillStyle = '#8f7ea6'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.stroke();
        ctx.fillStyle = 'rgba(60,40,80,0.45)'; ctx.beginPath(); ctx.moveTo(22, -7); ctx.quadraticCurveTo(25, 0, 17, 5.4); ctx.quadraticCurveTo(19.4, -1, 17.4, -7.4); ctx.fill();
        line([1, 0.6, 19, -4.6], 'rgba(60,40,80,0.5)', 0.6); line([1, 1.6, 16.6, 3.4], 'rgba(60,40,80,0.5)', 0.6);
        ell(13.4, -1.6, 3.5, 3.5, '#f0e2b0', INK, 0, 0.6); ell(13.4, -1.6, 2.1, 2.1, col.main, null); ell(13.4, -1.6, 0.9, 0.9, '#1a1016', null);
        ctx.restore(); ctx.restore();
      }
      ell(0, -10.5, 3.9, 9.4, '#5a4764');                                                    // furry body
      ctx.fillStyle = '#7e6a8c'; for (let k = 0; k < 4; k++) ctx.fillRect(-3, -15.6 + k * 3.4, 6, 1.1);
      ell(0, -20.4, 3.3, 3, '#6c5878'); ctx.fillStyle = '#ffd86a'; ctx.fillRect(1.2, -21.4, 1.5, 1.5);
      for (const s of [0, 1]) { ctx.beginPath(); ctx.moveTo(1 - s * 2, -23); ctx.quadraticCurveTo(5 - s * 3, -30, 9.4 - s * 4, -27.6 - s * 2.4); ctx.strokeStyle = '#4a3a54'; ctx.lineWidth = 1; ctx.stroke(); }
      // rider with javelin
      poly([-3.4, -17, 3, -17, 3.8, -12.6, -3.8, -12.6], leather, INK, 0.7);
      tabard(-25, -16.4, 3, 3.6, col.main);
      head(-27.4, 3.1);
      poly([-3.6, -27, -3.2, -30.6, 0.6, -31.6, 3.2, -29.6, 0.2, -29.2, -2, -26.4], leatherD, INK, 0.6);
      ctx.fillStyle = '#9fd8ff'; ctx.fillRect(0.6, -28.6, 2.6, 1.3);
      at(2.6, -22, -0.75 + sw * 0.75, () => { ctx.translate(sw * 4, 0); inked([-7, 0, 9.4, 0], '#c9b88a', 1.1); poly([9.4, -1.3, 13, 0, 9.4, 1.3], steelL, INK, 0.5); });
      break;
    }
    case 'bonewalker': {
      const bone = '#efe8d4', boneD = '#b8ae94', sx = step * 1.6;
      inked([-2, -10, -3.4 - sx, -5, -3 - sx, 0], bone, 1.5); inked([2, -10, 3.6 + sx, -5, 3.2 + sx, 0], bone, 1.5);
      line([-4.4 - sx, 0, -1.2 - sx, 0], bone, 1.4); line([2 + sx, 0, 5.4 + sx, 0], bone, 1.4);
      poly([-3.6, -11.6, 3.6, -11.6, 2.6, -9, -2.6, -9], boneD, INK, 0.7);                         // pelvis
      inked([0, -10, 0, -21 + br], bone, 1.5);
      for (let k = 0; k < 4; k++) { const y = -19.6 + br + k * 2.2, w = 4.6 - k * 0.5; ctx.beginPath(); ctx.moveTo(-w, y + 0.8); ctx.quadraticCurveTo(0, y - 1.3, w, y + 0.8); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke(); ctx.strokeStyle = bone; ctx.lineWidth = 1; ctx.stroke(); }
      poly([-5.4, -21.4 + br, 5.4, -21.4 + br, 4, -19 + br, 1.4, -17.6 + br, 0.6, -13.6, -2.6, -12.4, -4.4, -17 + br], col.dark, INK, 0.7);   // tattered tabard
      ctx.fillStyle = col.main; ctx.fillRect(-4.4, -20.6 + br, 8.6, 1.4);
      // battered round shield
      inked([-4.4, -20 + br, -7.4, -14.6], bone, 1.3);
      ell(-7.6, -13.4, 4.6, 5.4, '#6a5240'); ell(-7.6, -13.4, 1.5, 1.7, steelD, INK, 0, 0.6);
      line([-10.4, -16.4, -5.4, -10], 'rgba(0,0,0,0.35)', 0.7); line([-7.6, -18.6, -7.6, -8.4], 'rgba(0,0,0,0.3)', 0.6);
      // skull
      poly([-4.5, -24.6 + br, -4.2, -28.4 + br, -1.6, -30.4 + br, 2.2, -30.2 + br, 4.6, -27.6 + br, 4.6, -24.4 + br, 2.8, -23.4 + br, 2.8, -21.4 + br, -2, -21.4 + br, -2.2, -23.6 + br], bone);
      ctx.fillStyle = boneD; ctx.fillRect(-4, -28 + br, 2.2, 4);
      ctx.fillStyle = '#1a1016'; ctx.fillRect(-0.4, -27 + br, 2, 2.3); ctx.fillRect(2.8, -27 + br, 1.6, 2.3); ctx.fillRect(1.4, -24.6 + br, 0.9, 1.1);
      for (let k = 0; k < 3; k++) ctx.fillRect(-1 + k * 1.3, -22.6 + br, 0.5, 1.2);
      glow(0.6, -25.9 + br, 2.6, 'rgba(210,150,255,1)', 'rgba(150,80,255,0)'); glow(3.6, -25.9 + br, 2.2, 'rgba(210,150,255,1)', 'rgba(150,80,255,0)');
      // notched, rusted sword
      inked([4.4, -20 + br, 7.4, -14.6], bone, 1.3);
      at(7.6, -14.4, 0.5 + sw * 1.5, () => {
        poly([-1.1, -3, 1.1, -3, 1.2, -9, 0.3, -10.4, 1.1, -12, 0.6, -16.6, -0.4, -18.4, -1.1, -15], '#a09488', INK, 0.7);
        ctx.fillStyle = '#8a5a3a'; ctx.fillRect(-0.9, -12.6, 1, 2.4); ctx.fillRect(0, -7.4, 0.9, 1.9);
        inked([-3, -3, 3, -3], '#6a5240', 1.3); inked([0, -3, 0, 1], leatherD, 1.4);
      });
      break;
    }
    case 'shade': {
      const al = ctx.globalAlpha, w = Math.sin(t * 4 + (u.id || 0)) * 2, w2 = Math.cos(t * 3.1 + (u.id || 0)) * 1.6;
      ctx.globalAlpha = al * 0.9;
      const gr = ctx.createLinearGradient(0, -32, 0, 3); gr.addColorStop(0, '#2c2238'); gr.addColorStop(0.55, '#3a2c52'); gr.addColorStop(1, 'rgba(70,50,110,0)');
      // trailing wisps
      ctx.beginPath(); ctx.moveTo(-6, -18); ctx.quadraticCurveTo(-15, -12 + w2, -18 + w, -2); ctx.quadraticCurveTo(-10, -8, -5, -8); ctx.closePath(); ctx.fillStyle = 'rgba(58,44,82,0.55)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-7.4, -22 + br); ctx.quadraticCurveTo(-10.4, -8, -7 + w, 2.4); ctx.lineTo(-3.4, -3); ctx.lineTo(-0.6 - w, 3); ctx.lineTo(2.6, -3); ctx.lineTo(6 + w2, 2.4); ctx.lineTo(7.4, -3.4); ctx.quadraticCurveTo(10.4, -12, 7.4, -22 + br); ctx.closePath();
      ctx.fillStyle = gr; ctx.fill();
      line([-7.4, -22 + br, -9.2, -11], 'rgba(18,10,26,0.7)', 0.9); line([7.4, -22 + br, 9, -11], 'rgba(18,10,26,0.7)', 0.9);
      ctx.fillStyle = col.main; ctx.fillRect(-6.6, -14.2, 13.4, 1.5);
      // deep hood
      poly([-7.6, -19.6 + br, -7.4, -27.4 + br, -2.4, -32.6 + br, 3.6, -31.4 + br, 7.6, -26.4 + br, 7, -19.6 + br, 3, -17.4 + br, -3.6, -17.4 + br], '#2c2238', 'rgba(14,8,20,0.9)');
      poly([-1.6, -27.6 + br, 3.2, -28.6 + br, 6, -25 + br, 5.2, -20.4 + br, 0.4, -19.6 + br, -2.6, -22.6 + br], '#0c0712', null);
      glow(1.2, -24.4 + br, 3.4, 'rgba(215,160,255,1)', 'rgba(150,80,255,0)'); glow(4.2, -24.4 + br, 3, 'rgba(215,160,255,1)', 'rgba(150,80,255,0)');
      // reaching, clawed arm
      at(5.4, -18 + br, -0.35 + sw * 0.75, () => {
        ctx.beginPath(); ctx.moveTo(0, -1.6); ctx.quadraticCurveTo(7, -3.4, 10.4, 1); ctx.lineTo(9.4, 3); ctx.quadraticCurveTo(5.4, 1.6, 0, 3); ctx.closePath(); ctx.fillStyle = '#34284a'; ctx.fill(); ctx.strokeStyle = 'rgba(14,8,20,0.9)'; ctx.lineWidth = 0.8; ctx.stroke();
        for (const [dx, dy] of [[3.6, -1.6], [4.2, 0.6], [3.4, 2.6]]) line([10, 1.6, 10 + dx, 1.6 + dy], '#cbb8e6', 0.9);
        if (sw > 0) glow(13, 2, 5 * sw + 2, 'rgba(200,150,255,0.8)', 'rgba(150,80,255,0)');
      });
      ctx.globalAlpha = al;
      break;
    }
    case 'wyrm': {
      const fl = Math.sin(t * 6 + (u.id || 0)), bone = '#e4dcc4', boneD = '#a89e84', hide = '#566048';
      for (const s of [-1, 1]) {
        ctx.save(); ctx.scale(s, 1);
        const ty = -31 - fl * 8;
        // torn membrane between bone fingers
        ctx.beginPath(); ctx.moveTo(2, -16); ctx.lineTo(13, ty + 3); ctx.lineTo(25, ty + 8); ctx.quadraticCurveTo(21, -18 - fl * 4, 24, -11 - fl * 2); ctx.quadraticCurveTo(18, -14, 16.4, -8.6); ctx.quadraticCurveTo(12, -12.6, 8, -8.6); ctx.closePath();
        ctx.fillStyle = s < 0 ? 'rgba(62,72,50,0.92)' : 'rgba(86,98,70,0.92)'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.fillStyle = 'rgba(20,14,20,0.55)'; ctx.beginPath(); ctx.ellipse(17, -15 - fl * 3, 1.6, 2.4, 0.4, 0, 7); ctx.fill();
        inked([2, -16, 13, ty + 3, 25, ty + 8], bone, 1.2); inked([13, ty + 3, 24, -11 - fl * 2], bone, 0.9); inked([13, ty + 3, 16.4, -8.6], bone, 0.9);
        ctx.restore();
      }
      // serpentine body
      const bodyPath = () => { ctx.beginPath(); ctx.moveTo(-23, -2 - fl); ctx.quadraticCurveTo(-17, -5 + fl, -13, -9); ctx.quadraticCurveTo(-5, -19, 4, -13); ctx.quadraticCurveTo(11, -8.6, 13.6, -18); };
      bodyPath(); ctx.strokeStyle = INK; ctx.lineWidth = 8.6; ctx.stroke();
      bodyPath(); ctx.strokeStyle = hide; ctx.lineWidth = 7; ctx.stroke();
      bodyPath(); ctx.strokeStyle = '#788468'; ctx.lineWidth = 2; ctx.setLineDash([1.4, 3]); ctx.stroke(); ctx.setLineDash([]);
      for (const [x, y] of [[-12, -13], [-7.4, -17.6], [-2, -18.6], [3.4, -16.6], [8.6, -13.4]]) poly([x - 1.4, y + 1.4, x, y - 2.6, x + 1.4, y + 1.4], bone, INK, 0.5);   // spines
      ctx.fillStyle = bone; for (let k = 0; k < 4; k++) ctx.fillRect(-9 + k * 4.4, -11.4 + Math.abs(k - 1.5) * 1.2, 1.6, 3);                                          // bare ribs
      poly([-23, -2 - fl, -27.6, -5.4 - fl, -25.6, -0.6 - fl, -28.4, 1.6 - fl], boneD, INK, 0.6);
      poly([-2.6, -16.6, 2.6, -16.6, 2.2, -13.4, -2.2, -13.4], col.main, INK, 0.6);
      // horned skull, jaw gapes on a strike
      at(14.4, -20.6, -0.2, () => {
        poly([-3.4, -3.6, 4, -4, 9.4, -1.6, 9.6, 0.6, 2, 1, -3.4, 0.4], bone);
        poly([-2.6, -3.6, -6.6, -7.6, -1, -4.4], boneD, INK, 0.6); poly([0.6, -4, -1.4, -8.6, 2.6, -4.2], boneD, INK, 0.6);
        at(-2, 1, 0.16 + sw * 0.6, () => poly([0, 0, 9.6, 0.4, 9, 2.2, 0.4, 2.6], boneD, INK, 0.6));
        ctx.fillStyle = '#1a1016'; ctx.fillRect(1.6, -2.8, 2.5, 2);
        for (let k = 0; k < 3; k++) poly([4.6 + k * 1.6, 0.6, 5.2 + k * 1.6, 2.2, 5.8 + k * 1.6, 0.6], '#fff8e6', null);
        glow(2.8, -1.8, 3.6, 'rgba(210,255,110,1)', 'rgba(120,220,40,0)');
        if (sw > 0) glow(10.4, 1.6, 4 + sw * 5, 'rgba(190,240,90,0.85)', 'rgba(120,220,40,0)');
      });
      break;
    }
    case 'mudwright': {
      ctx.scale(big, big);
      legs('#5e4634', leatherD, 6.4, 4.6, 0.8);
      poly([-7.4, -17.6 + br, -11.4, -15, -12.4, -7, -8, -4.4, -5, -8], '#a8683c');                 // back-basket of clay shot
      ctx.fillStyle = '#7c4a2a'; for (const [x, y] of [[-9.6, -17], [-7.4, -18.4], [-10.4, -19.6]]) { ctx.beginPath(); ctx.arc(x, y + br, 2.2, 0, 7); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.6; ctx.stroke(); }
      poly([-6.6, -6, 6.6, -6, 7.4, -17 + br, -7.4, -17 + br], '#8f6c48');                          // stout leather jerkin
      ctx.fillStyle = '#6c4e32'; ctx.beginPath(); ctx.moveTo(-6.6, -6); ctx.lineTo(-1.6, -6); ctx.lineTo(-2, -17 + br); ctx.lineTo(-7.4, -17 + br); ctx.closePath(); ctx.fill();
      poly([-6.8, -8.6, 6.8, -8.6, 7, -6, -7, -6], col.main, INK, 0.7);
      ell(0, -7.3, 1.4, 1.4, gold, INK, 0, 0.6);
      line([-5.6, -16.6 + br, 5, -9], leatherD, 1.2);
      head(-20.6 + br, 4.5);
      poly([-1.4, -19.6 + br, 5.6, -20 + br, 5, -13.4 + br, 2, -10.6 + br, -1, -13.6 + br], '#b0582c', INK, 0.7);    // great braided beard
      line([1, -14 + br, 1, -11.6 + br], '#7a3a1a', 0.7); line([3.2, -14 + br, 3.2, -12 + br], '#7a3a1a', 0.7);
      poly([-5.6, -22 + br, 5.6, -22 + br, 4.4, -26.6 + br, 0, -28.2 + br, -4.4, -26.6 + br], '#7a5a3c');   // leather cap
      ctx.fillStyle = '#9fd8ff'; ctx.strokeStyle = INK; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(2.4, -24 + br, 1.6, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(-1.4, -24 + br, 1.6, 0, 7); ctx.fill(); ctx.stroke();
      // staff-sling, whipped over on a strike
      at(6.4, -13 + br, -0.35 + sw * 1.5, () => {
        inked([0, 3, 0, -19], wood, 1.7);
        line([0, -19, 3.4, -15, 0.6, -12.6], '#d8c8a0', 0.8);
        if (sw < 0.5) ell(2.6, -14.6, 2.9, 2.6, '#b6703c', INK, 0, 0.7);
      });
      break;
    }
    case 'colossus': {
      ctx.scale(big, big);
      const st = '#5a5a64', stD = '#3c3c46', stL = '#7a7a86', hot = 0.65 + 0.35 * Math.sin(t * 3 + (u.id || 0));
      for (const s of [-1, 1]) { const ph = step * s; poly([s * 4.6 - 3, -10, s * 4.6 + 3, -10, s * 4.6 + 3.6 + ph, -Math.max(0, -ph) * 1.4, s * 4.6 - 3.6 + ph, -Math.max(0, -ph) * 1.4], s < 0 ? stD : st); }
      at(-12.4, -23 + br, 0.12 + step * 0.25, () => { poly([-3, 0, 3, 0, 3.6, 12, -3.6, 12], stD); poly([-4.4, 11, 4.4, 11, 4.6, 16.4, -4.6, 16.4], st); });
      poly([-9.6, -9, 9.6, -9, 12.4, -24 + br, 6, -29.4 + br, -6, -29.4 + br, -12.4, -24 + br], st);
      ctx.fillStyle = stD; ctx.beginPath(); ctx.moveTo(-9.6, -9); ctx.lineTo(-2.6, -9); ctx.lineTo(-3.6, -29.4 + br); ctx.lineTo(-6, -29.4 + br); ctx.lineTo(-12.4, -24 + br); ctx.closePath(); ctx.fill();
      line([5, -27 + br, 8.6, -22 + br, 7.6, -13], stL, 1);
      poly([-9.8, -12, 9.8, -12, 9.6, -9, -9.6, -9], col.main, INK, 0.7);
      // furnace heart and magma seams
      ctx.fillStyle = '#1c1014'; ctx.beginPath(); ctx.arc(1.6, -20 + br, 3.4, 0, 7); ctx.fill();
      glow(1.6, -20 + br, 7, `rgba(255,170,80,${hot})`, 'rgba(255,90,30,0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      line([-6.4, -24 + br, -3, -18 + br, -5, -13], `rgba(255,120,60,${hot})`, 1); line([5.6, -16.6 + br, 7.4, -12.6], `rgba(255,120,60,${hot})`, 1); line([1.6, -16.6 + br, 0.6, -12.6], `rgba(255,120,60,${hot})`, 0.9);
      ctx.restore();
      ell(-12.6, -24 + br, 5.4, 4.6, st); ell(12.6, -24 + br, 5.4, 4.6, stL);
      poly([10, -28.4 + br, 12.4, -33 + br, 14.6, -28 + br], stL, INK, 0.7); poly([-15, -28 + br, -12.6, -32.4 + br, -10.4, -28.4 + br], st, INK, 0.7);
      poly([-4.6, -29.4 + br, 4.6, -29.4 + br, 5, -34.4 + br, 2.6, -37 + br, -2.6, -37 + br, -5, -34.4 + br], st);
      ctx.fillStyle = stD; ctx.fillRect(-4.6, -36 + br, 2.6, 6.6);
      ctx.fillStyle = '#1c1014'; ctx.fillRect(-0.6, -34.6 + br, 5.4, 2.3);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,160,70,${hot})`; ctx.fillRect(0, -34.2 + br, 1.9, 1.5); ctx.fillRect(2.6, -34.2 + br, 1.9, 1.5); ctx.restore();
      // great fist, hammered down on a strike
      at(12.4, -23 + br, -0.12 - step * 0.25 - sw * 1.25, () => { poly([-3, 0, 3, 0, 3.6, 12, -3.6, 12], st); poly([-4.8, 11, 4.8, 11, 5.2, 17, -5.2, 17], stL); line([-3, 14, 4, 14], stD, 0.8); });
      break;
    }
    case 'seraph': {
      const fl = Math.sin(t * 5 + (u.id || 0)) * 0.5 + 0.5, sway = Math.sin(t * 2 + (u.id || 0)) * 1.2;
      for (const s of [-1, 1]) {
        ctx.save(); ctx.scale(s, 1);
        ctx.save(); ctx.translate(2.4, -19); ctx.rotate(-fl * 0.32);
        // three tiers of feathers
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(12, -17, 25, -11); ctx.lineTo(22.6, -6.4); ctx.lineTo(24.6, -2.4); ctx.lineTo(20.4, -0.4); ctx.lineTo(21.4, 4); ctx.lineTo(16.4, 4); ctx.lineTo(16, 8.4); ctx.lineTo(11, 6.6); ctx.lineTo(9, 10.4); ctx.quadraticCurveTo(3, 8, 0, 5); ctx.closePath();
        ctx.fillStyle = s < 0 ? '#ddd5c0' : '#f8f3e6'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke();
        line([3, -1, 21, -8.4], 'rgba(160,140,100,0.6)', 0.7); line([4, 1.6, 18.6, -1], 'rgba(160,140,100,0.6)', 0.7); line([5, 4, 14.4, 4.6], 'rgba(160,140,100,0.6)', 0.7);
        line([1, -1.6, 12.4, -13.6, 24, -10.6], gold, 0.9);
        ctx.restore(); ctx.restore();
      }
      robe('#f4ead2', -20, 3.8, 6.2, sway);
      poly([-4.6, -20.6, 4.6, -20.6, 5, -11.6, 0, -9.4, -5, -11.6], steelL);                         // breastplate
      ctx.fillStyle = steel; ctx.fillRect(-4.4, -20, 2.6, 8.4);
      ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(0.6, -15.6, 1.7, 0, 7); ctx.fill();
      poly([-4.8, -11.6, 4.8, -11.6, 3, -4, 0, -2.4, -3, -4], col.main, INK, 0.7);
      ell(-5.6, -20.4, 3, 2.5, steelL); ell(5.6, -20.4, 3, 2.5, steelL);
      head(-24);
      poly([-4.6, -22.4, -4.8, -26.6, -1.6, -28.8, 2.6, -28, 4.2, -25.6, 0.6, -26.4, -2.4, -24.6, -3.4, -18.6], '#e8c668', INK, 0.6);   // golden hair
      ell(0, -31, 5.2, 1.7, null, gold, 0, 1.3); glow(0, -31, 8, 'rgba(255,236,150,0.6)', 'rgba(255,220,120,0)');
      // flaming sword
      at(6.4, -15, 0.5 + sw * 1.2, () => {
        inked([0, 2.6, 0, -1], leatherD, 1.5); inked([-3.4, -1, 3.4, -1], gold, 1.4);
        poly([-1.4, -1.6, 1.4, -1.6, 1.2, -16, 0, -19, -1.2, -16], '#fff6d0', INK, 0.7);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 4; k++) { const fy = -4 - k * 4.4, fw = Math.sin(t * 11 + k * 1.7 + (u.id || 0)) * 1.4; ctx.fillStyle = 'rgba(255,170,60,0.55)'; ctx.beginPath(); ctx.moveTo(-1.6, fy); ctx.quadraticCurveTo(-3.6 + fw, fy - 3, fw * 0.6, fy - 6.4); ctx.quadraticCurveTo(3.6 + fw, fy - 3, 1.6, fy); ctx.fill(); }
        ctx.restore();
        glow(0, -10, 9 + sw * 6, 'rgba(255,220,130,0.6)', 'rgba(255,150,40,0)');
      });
      break;
    }
    default: { legs('#444', '#222'); tabard(-18, -7, 5, 6, col.main); head(-21); }
  }
  ctx.restore();
};
