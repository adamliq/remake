'use strict';
// ── simulation: economy, orders, movement, combat, fog ─────────

const KILN = { hp: 2400, armor: 0.3, sight: 7, forgeTime: 1.5 };
const SHRINE = { hp: 650, armor: 0.25, sight: 5 };
const REACH = 2.5; // how close a husk must stand to a shrine (or a unit to the kiln) to change shape

class Game {
  constructor(cfg) {
    this.cfg = cfg;
    const m = generateMap({ size: cfg.size, seed: cfg.seed, biome: cfg.biome });
    this.map = m; this.N = m.N; this.terr = m.terr; this.biome = m.biome;
    const NN = this.N * this.N;
    this.bgrid = new Int32Array(NN);
    this.occ = new Int32Array(NN);
    this.occF = new Int32Array(NN);
    this.ents = new Map(); this.units = []; this.blds = [];
    this.nextId = 1; this.time = 0; this.rng = mulberry32((cfg.seed || 1) * 31 + 7);
    this.fx = []; this.sfx = []; this.alerts = []; this.delayed = []; this.projs = [];
    this.human = cfg.human ?? 0;          // -1 = spectator (attract mode)
    this.objective = cfg.objective || { type: 'kiln' };
    this.over = null;
    this.vis = new Uint8Array(NN); this.explored = new Uint8Array(NN);
    this.visT = 0; this.fontT = 0; this.winT = 0; this.alertT = { attack: -99, mouth: -99, ichor: -99 };
    this.plinths = m.plinths.map(p => ({ x: p.x, y: p.y, shrine: 0 }));
    this.fonts = m.fonts.map(f => ({ x: f.x, y: f.y, owner: -1, cap: 0, capBy: -1 }));
    this.fontHold = [0, 0];
    this.relics = (m.relics || []).map(r => ({ x: r.x, y: r.y, kind: r.kind }));
    this.players = [0, 1].map(i => ({
      id: i, color: PLAYER_COLORS[i], ichor: ECON.startIchor, xp: 0, xpTotal: 0,
      known: new Set(START_KNOWN), researched: 0, kiln: 0, forgeQueue: 0, forgeT: 0, rally: null,
      spellCd: {}, ai: cfg.ai?.[i] || null, income: 1, defeated: false, mouth: null,
    }));
    this.stats = [0, 1].map(() => ({ forged: 0, transformed: 0, raised: 0, gathered: 0, kills: 0, losses: 0, spells: 0, peak: 0 }));
    for (const p of this.players) if (p.ai) p.income = DIFFICULTY[p.ai].income;
    this.setup();
  }

  // ── geometry helpers ────────────────────────────────────────
  idx(x, y) { return y * this.N + x; }
  inb(x, y) { return x >= 0 && y >= 0 && x < this.N && y < this.N; }
  tAt(x, y) { return this.terr[this.idx(x, y)]; }
  walkable(x, y) { return this.inb(x, y) && TERRAIN[this.tAt(x, y)].pass && !this.bgrid[this.idx(x, y)]; }
  passFor(u, x, y) { return u.flier ? this.inb(x, y) : this.walkable(x, y); }
  gridOf(u) { return u.flier ? this.occF : this.occ; }
  center(e) { return e.cls === 'unit' ? { x: e.x, y: e.y } : { x: e.x + e.w / 2, y: e.y + e.h / 2 }; }
  // distance from point to an entity's body (units: centre; buildings: rectangle edge + 0.8)
  rdist(px, py, e) {
    if (e.cls === 'unit') return dist(px, py, e.x, e.y);
    const dx = Math.max(e.x - px, 0, px - (e.x + e.w)), dy = Math.max(e.y - py, 0, py - (e.y + e.h));
    return Math.hypot(dx, dy) + 0.8;
  }
  moveFactor(u, t) {
    if (u.flier) return 1;
    const d = u.def;
    if (t === T.FOREST && d.forest) return 1;
    if (t === T.SWAMP && d.mire) return 1;
    if (t === T.SWAMP && d.mireSlow) return 0.35;
    return TERRAIN[t].move || 1;
  }
  enemyOf(a, b) { return a !== b && a >= 0 && b >= 0; }

  // ── setup ───────────────────────────────────────────────────
  setup() {
    const m = this.map;
    for (let p = 0; p < 2; p++) {
      const k = m.kilns[p];
      const kiln = this.addBld('kiln', null, p, k.x - 1, k.y - 1, 3);
      this.players[p].kiln = kiln.id;
      this.players[p].mouth = p === 0 ? { x: k.x, y: k.y + 2 } : { x: k.x, y: k.y - 2 };
      kiln.mouth = this.players[p].mouth;
    }
    m.plinths.forEach((pl, i) => { if (pl.owner >= 0) this.raiseShrine(i, pl.type, pl.owner, true); });
    for (let p = 0; p < 2; p++) {
      const bonus = this.cfg.aiBonus && this.players[p].ai;
      const n = bonus ? 7 : ECON.startHusks;
      if (bonus) this.players[p].ichor = 260;
      const spots = this.freeTilesNear(m.kilns[p].x, m.kilns[p].y, n, 2.5, 6, false);
      for (const s of spots) { const u = this.spawn('husk', p, s.x, s.y); u.settled = true; u.charge = 4; }
      if (bonus) {
        const P = this.players[p]; P.known.add('shrine:barrow'); P.known.add('unit:shade');
        // claim the nearest free plinth as a barrow
        let best = -1, bd = 1e9;
        this.plinths.forEach((pl, i) => { if (pl.shrine) return; const d = dist(pl.x, pl.y, m.kilns[p].x, m.kilns[p].y); if (d < bd) { bd = d; best = i; } });
        if (best >= 0) this.raiseShrine(best, 'barrow', p, true);
        for (const s of this.freeTilesNear(m.kilns[p].x, m.kilns[p].y, 4, 3, 8, false)) this.spawn('bonewalker', p, s.x, s.y);
      }
    }
    this.updateVis(true);
  }

  addBld(kind, type, owner, x, y, size) {
    const b = { id: this.nextId++, cls: 'bld', kind, type, owner, x, y, w: size, h: size, hitFlash: 0, raise: 1, dead: false };
    if (kind === 'kiln') { b.hp = b.maxhp = KILN.hp; b.armor = KILN.armor; b.sight = KILN.sight; }
    else { b.hp = b.maxhp = SHRINE.hp; b.armor = SHRINE.armor; b.sight = SHRINE.sight; }
    for (let j = y; j < y + size; j++) for (let i = x; i < x + size; i++) this.bgrid[this.idx(i, j)] = b.id;
    this.ents.set(b.id, b); this.blds.push(b);
    return b;
  }

  spawn(kind, owner, x, y) {
    const def = UNITS[kind];
    const u = {
      id: this.nextId++, cls: 'unit', kind, def, owner, x: x + 0.5, y: y + 0.5, tx: x, ty: y, nx: x, ny: y,
      hp: def.hp, maxhp: def.hp, order: null, path: null, pi: 0, moving: false, goal: null, wait: 0, blocks: 0,
      cd: 0, healCd: 0, settled: false, idleT: 0, charge: 0, fullT: 0, xform: null, haste: 0, bind: 0,
      face: 1, anim: this.rng() * 10, lunge: 0, hitFlash: 0, flier: !!def.flier, scanT: this.rng() * 0.5, repathT: 0,
      dead: false, born: this.time, awaiting: false,
      skillCd: 0, armorBuff: 0, fear: 0, daze: 0, poison: 0, poisonBy: -1, empower: 0, relic: null, risen: false,
    };
    const g = this.gridOf(u), i = this.idx(x, y);
    if (!g[i]) g[i] = u.id;
    this.ents.set(u.id, u); this.units.push(u);
    return u;
  }

