'use strict';
// ── rival magus AI ─────────────────────────────────────────────
// Understands the golem economy: keeps a floor of earning husks,
// spends surplus on shrines and forms, takes Ley Fonts, attacks in waves.
const DOCTRINES = {
  iron:   { shrines: ['ironhall', 'grove'],  research: ['unit:mender', 'unit:knight', 'spell:mend', 'unit:ironclad', 'spell:ember', 'unit:moth', 'spell:haste'], weights: { pikeman: 3, archer: 3, knight: 3, ironclad: 2, mender: 1, moth: 1 } },
  grave:  { shrines: ['barrow', 'ironhall'], research: ['shrine:barrow', 'unit:shade', 'spell:mend', 'spell:ember', 'unit:wyrm', 'spell:haste', 'spell:bind'], weights: { bonewalker: 4, shade: 3, wyrm: 2, archer: 2, pikeman: 1 } },
  arcane: { shrines: ['glyph', 'grove'],     research: ['shrine:glyph', 'unit:mudwright', 'unit:mender', 'spell:ember', 'unit:colossus', 'spell:bind', 'spell:mend'], weights: { runeseer: 3, mudwright: 2, colossus: 2, archer: 2, pikeman: 2, mender: 1 } },
  dawn:   { shrines: ['chapel', 'ironhall'], research: ['shrine:chapel', 'unit:knight', 'spell:mend', 'unit:seraph', 'spell:haste', 'spell:ember'], weights: { lantern: 3, knight: 3, seraph: 2, pikeman: 2, archer: 2 } },
};

class AI {
  constructor(game, p, diff) {
    this.g = game; this.p = p; this.d = DIFFICULTY[diff]; this.diff = diff;
    this.t = game.rng() * 0.5; this.wave = 0; this.attacking = false; this.sentStrength = 0; this.target = null;
    const keys = Object.keys(DOCTRINES);
    this.doc = DOCTRINES[game.cfg.aiDoctrine?.[p] || keys[Math.floor(game.rng() * keys.length)]];
    this.lastAttack = 0; this.spellT = 0; this.fontSquadT = 0;
  }
  get me() { return this.g.players[this.p]; }
  get foe() { return this.g.players[1 - this.p]; }

  update(dt) {
    const g = this.g;
    if (this.me.defeated || g.over) return;
    this.t -= dt; this.spellT -= dt;
    if (this.spellT <= 0) { this.spellT = 1.2; this.spells(); }
    if (this.t > 0) return;
    this.t = this.d.think;
    const home = g.map.kilns[this.p];
    const mine = g.units.filter(u => u.owner === this.p);
    const husks = mine.filter(u => u.kind === 'husk');
    const free = husks.filter(u => !u.order && !u.xform);
    const army = mine.filter(u => u.kind !== 'husk' && u.kind !== 'bulwark' && !u.xform);
    const busy = husks.length - free.length;
    const target = Math.min(16, this.d.huskBase + Math.floor(g.time / 55));
    const P = this.me;

    // 1. research
    for (const id of [...this.doc.research, 'spell:mend', 'unit:mender', 'unit:knight', 'spell:ember', 'spell:haste', 'shrine:glyph', 'shrine:barrow', 'shrine:chapel']) {
      const r = RESEARCH.find(r => r.id === id);
      if (r && g.researchState(this.p, r) === 'ready') { g.research(this.p, id); break; }
      if (r && g.researchState(this.p, r) === 'short') break;
    }

    // 2. collect early when a purchase is waiting
    if (P.ichor < 45) for (const u of free) if (u.charge >= 6) g.transfer(u);

    // 3. forge husks
    const builders = mine.filter(u => u.order && u.order.type === 'build');
    if (builders.some(u => g.time - (u.order.t0 || 0) > 40)) for (const u of builders) g.clearOrder(u);
    const pendingBuild = builders.length > 0 && builders.some(u => u.order);
    if (husks.length + P.forgeQueue < target + (this.wantShrine() && !pendingBuild ? 4 : 0) && P.forgeQueue < 2 && P.ichor >= UNITS.husk.cost) g.cmdForge(this.p, 1);

    // 4. raise shrines
    if (!pendingBuild && this.wantShrine() && free.length >= 4 + Math.min(4, Math.floor(this.d.huskBase / 2)) && P.ichor >= ECON.shrineCost + 10) {
      const type = this.nextShrineType();
      const pi = this.pickPlinth(home);
      if (type && pi >= 0) {
        const pl = g.plinths[pi];
        const four = free.slice().sort((a, b) => dist(a.x, a.y, pl.x, pl.y) - dist(b.x, b.y, pl.x, pl.y)).slice(0, 4);
        g.cmdBuild(four.map(u => u.id), this.p, pi, type);
      }
    }

    // 5. transform surplus into soldiers
    const reserveFor = this.d.spells && P.known.has('spell:ember') ? 40 : 0;
    const minEcon = Math.max(3, Math.floor(target * 0.6));
    const forms = [...g.formsAvailable(this.p)].filter(f => P.known.has('unit:' + f));
    const transforming = mine.filter(u => u.order && u.order.type === 'transform').length;
    const freeNow = free.filter(u => !u.order);
    if (forms.length && transforming < 3 && freeNow.length > minEcon) {
      const form = this.pickForm(forms);
      if (form && P.ichor >= UNITS[form].cost + reserveFor) {
        const b = g.nearestShrineFor(this.p, form, home.x, home.y);
        if (b) {
          const h = freeNow.sort((a, c) => g.rdist(a.x, a.y, b) - g.rdist(c.x, c.y, b))[0];
          g.cmdTransform([h.id], this.p, form);
        }
      }
    }

    // 6. defend
    const threat = this.threat(home);
    if (threat) {
      const defenders = army.filter(u => !u.order || u.order.type !== 'attack' || dist(u.x, u.y, threat.x, threat.y) > 10);
      if (defenders.length) g.cmdMove(defenders.map(u => u.id), this.p, threat.x, threat.y, true);
      this.attacking = false;
      return;
    }

    // 7. fonts: send a squad to take neutral/enemy fonts
    this.fontSquadT -= this.d.think;
    if (this.fontSquadT <= 0 && army.length >= 4) {
      const f = g.fonts.filter(f => f.owner !== this.p).sort((a, b) => dist(a.x, a.y, home.x, home.y) - dist(b.x, b.y, home.x, home.y))[0];
      if (f) {
        const squad = army.filter(u => !u.order).slice(0, g.objective.type === 'fonts' ? 6 : 3);
        if (squad.length >= 2) { g.cmdMove(squad.map(u => u.id), this.p, f.x, f.y, true); this.fontSquadT = 25; }
      }
    }

    // 8. attack in waves
    const strength = army.reduce((s, u) => s + u.def.cost * (u.hp / u.maxhp), 0);
    const need = this.d.attackBase + this.wave * this.d.attackGrow;
    if (!this.attacking && g.time >= this.d.firstAttack && strength >= need) {
      this.attacking = true; this.wave++; this.sentStrength = strength; this.lastAttack = g.time;
      this.target = this.pickTarget(home);
    }
    if (this.attacking) {
      if (strength < this.sentStrength * 0.3 && army.length < 4) {
        this.attacking = false;
        const stage = this.stage(home);
        g.cmdMove(army.map(u => u.id), this.p, stage.x, stage.y, false);
        return;
      }
      const tgt = this.target && this.g.ents.get(this.target.id);
      if (!tgt || tgt.dead) this.target = this.pickTarget(home);
      if (this.target) {
        const c = g.center(this.target);
        const idle = army.filter(u => !u.order || (u.order.type === 'move' && !u.path));
        if (idle.length) g.cmdMove(idle.map(u => u.id), this.p, Math.floor(c.x), Math.floor(c.y), true);
      }
    } else {
      // gather idle soldiers at a staging point toward the enemy
      const stage = this.stage(home);
      const loiter = army.filter(u => !u.order && dist(u.x, u.y, stage.x, stage.y) > 4);
      if (loiter.length) g.cmdMove(loiter.map(u => u.id), this.p, stage.x, stage.y, true);
    }
  }
  wantShrine() {
    const g = this.g, owned = g.blds.filter(b => b.kind === 'shrine' && b.owner === this.p).length;
    const desired = 1 + Math.min(3, Math.floor(g.time / 140) + (this.diff === 'easy' ? 0 : 1));
    return owned < desired && !!this.nextShrineType();
  }
  nextShrineType() {
    const g = this.g, P = this.me;
    const have = new Set(g.blds.filter(b => b.kind === 'shrine' && b.owner === this.p).map(b => b.type));
    for (const s of this.doc.shrines) if (!have.has(s) && P.known.has('shrine:' + s)) return s;
    for (const s of Object.keys(SHRINES)) if (!have.has(s) && P.known.has('shrine:' + s)) return s;
    return this.doc.shrines.find(s => P.known.has('shrine:' + s)) || null;
  }
  pickPlinth(home) {
    const g = this.g; let best = -1, bd = 1e9;
    g.plinths.forEach((pl, i) => {
      if (pl.shrine) return;
      if (g.units.some(u => u.owner === this.p && u.order && u.order.type === 'build' && u.order.pi === i)) return;
      const danger = g.units.some(u => u.owner !== this.p && u.def.atk > 0 && dist(u.x, u.y, pl.x, pl.y) < 7);
      if (danger) return;
      const d = dist(pl.x, pl.y, home.x, home.y);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  pickForm(forms) {
    const w = this.doc.weights; let tot = 0;
    const ws = forms.map(f => { const v = (w[f] || 1) * (UNITS[f].tier === 3 ? 0.8 : 1); tot += v; return v; });
    let r = this.g.rng() * tot;
    for (let k = 0; k < forms.length; k++) { r -= ws[k]; if (r <= 0) return forms[k]; }
    return forms[0];
  }
  threat(home) {
    const g = this.g;
    const mineB = g.blds.filter(b => b.owner === this.p);
    let best = null, bc = 0;
    for (const e of g.units) {
      if (e.owner === this.p || e.def.atk <= 0 || e.kind === 'husk') continue;
      for (const b of mineB) {
        if (g.rdist(e.x, e.y, b) < 9) { const c = g.units.filter(o => o.owner === e.owner && dist(o.x, o.y, e.x, e.y) < 4).length; if (c > bc) { bc = c; best = { x: Math.floor(e.x), y: Math.floor(e.y) }; } break; }
      }
    }
    return best;
  }
  stage(home) {
    const g = this.g, N = g.N, ex = N - 1 - home.x, ey = N - 1 - home.y;
    let x = Math.round(lerp(home.x, ex, 0.24)), y = Math.round(lerp(home.y, ey, 0.24));
    for (let r = 0; r < 6; r++) {
      const s = g.freeTilesNear(x, y, 1, 0, r + 1, false)[0];
      if (s) return s;
    }
    return { x, y };
  }
  pickTarget(home) {
    const g = this.g;
    const cands = [];
    for (const f of g.fonts) if (f.owner !== this.p) cands.push({ e: { id: -1, cls: 'font', x: f.x, y: f.y, w: 1, h: 1 }, s: dist(f.x, f.y, home.x, home.y) * 0.8 });
    for (const b of g.blds) if (b.owner !== this.p) cands.push({ e: b, s: dist(b.x, b.y, home.x, home.y) * (b.kind === 'kiln' ? 0.9 : 1) });
    cands.sort((a, b) => a.s - b.s);
    if (!cands.length) return null;
    const pick = this.wave >= 3 ? cands.find(c => c.e.kind === 'kiln') || cands[0] : cands[0];
    if (pick.e.cls === 'font') { const f = pick.e; return { id: -1, cls: 'bld', x: f.x, y: f.y, w: 1, h: 1, dead: false }; }
    return pick.e;
  }
  spells() {
    const g = this.g, P = this.me;
    const cast = (k, x, y) => this.d.spells && P.known.has('spell:' + k) && !(P.spellCd[k] > 0) && P.ichor >= SPELLS[k].cost && !g.castSpell(this.p, k, x, y);
    const mine = g.units.filter(u => u.owner === this.p && u.kind !== 'husk' && u.kind !== 'bulwark');
    const foes = g.units.filter(u => u.owner !== this.p && u.kind !== 'husk' && u.kind !== 'bulwark');
    // unit skills: used when they would do some good, keeping a little ichor back
    for (const u of mine) if (u.def.skill && u.skillCd <= 0 && P.ichor >= u.def.skill.cost + 15 && g.skillUseful(u)) g.useSkill(u);
    // ember on clusters near my army or buildings
    let best = null, bc = 0;
    for (const e of foes) {
      const near = mine.some(m => dist(m.x, m.y, e.x, e.y) < 7) || g.blds.some(b => b.owner === this.p && g.rdist(e.x, e.y, b) < 7);
      if (!near) continue;
      const c = foes.filter(o => dist(o.x, o.y, e.x, e.y) <= 1.8).length;
      if (c > bc) { bc = c; best = e; }
    }
    if (best && bc >= 3 && cast('ember', best.x, best.y)) return;
    if (best && bc >= 4 && cast('bind', best.x, best.y)) return;
    // mend hurt clusters
    for (const m of mine) {
      if (m.hp / m.maxhp > 0.6) continue;
      const hurt = mine.filter(o => dist(o.x, o.y, m.x, m.y) <= 2.4 && o.hp / o.maxhp < 0.75).length;
      if (hurt >= 3 && cast('mend', m.x, m.y)) return;
    }
    if (this.attacking && mine.length >= 5) {
      const lead = mine.find(m => m.order && m.order.type === 'amove');
      if (lead && g.rng() < 0.15) cast('haste', lead.x, lead.y);
    }
  }
}