  freeTilesNear(cx, cy, n, rMin, rMax, avoidClaimed = true, flier = false) {
    const out = [], claimed = avoidClaimed ? this.claimedSet() : null;
    const cands = [];
    for (let y = Math.floor(cy - rMax); y <= cy + rMax; y++) for (let x = Math.floor(cx - rMax); x <= cx + rMax; x++) {
      const d = dist(x, y, cx, cy);
      if (d < rMin || d > rMax || !this.inb(x, y)) continue;
      const i = this.idx(x, y);
      if (flier ? this.occF[i] : (!this.walkable(x, y) || this.occ[i])) continue;
      if (!flier && this.isReservedTile(x, y)) continue;
      if (claimed && claimed.has(i)) continue;
      cands.push({ x, y, d: d + this.rng() * 0.8 });
    }
    cands.sort((a, b) => a.d - b.d);
    for (const c of cands) { out.push(c); if (out.length >= n) break; }
    return out;
  }
  // tiles we keep husks off when scattering: plinths, forge mouths, roads next to the kiln
  isReservedTile(x, y) {
    for (const p of this.players) if (p.mouth && Math.abs(p.mouth.x - x) <= 1 && Math.abs(p.mouth.y - y) <= 1) return true;
    for (const pl of this.plinths) if (!pl.shrine && x >= pl.x && x <= pl.x + 1 && y >= pl.y && y <= pl.y + 1) return true;
    return false;
  }
  claimedSet() {
    const s = new Set();
    for (const u of this.units) if (u.goal && !u.flier) s.add(this.idx(u.goal.x, u.goal.y));
    return s;
  }

  // ── movement ────────────────────────────────────────────────
  setGoal(u, gx, gy) {
    gx = clamp(gx | 0, 0, this.N - 1); gy = clamp(gy | 0, 0, this.N - 1);
    u.goal = { x: gx, y: gy }; u.blocks = 0; u.wait = 0;
    this.repath(u, false);
  }
  repath(u, avoidDyn) {
    if (!u.goal) { u.path = null; return; }
    const sx = u.moving ? u.nx : u.tx, sy = u.moving ? u.ny : u.ty;
    const g = this.gridOf(u), self = u.id, N = this.N;
    const cost = u.flier
      ? (x, y) => 1 + (g[y * N + x] && g[y * N + x] !== self ? 0.5 : 0)
      : (x, y) => {
        const i = y * N + x;
        if (!TERRAIN[this.terr[i]].pass || this.bgrid[i]) return Infinity;
        let c = 1 / this.moveFactor(u, this.terr[i]);
        const o = this.occ[i];
        if (o && o !== self) {
          const ou = this.ents.get(o);
          if (ou && (ou.settled || !ou.order || ou.def.speed === 0)) c += avoidDyn ? 30 : 4;
          else if (avoidDyn && Math.abs(x - sx) + Math.abs(y - sy) <= 3) c += 12;
          else c += 0.6;
        }
        return c;
      };
    u.path = aStar(N, sx, sy, u.goal.x, u.goal.y, cost, u.flier ? 3000 : 5000);
    u.pi = 0;
  }
  canEnter(u, nx, ny) {
    if (!this.passFor(u, nx, ny)) return 0;
    const o = this.gridOf(u)[this.idx(nx, ny)];
    if (o && o !== u.id) return o;
    if (!u.flier && nx !== u.tx && ny !== u.ty) { // diagonal: no corner-cutting through blocked terrain
      if (!this.walkable(nx, u.ty) || !this.walkable(u.tx, ny)) return 0;
    }
    return -1;
  }
  shove(other, by) {
    if (other.owner !== by.owner || other.xform || other.def.speed === 0) return false;
    if (other.order && other.order.type !== 'move') return false;
    if (other.order && other.moving) return false;
    const nextSet = new Set();
    if (by.path) for (let k = by.pi; k < Math.min(by.path.length, by.pi + 3); k++) nextSet.add(this.idx(by.path[k][0], by.path[k][1]));
    let best = null, bd = 1e9;
    for (const [dx, dy] of DIRS8) {
      const x = other.tx + dx, y = other.ty + dy;
      if (!this.passFor(other, x, y) || this.gridOf(other)[this.idx(x, y)] || nextSet.has(this.idx(x, y))) continue;
      if (x === by.tx && y === by.ty) continue;
      const d = this.rng();
      if (d < bd) { bd = d; best = { x, y }; }
    }
    if (!best) return false;
    other.settled = false; other.idleT = 0;
    other.order = { type: 'move', shoved: true };
    this.setGoal(other, best.x, best.y);
    return true;
  }
  // returns 'arrived' | 'blocked' | undefined
  stepMove(u, dt) {
    if (!u.moving) {
      if (!u.path || u.pi >= u.path.length) { u.path = null; return 'arrived'; }
      if (u.bind > 0) return;
      const [nx, ny] = u.path[u.pi];
      const r = this.canEnter(u, nx, ny);
      if (r !== -1) {
        if (r > 0) {
          const other = this.ents.get(r);
          if (other && u.wait > 0.25) this.shove(other, u);
        }
        u.wait += dt;
        if (u.wait > 0.7) {
          u.wait = 0; u.blocks++;
          const atGoal = u.goal && Math.max(Math.abs(u.goal.x - u.tx), Math.abs(u.goal.y - u.ty)) <= 1 && r > 0;
          if (u.blocks > 4 || atGoal) { u.path = null; return 'blocked'; }
          this.repath(u, true);
        }
        return;
      }
      this.gridOf(u)[this.idx(nx, ny)] = u.id;
      u.nx = nx; u.ny = ny; u.moving = true; u.wait = 0;
    }
    const tx = u.nx + 0.5, ty = u.ny + 0.5, dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
    const tf = this.moveFactor(u, this.tAt(u.nx, u.ny));
    const sp = u.def.speed * tf * (u.haste > 0 ? 1.5 : 1) * (u.relic === 'stride' ? 1.25 : 1) * dt;
    if (Math.abs(dx - dy) > 0.01) u.face = dx - dy > 0 ? 1 : -1;
    u.anim += dt * u.def.speed * 4;
    if (d <= sp) {
      u.x = tx; u.y = ty;
      const g = this.gridOf(u), oi = this.idx(u.tx, u.ty);
      if (g[oi] === u.id && (u.tx !== u.nx || u.ty !== u.ny)) g[oi] = 0;
      u.tx = u.nx; u.ty = u.ny; u.moving = false; u.pi++; u.blocks = Math.max(0, u.blocks - 1);
      if (this.relics.length) this.tryPickup(u);
      if (!u.path || u.pi >= u.path.length) { u.path = null; return 'arrived'; }
    } else { u.x += dx / d * sp; u.y += dy / d * sp; }
  }
  stopAtTile(u) { u.path = null; u.goal = null; }

  // ── commands (shared by UI and AI) ──────────────────────────
  unitsOf(ids, p) { return ids.map(i => this.ents.get(i)).filter(u => u && u.cls === 'unit' && !u.dead && u.owner === p); }
  clearOrder(u) {
    u.order = null; u.settled = false; u.idleT = 0; u.awaiting = false;
    if (u.xform && !u.xform.locked) u.xform = null;
  }
  mobile(u) { return u.def.speed > 0 && !(u.xform && u.xform.locked); }
  formationTiles(units, gx, gy) {
    const out = new Map(), claimed = this.claimedSet();
    const sorted = units.slice().sort((a, b) => dist(a.x, a.y, gx, gy) - dist(b.x, b.y, gx, gy));
    const taken = new Set();
    for (const u of sorted) {
      let best = null;
      for (let r = 0; r < 7 && !best; r++) {
        let bd = 1e9;
        for (let y = gy - r; y <= gy + r; y++) for (let x = gx - r; x <= gx + r; x++) {
          if (Math.max(Math.abs(x - gx), Math.abs(y - gy)) !== r) continue;
          if (!this.passFor(u, x, y)) continue;
          const i = this.idx(x, y);
          if (taken.has(i + (u.flier ? 1e7 : 0)) || (!u.flier && claimed.has(i))) continue;
          const o = this.gridOf(u)[i]; if (o && o !== u.id) { const ou = this.ents.get(o); if (ou && !ou.order) continue; }
          const d = dist(x, y, u.x, u.y);
          if (d < bd) { bd = d; best = { x, y }; }
        }
      }
      if (!best) best = { x: gx, y: gy };
      taken.add(this.idx(best.x, best.y) + (u.flier ? 1e7 : 0));
      out.set(u.id, best);
    }
    return out;
  }
  cmdMove(ids, p, gx, gy, attack = false) {
    const us = this.unitsOf(ids, p).filter(u => this.mobile(u));
    const f = this.formationTiles(us, gx | 0, gy | 0);
    for (const u of us) {
      this.clearOrder(u);
      const t = f.get(u.id);
      u.order = { type: attack ? 'amove' : 'move', x: t.x, y: t.y };
      this.setGoal(u, t.x, t.y);
    }
    return us.length;
  }
  cmdAttack(ids, p, targetId) {
    const t = this.ents.get(targetId);
    if (!t || t.dead) return 0;
    const us = this.unitsOf(ids, p).filter(u => this.mobile(u) && u.def.atk > 0);
    for (const u of us) { this.clearOrder(u); u.order = { type: 'attack', target: t.id, resume: null, forced: true }; u.repathT = 0; }
    return us.length;
  }
  cmdStop(ids, p, hold = false) {
    for (const u of this.unitsOf(ids, p)) {
      if (u.xform && u.xform.locked) continue;
      this.clearOrder(u); u.path = null; u.goal = null;
      if (hold) u.order = { type: 'hold' };
    }
  }
  cmdCollect(ids, p) {
    let got = 0;
    const list = ids ? this.unitsOf(ids, p) : this.units.filter(u => u.owner === p);
    for (const u of list) if (u.kind === 'husk' && u.charge >= 1) got += this.transfer(u);
    return got;
  }
  transfer(u) {
    const P = this.players[u.owner];
    const amt = Math.floor(Math.min(u.charge, ECON.reserveCap - P.ichor));
    if (amt <= 0) return 0;
    P.ichor += amt; u.charge -= amt; u.fullT = 0;
    this.stats[u.owner].gathered += amt;
    this.fx.push({ t: 'text', x: u.x, y: u.y, s: '+' + amt, c: '#ff5a6e', owner: u.owner });
    this.fx.push({ t: 'stream', x: u.x, y: u.y, owner: u.owner });
    if (u.owner === this.human) this.sfx.push({ k: 'collect', x: u.x, y: u.y });
    return amt;
  }
  canForm(p, form) {
    if (form === 'bulwark') return true;
    if (!this.players[p].known.has('unit:' + form)) return false;
    return this.blds.some(b => b.kind === 'shrine' && b.owner === p && b.raise >= 1 && SHRINES[b.type].forms.includes(form));
  }
  formsAvailable(p) {
    const s = new Set();
    for (const b of this.blds) if (b.kind === 'shrine' && b.owner === p && b.raise >= 1) for (const f of SHRINES[b.type].forms) s.add(f);
    return s;
  }
  nearestShrineFor(p, form, x, y) {
    let best = null, bd = 1e9;
    for (const b of this.blds) {
      if (b.kind !== 'shrine' || b.owner !== p || b.raise < 1 || !SHRINES[b.type].forms.includes(form)) continue;
      const d = this.rdist(x, y, b);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  adjacentGoal(u, b) {
    const claimed = this.claimedSet();
    let best = null, bd = 1e9;
    for (let y = b.y - 2; y <= b.y + b.h + 1; y++) for (let x = b.x - 2; x <= b.x + b.w + 1; x++) {
      if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) continue;
      if (!this.walkable(x, y)) continue;
      const i = this.idx(x, y);
      const ring2 = x < b.x - 1 || y < b.y - 1 || x > b.x + b.w || y > b.y + b.h;
      let d = dist(x + 0.5, y + 0.5, u.x, u.y) + (ring2 ? 2.5 : 0);
      if (this.isReservedTile(x, y)) d += 6;
      if (claimed.has(i) && !(u.goal && u.goal.x === x && u.goal.y === y)) d += 20;
      const o = this.occ[i]; if (o && o !== u.id) d += 8;
      if (b.mouth && b.mouth.x === x && b.mouth.y === y) d += 15;
      if (d < bd) { bd = d; best = { x, y }; }
    }
    return best;
  }
  cmdTransform(ids, p, form) {
    const P = this.players[p], def = UNITS[form];
    if (!this.canForm(p, form)) return 'That form is not available.';
    const us = this.unitsOf(ids, p).filter(u => u.kind === 'husk' && !(u.xform && u.xform.locked));
    if (!us.length) return 'Select clay husks to transform.';
    if (form === 'bulwark') {
      for (const u of us) { this.clearOrder(u); u.path = null; u.goal = null; u.order = { type: 'transform', form, shrine: 0 }; }
      return null;
    }
    for (const u of us) {
      const b = this.nearestShrineFor(p, form, u.x, u.y);
      if (!b) continue;
      this.clearOrder(u);
      u.order = { type: 'transform', form, shrine: b.id };
      const g = this.adjacentGoal(u, b);
      if (g) this.setGoal(u, g.x, g.y);
    }
    return P.ichor < def.cost ? 'Husks will wait for ichor before changing.' : null;
  }
  cmdUnmake(ids, p) {
    const kiln = this.ents.get(this.players[p].kiln);
    if (!kiln) return;
    for (const u of this.unitsOf(ids, p)) {
      if (u.kind === 'husk') continue;
      this.clearOrder(u);
      u.order = { type: 'unmake' };
      const g = this.adjacentGoal(u, kiln); if (g) this.setGoal(u, g.x, g.y);
    }
  }
  plinthAt(x, y) {
    return this.plinths.findIndex(pl => x >= pl.x && x <= pl.x + 1 && y >= pl.y && y <= pl.y + 1);
  }
  cmdBuild(ids, p, pi, type) {
    const pl = this.plinths[pi];
    if (!pl || pl.shrine) return 'That plinth is already raised.';
    if (!this.players[p].known.has('shrine:' + type)) return 'You have not learned that shrine.';
    const husks = this.unitsOf(ids, p).filter(u => u.kind === 'husk' && !(u.xform && u.xform.locked));
    // husks already headed to this plinth count
    const already = this.units.filter(u => u.owner === p && u.order && u.order.type === 'build' && u.order.pi === pi && !husks.includes(u));
    const need = 4 - already.length;
    if (husks.length < need) return `Raising a shrine takes four husks (${husks.length + already.length} selected).`;
    const slotsAll = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => ({ x: pl.x + dx, y: pl.y + dy }));
    const used = new Set(already.map(u => u.order.slot));
    const slots = slotsAll.map((s, k) => ({ ...s, k })).filter(s => !used.has(s.k));
    const chosen = husks.slice().sort((a, b) => dist(a.x, a.y, pl.x + 1, pl.y + 1) - dist(b.x, b.y, pl.x + 1, pl.y + 1)).slice(0, need);
    for (const u of chosen) {
      let bi = 0, bd = 1e9;
      slots.forEach((s, k) => { const d = dist(s.x, s.y, u.x, u.y); if (d < bd) { bd = d; bi = k; } });
      const s = slots.splice(bi, 1)[0];
      this.clearOrder(u);
      u.order = { type: 'build', pi, slot: s.k, sx: s.x, sy: s.y, shrine: type, t0: this.time };
      this.setGoal(u, s.x, s.y);
    }
    for (const u of already) u.order.shrine = type;
    return null;
  }
  cmdForge(p, n = 1) {
    const P = this.players[p];
    let made = 0;
    for (let k = 0; k < n; k++) {
      if (P.forgeQueue >= 6) break;
      if (P.ichor < UNITS.husk.cost) { if (!made) return 'Not enough ichor to forge a husk.'; break; }
      P.ichor -= UNITS.husk.cost; P.forgeQueue++; made++;
    }
    if (!made) return 'The forge queue is full.';
    return null;
  }
  cmdCancelForge(p) {
    const P = this.players[p];
    if (P.forgeQueue > 0) { P.forgeQueue--; P.ichor = Math.min(ECON.reserveCap, P.ichor + UNITS.husk.cost); if (!P.forgeQueue) P.forgeT = 0; }
  }
  research(p, id) {
    const P = this.players[p], r = RESEARCH.find(r => r.id === id);
    if (!r || P.known.has(id)) return 'Already known.';
    if ((r.req || []).some(q => !P.known.has(q))) return 'Learn the prerequisites first.';
    if (P.xp < r.xp) return `Needs ${r.xp} experience.`;
    P.xp -= r.xp; P.known.add(id); P.researched++;
    if (p === this.human) this.sfx.push({ k: 'research' });
    return null;
  }
  researchState(p, r) {
    const P = this.players[p];
    if (P.known.has(r.id)) return 'known';
    if ((r.req || []).some(q => !P.known.has(q))) return 'locked';
    return P.xp >= r.xp ? 'ready' : 'short';
  }
  castSpell(p, key, x, y) {
    const P = this.players[p], S = SPELLS[key];
    if (!P.known.has('spell:' + key)) return 'That rite is not learned.';
    if ((P.spellCd[key] || 0) > 0) return 'The rite is still gathering.';
    if (P.ichor < S.cost) return `Needs ${S.cost} ichor.`;
    if (p === this.human && !this.vis[this.idx(clamp(x | 0, 0, this.N - 1), clamp(y | 0, 0, this.N - 1))]) return 'You can only cast where you can see.';
    P.ichor -= S.cost; P.spellCd[key] = S.cd; this.gainXP(p, XPGAIN.spell); this.stats[p].spells++;
    this.fx.push({ t: 'spell', x, y, r: S.radius, c: S.color, key });
    this.sfx.push({ k: 'spell', x, y });
    const inR = u => dist(u.x, u.y, x, y) <= S.radius;
    if (key === 'mend') for (const u of this.units) { if (u.owner === p && inR(u)) { u.hp = Math.min(u.maxhp, u.hp + 45); this.fx.push({ t: 'heal', x: u.x, y: u.y }); } }
    if (key === 'haste') for (const u of this.units) { if (u.owner === p && inR(u)) u.haste = 12; }
    if (key === 'bind') for (const u of this.units) { if (u.owner !== p && inR(u) && u.def.speed > 0) u.bind = 6; }
    if (key === 'ember') this.delayed.push({ at: this.time + 0.9, fn: () => {
      for (const u of this.units.slice()) if (u.owner !== p && !u.dead && inR(u)) this.damage(u, 48, p, null);
      for (const b of this.blds.slice()) if (b.owner !== p && !b.dead && this.rdist(x, y, b) - 0.8 <= S.radius) this.damage(b, 24, p, null);
      this.fx.push({ t: 'blast', x, y, r: S.radius });
      this.sfx.push({ k: 'boom', x, y });
    } });
    return null;
  }
  gainXP(p, n) { const P = this.players[p]; P.xp += n; P.xpTotal += n; }

  // ── relics & unit skills ────────────────────────────────────
  tryPickup(u) {
    if (u.kind === 'husk' || u.kind === 'bulwark' || u.flier) return;
    const k = this.relics.findIndex(r => r.x === u.tx && r.y === u.ty);
    if (k < 0) return;
    const r = this.relics[k], R = RELICS[r.kind];
    if (R.carry && u.relic) return;
    this.relics.splice(k, 1);
    if (r.kind === 'cache') { const P = this.players[u.owner]; P.ichor = Math.min(ECON.reserveCap, P.ichor + 40); this.stats[u.owner].gathered += 40; this.fx.push({ t: 'text', x: u.x, y: u.y, s: '+40', c: '#ff5a6e', owner: u.owner }); }
    else if (r.kind === 'vial') { u.hp = u.maxhp; u.poison = 0; this.fx.push({ t: 'heal', x: u.x, y: u.y }); }
    else u.relic = r.kind;
    this.fx.push({ t: 'raise', x: u.x, y: u.y, c: R.color, small: true });
    if (u.owner === this.human) { this.sfx.push({ k: 'capture', x: u.x, y: u.y }); this.alerts.push({ text: `${u.def.name} found ${/^[AEIOU]/.test(R.name) ? 'an' : 'a'} ${R.name}: ${R.desc}`, kind: 'good' }); }
  }
  skillReady(u) {
    const sk = u.def.skill;
    return !!sk && !u.dead && !u.xform && u.skillCd <= 0 && this.players[u.owner].ichor >= sk.cost;
  }
  useSkill(u) {
    const sk = u.def.skill;
    if (!this.skillReady(u)) return false;
    const P = this.players[u.owner], p = u.owner;
    P.ichor -= sk.cost; u.skillCd = sk.cd; u.lunge = 0.18;
    const near = (r, pred) => this.units.filter(o => !o.dead && pred(o) && dist(o.x, o.y, u.x, u.y) <= r);
    const ally = o => o.owner === p, foe = o => o.owner !== p;
    let rad = 1;
    switch (sk.id) {
      case 'brace': u.armorBuff = 8; break;
      case 'nock': u.haste = Math.max(u.haste, 6); break;
      case 'charge': u.haste = Math.max(u.haste, 4); u.empower = 1; break;
      case 'challenge': rad = 4.5; u.armorBuff = 8;
        for (const o of near(rad, o => foe(o) && o.def.atk > 0 && o.def.speed > 0 && !(o.fear > 0))) { const res = o.order && o.order.type === 'attack' ? o.order.resume : o.order; o.order = { type: 'attack', target: u.id, resume: res && (res.type === 'amove' || res.type === 'move') ? res : null, forced: true }; o.repathT = 0; }
        break;
      case 'bloom': rad = 3; for (const o of near(rad, ally)) if (o.hp < o.maxhp) { o.hp = Math.min(o.maxhp, o.hp + 28); this.fx.push({ t: 'heal', x: o.x, y: o.y }); } break;
      case 'dust': rad = 2.6; for (const o of near(rad, foe)) o.daze = 7; break;
      case 'dread': rad = 2.8;
        for (const o of near(rad, o => foe(o) && o.def.speed > 0 && !o.xform && !o.def.tags.includes('construct') && !o.def.tags.includes('undead'))) {
          o.fear = 4; o.settled = false;
          const dx = o.x - u.x, dy = o.y - u.y, d = Math.hypot(dx, dy) || 1;
          const gx = clamp(Math.round(o.tx + dx / d * 6), 0, this.N - 1), gy = clamp(Math.round(o.ty + dy / d * 6), 0, this.N - 1);
          const res = o.order && o.order.type === 'attack' ? o.order.resume : o.order;
          o.order = { type: 'move', x: gx, y: gy, then: res && res.type === 'amove' ? res : null }; this.setGoal(o, gx, gy);
        }
        break;
      case 'ward': rad = 3; for (const o of near(rad, ally)) o.armorBuff = 8; break;
      case 'tremor': rad = 2.2; for (const o of near(rad, o => foe(o) && !o.flier)) { if (o.def.speed > 0) o.bind = Math.max(o.bind, 2.5); this.damage(o, 22, p, null); } this.fx.push({ t: 'blast', x: u.x, y: u.y, r: rad, small: true, c: '#c98a5a' }); break;
      case 'flare': rad = 3;
        for (const o of near(rad, ally)) if (o.hp < o.maxhp) { o.hp = Math.min(o.maxhp, o.hp + 18); this.fx.push({ t: 'heal', x: o.x, y: o.y }); }
        for (const o of near(rad, o => foe(o) && o.def.tags.includes('undead'))) this.damage(o, 30, p, null);
        break;
      case 'radiance': rad = 3; for (const o of near(rad, ally)) { o.fear = 0; o.bind = 0; o.daze = 0; o.poison = 0; o.haste = Math.max(o.haste, 5); } break;
    }
    this.fx.push({ t: 'spell', x: u.x, y: u.y, r: rad, c: sk.color, key: sk.id });
    this.sfx.push({ k: 'spell', x: u.x, y: u.y });
    return true;
  }
  // would using its skill right now do some good? (used by the AI and by auto-use)
  skillUseful(u) {
    const sk = u.def.skill; if (!sk) return false;
    const p = u.owner, cnt = (r, pred) => { let n = 0; for (const o of this.units) if (!o.dead && pred(o) && dist(o.x, o.y, u.x, u.y) <= r) n++; return n; };
    const foe = o => o.owner !== p && o.kind !== 'husk' && o.kind !== 'bulwark', ally = o => o.owner === p;
    const fighting = u.order && u.order.type === 'attack';
    switch (sk.id) {
      case 'brace': return fighting && u.hp < u.maxhp * 0.8;
      case 'nock': return fighting;
      case 'charge': return fighting;
      case 'challenge': return cnt(4, foe) >= 2;
      case 'bloom': return cnt(3, o => ally(o) && o.hp < o.maxhp * 0.7) >= 2;
      case 'dust': return cnt(2.6, foe) >= 2;
      case 'dread': return cnt(2.8, o => foe(o) && !o.def.tags.includes('construct') && !o.def.tags.includes('undead')) >= 2;
      case 'ward': return cnt(3, o => ally(o) && o.order && o.order.type === 'attack') >= 3;
      case 'tremor': return cnt(2.2, o => foe(o) && !o.flier) >= 2;
      case 'flare': return cnt(3, o => ally(o) && o.hp < o.maxhp * 0.75) >= 2 || cnt(3, o => foe(o) && o.def.tags.includes('undead')) >= 2;
      case 'radiance': return cnt(3, o => ally(o) && (o.fear > 0 || o.bind > 0 || o.daze > 0 || o.poison > 0)) >= 2;
    }
    return false;
  }
  cmdSkill(ids, p, skillId) {
    let n = 0;
    for (const u of this.unitsOf(ids, p)) if (u.def.skill && u.def.skill.id === skillId && this.useSkill(u)) n++;
    return n;
  }

  // ── shrines ─────────────────────────────────────────────────
  raiseShrine(pi, type, owner, instant) {
    const pl = this.plinths[pi];
    const b = this.addBld('shrine', type, owner, pl.x, pl.y, 2);
    b.pi = pi; pl.shrine = b.id;
    if (!instant) { b.raise = 0; b.hp = b.maxhp * 0.3; }
    return b;
  }
  checkBuilds(dt) {
    const groups = new Map();
    for (const u of this.units) {
      if (!u.order || u.order.type !== 'build') continue;
      const k = u.owner + ':' + u.order.pi;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(u);
    }
    for (const [k, us] of groups) {
      const pi = us[0].order.pi, p = us[0].owner, pl = this.plinths[pi];
      if (pl.shrine) { for (const u of us) this.clearOrder(u); continue; }
      if (us.length < 4) continue;
      const onP = u => !u.moving && u.tx >= pl.x && u.tx <= pl.x + 1 && u.ty >= pl.y && u.ty <= pl.y + 1;
      const ready = us.filter(onP);
      if (ready.length < 4) continue;
      const P = this.players[p], type = us[0].order.shrine;
      if (P.ichor < ECON.shrineCost) {
        if (p === this.human) this.toastOnce('ichor', `Raising a shrine costs ${ECON.shrineCost} ichor.`);
        continue;
      }
      P.ichor -= ECON.shrineCost;
      for (const u of ready.slice(0, 4)) this.remove(u, true);
      const b = this.raiseShrine(pi, type, p, false);
      this.gainXP(p, XPGAIN.raise); this.stats[p].raised++;
      this.fx.push({ t: 'raise', x: pl.x + 1, y: pl.y + 1, c: SHRINES[type].glow });
      this.sfx.push({ k: 'raise', x: pl.x + 1, y: pl.y + 1 });
      if (p === this.human) this.alerts.push({ text: `${SHRINES[type].name} raised.`, kind: 'good' });
    }
  }

  // ── combat ──────────────────────────────────────────────────
  tagsOf(e) {
    if (e.cls === 'bld') return ['building'];
    return e.def.tags;
  }
  hidden(e, fromX, fromY) { // forest cover
    return e.cls === 'unit' && !e.flier && this.tAt(e.tx, e.ty) === T.FOREST && dist(e.x, e.y, fromX, fromY) > 2.6;
  }
  acquire(u, radius) {
    let best = null, bs = 1e9;
    for (const e of this.units) {
      if (e.dead || !this.enemyOf(u.owner, e.owner)) continue;
      const d = dist(u.x, u.y, e.x, e.y);
      if (d > radius) continue;
      if (this.hidden(e, u.x, u.y)) continue;
      if (e.flier && !u.flier && u.def.range < 2 && u.def.atk > 0 && !u.def.bonus?.flier) { /* melee can still hit low fliers */ }
      let s = d;
      if (e.kind === 'husk') s += 2.5;
      if (e.kind === 'bulwark') s += 5;
      if (s < bs) { bs = s; best = e; }
    }
    if (best) return best;
    for (const b of this.blds) {
      if (b.dead || !this.enemyOf(u.owner, b.owner)) continue;
      const d = this.rdist(u.x, u.y, b);
      if (d <= radius && d < bs) { bs = d; best = b; }
    }
    return best;
  }
  calcDamage(u, t) {
    const d = u.def;
    let m = 1;
    if (d.bonus) for (const tag of this.tagsOf(t)) if (d.bonus[tag]) m *= d.bonus[tag];
    if (d.range > 2) {
      if (this.tAt(u.tx, u.ty) === T.HILL) m *= 1.25;
      if (t.cls === 'unit' && !t.flier && this.tAt(t.tx, t.ty) === T.FOREST) m *= 0.75;
    }
    let armor = t.cls === 'unit' ? t.def.armor : t.armor;
    if (t.cls === 'unit') { if (t.armorBuff > 0) armor += 0.3; if (t.relic === 'plate') armor += 0.2; armor = Math.min(0.8, armor); }
    if (u.relic === 'storm') m *= 1.35;
    if (u.empower > 0) { m *= 2.2; u.empower = 0; }
    if (t.cls === 'unit' && t.def.ethereal && !d.magic && !d.holy) m *= 0.5;
    const eff = d.pierce ? 0 : d.magic ? armor * 0.5 : armor;
    return d.atk * m * (1 - eff) * (0.9 + this.rng() * 0.2);
  }
  strike(u, t) {
    const d = u.def;
    u.cd = d.cd * (u.haste > 0 ? 0.75 : 1) * (u.daze > 0 ? 1.7 : 1);
    const c = this.center(t);
    if (Math.abs((c.x - u.x) - (c.y - u.y)) > 0.01) u.face = (c.x - u.x) - (c.y - u.y) > 0 ? 1 : -1;
    if (d.proj) {
      this.projs.push({ kind: d.proj, x: u.x, y: u.y, sx: u.x, sy: u.y, target: t.id, tx: c.x, ty: c.y, owner: u.owner, src: u.id,
        dmg: this.calcDamage(u, t), splash: d.splash || 0, speed: d.proj === 'boulder' ? 5 : d.proj === 'ray' ? 14 : 9, t: 0 });
      this.sfx.push({ k: d.proj, x: u.x, y: u.y });
      u.lunge = 0.18;
    } else {
      u.lunge = 0.18;
      this.damage(t, this.calcDamage(u, t), u.owner, u);
      this.sfx.push({ k: 'hit', x: c.x, y: c.y });
      this.fx.push({ t: 'hit', x: c.x, y: c.y, by: u.kind, face: u.face, tk: t.cls === 'unit' ? t.kind : 'bld', fly: t.cls === 'unit' && t.flier });
    }
  }
  bulwarkGroup(b) {
    const out = [b], seen = new Set([b.id]);
    for (let k = 0; k < out.length && out.length < 24; k++) {
      const c = out[k];
      for (const [dx, dy] of DIRS8) {
        const x = c.tx + dx, y = c.ty + dy;
        if (!this.inb(x, y)) continue;
        const o = this.ents.get(this.occ[this.idx(x, y)]);
        if (o && !seen.has(o.id) && o.kind === 'bulwark' && o.owner === b.owner && !o.xform) { seen.add(o.id); out.push(o); }
      }
    }
    return out;
  }
  damage(t, dmg, srcOwner, src) {
    if (t.dead) return;
    if (t.kind === 'bulwark' && !t.xform) {
      const g = this.bulwarkGroup(t), share = dmg / g.length;
      for (const b of g) { b.hp -= share; b.hitFlash = 0.15; }
      for (const b of g) if (b.hp <= 0) this.kill(b, srcOwner);
      return;
    }
    t.hp -= dmg; t.hitFlash = 0.15;
    if (src && src.def.drain && !src.dead) src.hp = Math.min(src.maxhp, src.hp + dmg * src.def.drain);
    if (src && src.def.poison && t.cls === 'unit' && !t.def.tags.includes('construct') && !t.def.tags.includes('undead')) { t.poison = 4; t.poisonBy = srcOwner; }
    if (t.owner === this.human && this.time - this.alertT.attack > 9) {
      const c = this.center(t);
      this.alertT.attack = this.time;
      this.alerts.push({ text: t.cls === 'bld' ? `Your ${t.kind === 'kiln' ? 'Heart-Kiln' : SHRINES[t.type].name} is under attack!` : 'Your forces are under attack.', x: c.x, y: c.y, kind: 'bad' });
      this.sfx.push({ k: 'alert' });
    }
    // retaliation
    if (t.cls === 'unit' && src && !src.dead && t.def.atk > 0 && t.def.speed > 0 && !t.xform && !(t.fear > 0)) {
      if (!t.order || (t.order.type === 'move' && t.order.shoved)) {
        t.order = { type: 'attack', target: src.id, resume: { type: 'move', x: t.tx, y: t.ty }, leash: { x: t.x, y: t.y } };
        t.settled = false;
      }
    }
    if (t.hp <= 0) this.kill(t, srcOwner);
  }
  remove(u, silent) {
    if (u.dead) return;
    u.dead = true;
    const g = this.gridOf(u);
    for (const [x, y] of [[u.tx, u.ty], [u.nx, u.ny]]) { const i = this.idx(x, y); if (g[i] === u.id) g[i] = 0; }
    this.ents.delete(u.id);
    const k = this.units.indexOf(u); if (k >= 0) this.units.splice(k, 1);
  }
  kill(e, by) {
    if (e.dead) return;
    if (e.cls === 'unit') {
      this.remove(e);
      this.fx.push({ t: 'death', x: e.x, y: e.y, kind: e.kind, owner: e.owner, face: e.face });
      this.sfx.push({ k: e.kind === 'husk' || e.kind === 'bulwark' ? 'crumble' : 'death', x: e.x, y: e.y });
      this.stats[e.owner].losses++;
      if (e.relic) { this.relics.push({ x: e.tx, y: e.ty, kind: e.relic }); e.relic = null; }
      if (e.def.rises && !e.risen && this.rng() < 0.4 && !this.players[e.owner].defeated) {
        const { tx, ty, owner } = e;
        this.delayed.push({ at: this.time + 2.5, fn: () => {
          if (this.occ[this.idx(tx, ty)] || !this.walkable(tx, ty)) return;
          const n = this.spawn('bonewalker', owner, tx, ty); n.risen = true; n.hp = n.maxhp * 0.5;
          this.fx.push({ t: 'raise', x: n.x, y: n.y, c: '#c48cff', small: true });
        } });
      }
      if (by >= 0 && by !== e.owner) { this.gainXP(by, Math.max(2, Math.round(e.def.cost / 8))); this.stats[by].kills++; }
      return;
    }
    e.dead = true;
    for (let j = e.y; j < e.y + e.h; j++) for (let i = e.x; i < e.x + e.w; i++) this.bgrid[this.idx(i, j)] = 0;
    this.ents.delete(e.id);
    this.blds.splice(this.blds.indexOf(e), 1);
    const c = this.center(e);
    this.fx.push({ t: 'collapse', x: c.x, y: c.y, size: e.w, kind: e.kind, type: e.type });
    this.sfx.push({ k: 'collapse', x: c.x, y: c.y });
    if (by >= 0 && by !== e.owner) this.gainXP(by, XPGAIN.destroyBuilding);
    if (e.kind === 'kiln') { this.players[e.owner].defeated = true; return; }
    const pl = this.plinths[e.pi]; pl.shrine = 0;
    // a felled shrine releases four of its first creatures for its owner
    if (!this.players[e.owner].defeated) {
      const form = SHRINES[e.type].forms[0];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const x = pl.x + dx, y = pl.y + dy;
        if (!this.occ[this.idx(x, y)]) { const u = this.spawn(form, e.owner, x, y); this.fx.push({ t: 'raise', x: u.x, y: u.y, c: SHRINES[e.type].glow, small: true }); }
      }
    }
    if (e.owner === this.human) this.alerts.push({ text: `${SHRINES[e.type].name} has fallen. Its defenders rise from the rubble.`, x: c.x, y: c.y, kind: 'bad' });
  }

  // ── per-unit update ─────────────────────────────────────────
  updateUnit(u, dt) {
    u.cd -= dt; u.lunge = Math.max(0, u.lunge - dt); u.hitFlash = Math.max(0, u.hitFlash - dt);
    if (u.haste > 0) u.haste -= dt; if (u.bind > 0) u.bind -= dt;
    if (u.skillCd > 0) u.skillCd -= dt; if (u.armorBuff > 0) u.armorBuff -= dt; if (u.fear > 0) u.fear -= dt; if (u.daze > 0) u.daze -= dt;
    if (u.poison > 0) { u.poison -= dt; u.hp -= 3 * dt; if (u.hp <= 0) { this.kill(u, u.poisonBy); return; } }
    if (u.def.hillRegen && this.tAt(u.tx, u.ty) === T.HILL) u.hp = Math.min(u.maxhp, u.hp + u.def.hillRegen * dt);

    if (u.xform && u.xform.locked) {
      u.xform.t += dt;
      if (u.xform.t >= u.xform.total) this.finishTransform(u);
      return;
    }
    if (u.def.heal) {
      u.healCd -= dt;
      if (u.healCd <= 0) {
        let best = null, bf = 0.98;
        for (const a of this.units) {
          if (a.owner !== u.owner || a === u || a.hp >= a.maxhp || a.def.speed === 0 && a.kind !== 'husk') continue;
          if (dist(a.x, a.y, u.x, u.y) > u.def.healRange) continue;
          const f = a.hp / a.maxhp; if (f < bf) { bf = f; best = a; }
        }
        if (best) {
          best.hp = Math.min(best.maxhp, best.hp + u.def.heal); u.healCd = u.def.healCd;
          u.lunge = 0.18; this.fx.push({ t: 'beam', x: u.x, y: u.y, x2: best.x, y2: best.y, c: u.kind === 'lantern' ? '#fff2a8' : '#9dff7a' });
        } else u.healCd = 0.4;
      }
    }

    const o = u.order;
    if (!o) return this.idle(u, dt);
    switch (o.type) {
      case 'move': {
        const r = this.stepMove(u, dt);
        if (r) { const th = o.then; u.order = null; u.goal = null; if (th) { u.order = th; this.setGoal(u, th.x, th.y); } }
        break;
      }
      case 'amove': {
        u.scanT -= dt;
        if (u.scanT <= 0 && u.def.atk > 0) {
          u.scanT = 0.4;
          const t = this.acquire(u, u.def.sight + 0.5);
          if (t) { u.order = { type: 'attack', target: t.id, resume: o }; u.repathT = 0; break; }
        }
        const r = this.stepMove(u, dt);
        if (r === 'arrived' || r === 'blocked') {
          if (u.goal && (u.tx !== o.x || u.ty !== o.y) && r === 'blocked' && dist(u.tx, u.ty, o.x, o.y) > 2) { this.setGoal(u, o.x, o.y); }
          else { u.order = null; u.goal = null; }
        }
        break;
      }
      case 'attack': this.doAttack(u, o, dt); break;
      case 'hold': {
        u.scanT -= dt;
        if (u.def.atk > 0 && u.cd <= 0 && u.scanT <= 0) {
          u.scanT = 0.25;
          const t = this.acquire(u, u.def.range + 0.1);
          if (t && this.rdist(u.x, u.y, t) <= u.def.range + 0.1) this.strike(u, t);
        }
        break;
      }
      case 'build': {
        if (this.plinths[o.pi].shrine) { this.clearOrder(u); break; }
        const pl = this.plinths[o.pi];
        if (!u.moving && u.tx >= pl.x && u.tx <= pl.x + 1 && u.ty >= pl.y && u.ty <= pl.y + 1) break;
        const r = this.stepMove(u, dt);
        if (r === 'blocked' || (r === 'arrived' && (u.tx !== o.sx || u.ty !== o.sy))) {
          // slot taken: take any free plinth tile, else nudge the blocker and retry
          let free = null, fd = 1e9;
          for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            const x = pl.x + dx, y = pl.y + dy, oc = this.occ[this.idx(x, y)];
            if (oc && oc !== u.id) continue;
            const d = dist(x, y, u.tx, u.ty); if (d < fd) { fd = d; free = { x, y }; }
          }
          if (free) { o.sx = free.x; o.sy = free.y; }
          else { const bu = this.ents.get(this.occ[this.idx(o.sx, o.sy)]); if (bu && bu !== u) this.shove(bu, u); }
          this.setGoal(u, o.sx, o.sy);
        }
        break;
      }
      case 'transform': this.doTransform(u, o, dt); break;
      case 'unmake': {
        const kiln = this.ents.get(this.players[u.owner].kiln);
        if (!kiln) { this.clearOrder(u); break; }
        if (!u.moving && this.rdist(u.x, u.y, kiln) <= REACH) {
          u.path = null; u.goal = null;
          u.xform = { form: 'husk', t: 0, total: 2.0, locked: true, back: true };
          this.sfx.push({ k: 'transform', x: u.x, y: u.y });
          break;
        }
        const r = this.stepMove(u, dt);
        if (r) { const g = this.adjacentGoal(u, kiln); if (g) this.setGoal(u, g.x, g.y); else this.clearOrder(u); }
        break;
      }
    }
  }
  idle(u, dt) {
    if (u.moving) { this.stepMove(u, dt); return; }
    if (u.kind === 'husk') {
      u.idleT += dt;
      if (!u.settled && u.idleT >= ECON.settleDelay) u.settled = true;
      if (u.settled) {
        const P = this.players[u.owner];
        if (u.charge < ECON.huskCap) u.charge = Math.min(ECON.huskCap, u.charge + ECON.chargeRate * P.income * dt);
        if (u.charge >= ECON.huskCap) {
          u.fullT += dt;
          if (u.fullT >= ECON.autoTransferDelay && P.ichor < ECON.reserveCap) this.transfer(u);
        }
      }
      return;
    }
    if (u.def.atk > 0 && u.def.speed > 0 && !(u.fear > 0)) {
      u.scanT -= dt;
      if (u.scanT <= 0) {
        u.scanT = 0.5;
        const t = this.acquire(u, u.def.sight);
        if (t) u.order = { type: 'attack', target: t.id, resume: { type: 'move', x: u.tx, y: u.ty }, leash: { x: u.x, y: u.y } };
      }
    }
  }
  doAttack(u, o, dt) {
    const t = this.ents.get(o.target);
    const giveUp = () => {
      const r = o.resume;
      u.order = r || null; u.path = null; u.goal = null;
      if (r && (r.type === 'move' || r.type === 'amove')) this.setGoal(u, r.x, r.y);
    };
    if (!t || t.dead) return giveUp();
    if (!o.forced && t.cls === 'unit' && this.hidden(t, u.x, u.y) && this.rdist(u.x, u.y, t) > u.def.range) return giveUp();
    if (o.leash && dist(u.x, u.y, o.leash.x, o.leash.y) > u.def.sight + 5) return giveUp();
    const d = this.rdist(u.x, u.y, t);
    if (d <= u.def.range + 0.05) {
      if (u.moving) { u.path = null; this.stepMove(u, dt); return; }
      u.goal = null; u.path = null;
      if (u.cd <= 0) this.strike(u, t);
      // opportunistic retarget for melee units onto something adjacent that's a better pick
      return;
    }
    if (u.bind > 0 && !u.moving) return;
    u.repathT -= dt;
    const c = this.center(t);
    if (u.repathT <= 0 || !u.path) {
      u.repathT = 0.6 + this.rng() * 0.3;
      if (t.cls === 'bld') { const g = this.adjacentGoal(u, t); if (g) this.setGoal(u, g.x, g.y); }
      else this.setGoal(u, Math.floor(c.x), Math.floor(c.y));
    }
    const r = this.stepMove(u, dt);
    if (r === 'blocked') { u.chaseFail = (u.chaseFail || 0) + 1; if (u.chaseFail > 6) { u.chaseFail = 0; giveUp(); } }
  }
  doTransform(u, o, dt) {
    const P = this.players[u.owner], def = UNITS[o.form];
    let ok = false;
    if (o.form === 'bulwark') ok = !u.moving;
    else {
      let b = this.ents.get(o.shrine);
      if (!b || b.dead || b.owner !== u.owner) {
        b = this.nearestShrineFor(u.owner, o.form, u.x, u.y);
        if (!b) { this.clearOrder(u); return; }
        o.shrine = b.id; const g = this.adjacentGoal(u, b); if (g) this.setGoal(u, g.x, g.y);
      }
      ok = !u.moving && this.rdist(u.x, u.y, b) <= REACH;
      if (!ok) {
        const r = this.stepMove(u, dt);
        if (r) { const g = this.adjacentGoal(u, b); if (g && (g.x !== u.tx || g.y !== u.ty)) this.setGoal(u, g.x, g.y); }
        return;
      }
    }
    if (!ok) { this.stepMove(u, dt); return; }
    u.path = null; u.goal = null;
    if (P.ichor < def.cost) {
      u.awaiting = true;
      if (u.owner === this.human) this.toastOnce('ichor', `Waiting for ichor: ${def.name} costs ${def.cost}.`);
      return;
    }
    u.awaiting = false;
    P.ichor -= def.cost;
    u.xform = { form: o.form, t: 0, total: o.form === 'bulwark' ? 1.4 : ECON.transformTime, locked: true };
    this.fx.push({ t: 'xform', id: u.id, x: u.x, y: u.y, c: o.form === 'bulwark' ? '#c9b49a' : (this.shrineGlowFor(u, o)) });
    this.sfx.push({ k: 'transform', x: u.x, y: u.y });
  }
  shrineGlowFor(u, o) { const b = this.ents.get(o.shrine); return b ? SHRINES[b.type].glow : '#ffffff'; }
  finishTransform(u) {
    const x = u.xform, form = x.form, def = UNITS[form];
    const wasFlier = u.flier;
    u.kind = form; u.def = def; u.maxhp = def.hp; u.hp = def.hp; u.flier = !!def.flier;
    u.xform = null; u.order = null; u.settled = false; u.charge = 0; u.idleT = 0; u.cd = 0.5;
    if (wasFlier !== u.flier) {
      const from = wasFlier ? this.occF : this.occ, to = u.flier ? this.occF : this.occ, i = this.idx(u.tx, u.ty);
      if (from[i] === u.id) from[i] = 0;
      if (!to[i]) to[i] = u.id;
    }
    if (!x.back) { this.gainXP(u.owner, XPGAIN.transform); this.stats[u.owner].transformed++; }
    else if (u.relic) { this.relics.push({ x: u.tx, y: u.ty, kind: u.relic }); u.relic = null; }
    this.fx.push({ t: 'raise', x: u.x, y: u.y, c: '#ffffff', small: true });
    if (u.flier && this.occF[this.idx(u.tx, u.ty)] !== u.id) this.nudgeFlier(u);
  }
  nudgeFlier(u) {
    const s = this.freeTilesNear(u.tx, u.ty, 1, 1, 3, false, true)[0];
    if (s) { u.order = { type: 'move', x: s.x, y: s.y }; this.setGoal(u, s.x, s.y); }
  }

  // ── world update ────────────────────────────────────────────
  update(dt) {
    if (this.over) return;
    this.time += dt;
    for (let k = this.delayed.length - 1; k >= 0; k--) if (this.delayed[k].at <= this.time) { const d = this.delayed.splice(k, 1)[0]; d.fn(); }

    for (const P of this.players) {
      if (P.defeated) continue;
      P.ichor = Math.min(ECON.reserveCap, P.ichor + ECON.kilnTrickle * P.income * dt);
      for (const k in P.spellCd) if (P.spellCd[k] > 0) P.spellCd[k] -= dt;
      this.updateForge(P, dt);
    }
    for (const b of this.blds) {
      b.hitFlash = Math.max(0, b.hitFlash - dt);
      if (b.raise < 1) { b.raise = Math.min(1, b.raise + dt / ECON.raiseTime); b.hp = Math.min(b.maxhp, b.hp + b.maxhp * 0.7 * dt / ECON.raiseTime); }
    }
    const list = this.units.slice();
    for (const u of list) if (!u.dead) this.updateUnit(u, dt);
    this.checkBuilds(dt);
    this.updateProjectiles(dt);

    this.fontT -= dt; if (this.fontT <= 0) { this.fontT = 0.5; this.updateFonts(0.5); }
    this.visT -= dt; if (this.visT <= 0) { this.visT = 0.2; this.updateVis(); }
    this.winT -= dt; if (this.winT <= 0) { this.winT = 0.5; this.checkWin(0.5); }
    for (let p = 0; p < 2; p++) {
      const army = this.units.filter(u => u.owner === p && u.kind !== 'husk' && u.kind !== 'bulwark').length;
      if (army > this.stats[p].peak) this.stats[p].peak = army;
    }
  }
  updateForge(P, dt) {
    if (P.forgeQueue <= 0) return;
    const kiln = this.ents.get(P.kiln); if (!kiln) return;
    P.forgeT = Math.min(KILN.forgeTime, P.forgeT + dt);
    if (P.forgeT < KILN.forgeTime) return;
    const m = P.mouth, i = this.idx(m.x, m.y);
    if (this.occ[i]) {
      const o = this.ents.get(this.occ[i]);
      if (o && o.owner === P.id && !o.moving) this.shove(o, { owner: P.id, tx: -9, ty: -9, path: null });
      if (P.id === this.human) this.toastOnce('mouth', 'The forge mouth is blocked. Move units off the glowing tile.');
      return;
    }
    P.forgeQueue--; P.forgeT = 0;
    const u = this.spawn('husk', P.id, m.x, m.y);
    this.gainXP(P.id, XPGAIN.forge); this.stats[P.id].forged++;
    this.fx.push({ t: 'raise', x: u.x, y: u.y, c: '#ff4a5e', small: true });
    this.sfx.push({ k: 'forge', x: u.x, y: u.y });
    let g = P.rally;
    if (!g) {
      const k = this.map.kilns[P.id];
      g = this.freeTilesNear(k.x, k.y, 1, 2.5, 7.5, true)[0] || null;
    }
    if (g) { u.order = { type: 'move', x: g.x, y: g.y }; this.setGoal(u, g.x, g.y); }
  }
  updateProjectiles(dt) {
    for (let k = this.projs.length - 1; k >= 0; k--) {
      const p = this.projs[k];
      const t = this.ents.get(p.target);
      if (t && !t.dead && p.kind !== 'boulder') { const c = this.center(t); p.tx = c.x; p.ty = c.y; }
      const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy), s = p.speed * dt;
      p.t += dt;
      if (d <= s || p.t > 3) {
        this.projs.splice(k, 1);
        const src = this.ents.get(p.src);
        if (p.splash) {
          for (const u of this.units.slice()) if (!u.dead && this.enemyOf(p.owner, u.owner) && dist(u.x, u.y, p.tx, p.ty) <= p.splash) this.damage(u, u.id === p.target ? p.dmg : p.dmg * 0.6, p.owner, src);
          if (t && t.cls === 'bld' && !t.dead) this.damage(t, p.dmg, p.owner, src);
          this.fx.push({ t: 'blast', x: p.tx, y: p.ty, r: p.splash, small: true, c: p.kind === 'bile' ? '#a8d84a' : '#c98a5a' });
        } else if (t && !t.dead) this.damage(t, p.dmg, p.owner, src);
        this.fx.push({ t: 'impact', x: p.tx, y: p.ty, kind: p.kind, face: p.tx - p.sx - (p.ty - p.sy) >= 0 ? 1 : -1 });
        this.sfx.push({ k: 'impact', x: p.tx, y: p.ty });
      } else { p.x += dx / d * s; p.y += dy / d * s; }
    }
  }
  updateFonts(dt) {
    for (const f of this.fonts) {
      const cnt = [0, 0];
      for (const u of this.units) if (u.def.atk > 0 && u.def.speed > 0 && dist(u.x, u.y, f.x + 0.5, f.y + 0.5) <= 2.6) cnt[u.owner]++;
      const who = cnt[0] && !cnt[1] ? 0 : cnt[1] && !cnt[0] ? 1 : -1;
      if (who >= 0 && f.owner !== who) {
        if (f.capBy !== who) { f.capBy = who; f.cap = f.owner >= 0 ? -1 : 0; }
        f.cap += dt / 7;
        if (f.cap >= 0 && f.owner >= 0) { f.owner = -1; }
        if (f.cap >= 1) {
          f.owner = who; f.cap = 0; f.capBy = -1; this.gainXP(who, XPGAIN.capture);
          this.fx.push({ t: 'raise', x: f.x + 0.5, y: f.y + 0.5, c: PLAYER_COLORS[who].light });
          this.sfx.push({ k: 'capture', x: f.x, y: f.y });
          if (who === this.human) this.alerts.push({ text: 'Ley Font claimed.', kind: 'good' });
          else if (this.human >= 0) this.alerts.push({ text: 'Your rival has claimed a Ley Font.', x: f.x, y: f.y, kind: 'bad' });
        }
      } else if (who < 0 && f.capBy >= 0 && !cnt[0] && !cnt[1]) { f.cap = Math.max(0, f.cap - dt / 14); if (f.cap <= 0) f.capBy = -1; }
      if (f.owner >= 0) { const P = this.players[f.owner]; P.ichor = Math.min(ECON.reserveCap, P.ichor + ECON.fontRate * dt * 2); }
    }
  }
  checkWin(dt) {
    const alive = this.players.filter(p => !p.defeated);
    if (this.objective.type === 'fonts') {
      for (let p = 0; p < 2; p++) {
        if (this.fonts.length && this.fonts.every(f => f.owner === p)) this.fontHold[p] += dt; else this.fontHold[p] = 0;
        if (this.fontHold[p] >= this.objective.seconds) { this.over = { winner: p, reason: 'fonts' }; return; }
      }
    }
    if (alive.length === 1) this.over = { winner: alive[0].id, reason: 'kiln' };
    else if (!alive.length) this.over = { winner: -1, reason: 'draw' };
  }
  toastOnce(key, text) {
    if (this.time - (this.alertT[key] || -99) < 6) return;
    this.alertT[key] = this.time; this.alerts.push({ text, kind: 'info' });
  }

  // ── fog of war ─────────────────────────────────────────────
  updateVis(force) {
    const N = this.N, v = this.vis;
    if (this.human < 0) { v.fill(1); this.explored.fill(1); return; }
    v.fill(0);
    const mark = (cx, cy, r) => {
      const r2 = r * r;
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(N - 1, cy + r); y++)
        for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(N - 1, cx + r); x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
          if (dx * dx + dy * dy <= r2) { const i = y * N + x; v[i] = 1; this.explored[i] = 1; }
        }
    };
    const p = this.human;
    for (const u of this.units) if (u.owner === p) mark(u.x, u.y, u.def.sight + (!u.flier && this.tAt(u.tx, u.ty) === T.HILL ? 2 : 0));
    for (const b of this.blds) if (b.owner === p) { const c = this.center(b); mark(c.x, c.y, b.sight + b.w / 2); }
    for (const f of this.fonts) if (f.owner === p) mark(f.x + 0.5, f.y + 0.5, 4);
  }
  visibleTo(p, e) {
    if (this.human < 0 || p < 0) return true;
    if (e.owner === p) return true;
    if (e.cls === 'bld') return !!this.explored[this.idx(e.x + 1, e.y + 1)] || !!this.vis[this.idx(e.x, e.y)];
    if (!this.vis[this.idx(e.tx, e.ty)]) return false;
    if (!e.flier && this.tAt(e.tx, e.ty) === T.FOREST) {
      for (const u of this.units) if (u.owner === p && dist(u.x, u.y, e.x, e.y) <= 2.6) return true;
      return false;
    }
    return true;
  }
}
