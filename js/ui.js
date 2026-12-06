'use strict';
// ── in-game interface: input, selection, command tablet, panels ──
const ICONS = {
  skill: '<path d="M12 2l2.6 6.2L21 9l-4.8 4.3L17.6 20 12 16.6 6.4 20l1.4-6.7L3 9l6.4-.8z"/>',
  amove: '<path d="M3 21l7-7-1.5-1.5L10 11l1.5 1.5L18 6V3h3v3l-6.5 6.5L16 14l-1.5 1.5L13 14l-7 7z"/><path d="M14 3l7 7-1.4 1.4-7-7z" opacity=".5"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  hold: '<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/>',
  collect: '<path d="M12 2C9 7 5 10.5 5 15a7 7 0 0 0 14 0c0-4.5-4-8-7-13z"/>',
  bulwark: '<path d="M2 20h20v-9h-3V7h-3v4h-2V7h-4v4H8V7H5v4H2z"/>',
  unmake: '<path d="M12 3a9 9 0 1 0 9 9h-3a6 6 0 1 1-6-6v3l5-4.5L12 0z"/>',
  forge: '<path d="M12 21c-4-3-8-6-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5-4 8-8 11z"/>',
  forge5: '<path d="M8 19c-3-2.3-6-4.6-6-8.3A3.4 3.4 0 0 1 8 8.6a3.4 3.4 0 0 1 6 2.1C14 14.4 11 16.7 8 19z"/><path d="M16 15c-2.3-1.7-4.5-3.4-4.5-6.2A2.6 2.6 0 0 1 16 7.2a2.6 2.6 0 0 1 4.5 1.6c0 2.8-2.2 4.5-4.5 6.2z" opacity=".7"/>',
  cancel: '<path d="M6 4l6 6 6-6 2 2-6 6 6 6-2 2-6-6-6 6-2-2 6-6-6-6z"/>',
  research: '<path d="M4 4h7a3 3 0 0 1 1 .2V20a3 3 0 0 0-1-.2H4zM20 4h-7v16h7z"/>',
  select: '<path d="M7 2v12l3-3 2.5 6 2-1-2.5-6H16z"/>',
  mend: '<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',
  haste: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
  ember: '<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4.5 2-7 2 1.5 2.5 3 2.5 4.5C13 9 11 6 12 2z"/>',
  bind: '<path d="M4 12c0-4 3-6 6-6s4 2 4 4-2 3-3 3-2-1-2-2 1-1.5 2-1M20 12c0 4-3 6-6 6s-4-2-4-4 2-3 3-3 2 1 2 2-1 1.5-2 1" fill="none" stroke="currentColor" stroke-width="2.2"/>',
  rally: '<path d="M5 2h2v20H5zM8 3h11l-3 4 3 4H8z"/>',
  army: '<path d="M4 20l7-7-2-2 2-2 2 2 5-5V2h4v4l-5 5 2 2-2 2-2-2-7 7z"/>',
};
const FORM_KEYS = ['Q', 'W', 'T', 'Y', 'G', 'J', 'K', 'I', 'L', 'M', 'O'];
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;

class UI {
  constructor(app) {
    this.app = app;
    this.cv = document.getElementById('view');
    this.mini = document.getElementById('minimap');
    this.mctx = this.mini.getContext('2d');
    this.el = id => document.getElementById(id);
    this.portraits = new Map();
    this.groups = {};
    this.keys = new Set();
    this.bind();
  }
  attach(game, renderer) {
    this.g = game; this.r = renderer;
    this.sel = []; this.groups = {}; this.spell = null; this.placing = null; this.box = null; this.hoverId = null;
    this.cardSig = ''; this.selSig = ''; this.hudT = 0; this.hintIdx = 0; this.hintsOn = !!game.cfg.tutorial;
    this.lastAlert = null;
    this.el('alerts').innerHTML = '';
    this.renderHint();
  }
  get me() { return this.g.human; }
  get playing() { return this.app.state === 'play' && this.g; }

  // ── input ───────────────────────────────────────────────
  bind() {
    const cv = this.cv;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => this.onDown(e));
    window.addEventListener('pointermove', e => this.onMove(e));
    window.addEventListener('pointerup', e => this.onUp(e));
    cv.addEventListener('wheel', e => { if (!this.playing) return; e.preventDefault(); this.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
    cv.addEventListener('dblclick', e => this.onDbl(e));
    window.addEventListener('keydown', e => this.onKey(e));
    window.addEventListener('keyup', e => this.keys.delete(e.key));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mouseleave', () => { this.mouseS = null; });
    // minimap
    const mm = this.mini;
    let mdrag = false;
    const mmGo = (e) => { const r = mm.getBoundingClientRect(); const w = this.r.miniToWorld((e.clientX - r.left) * (mm.width / r.width), (e.clientY - r.top) * (mm.height / r.height), mm.width); return w; };
    mm.addEventListener('contextmenu', e => e.preventDefault());
    mm.addEventListener('pointerdown', e => {
      if (!this.playing) return;
      const w = mmGo(e);
      if (e.button === 2) { this.commandAt(w.x, w.y, null); return; }
      if (this.spell || this.placing) { this.useTargetAt(w.x, w.y, e.shiftKey); return; }
      mdrag = true; this.r.centerOn(w.x, w.y);
    });
    mm.addEventListener('pointermove', e => { if (mdrag && this.playing) { const w = mmGo(e); this.r.centerOn(w.x, w.y); } });
    window.addEventListener('pointerup', () => { mdrag = false; });
    // HUD buttons
    this.el('b-research').onclick = () => this.openResearch();
    this.el('b-obj').onclick = () => this.openObjective();
    this.el('b-menu').onclick = () => this.app.openPause();
    this.el('b-pause').onclick = () => this.app.togglePause();
    this.el('b-speed').onclick = () => this.app.cycleSpeed();
    this.el('hint-hide').onclick = () => { this.hintsOn = false; this.renderHint(); };
    this.el('hint-next').onclick = () => { this.hintIdx = Math.min(HINTS_M1.length - 1, this.hintIdx + 1); this.renderHint(); };
    // tooltips (delegated)
    document.addEventListener('pointerover', e => {
      const b = e.target.closest && e.target.closest('[data-tip]');
      const tip = this.el('tip');
      if (!b) { tip.hidden = true; return; }
      tip.innerHTML = b.dataset.tip; tip.hidden = false;
      const r = b.getBoundingClientRect(), tr = tip.getBoundingClientRect();
      tip.style.left = clamp(r.left + r.width / 2 - tr.width / 2, 8, innerWidth - tr.width - 8) + 'px';
      tip.style.top = Math.max(8, r.top - tr.height - 10) + 'px';
    });
    // touch: pinch + two-finger pan
    this.touches = new Map();
  }
  zoomAt(sx, sy, f) {
    const r = this.r, before = r.s2b(sx, sy);
    r.cam.z = clamp(r.cam.z * f, 0.45, 2.2);
    const after = r.s2b(sx, sy);
    r.cam.x += before.x - after.x; r.cam.y += before.y - after.y; r.clampCam();
  }
  onDown(e) {
    if (!this.playing) return;
    Sound.init();
    this.el('tip').hidden = true;
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2) { this.box = null; clearTimeout(this.lpT); this.pinch = this.pinchState(); return; }
      this.tdown = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      this.lpT = setTimeout(() => { if (this.tdown && !this.tdown.moved) { this.tdown.long = true; const w = this.r.s2w(e.clientX, e.clientY); this.commandAt(w.x, w.y, this.pick(e.clientX, e.clientY)); if (navigator.vibrate) try { navigator.vibrate(15); } catch (er) { /* ignore */ } } }, 450);
      return;
    }
    this.mouseS = { x: e.clientX, y: e.clientY };
    if (e.button === 1) { this.pan = { x: e.clientX, y: e.clientY }; e.preventDefault(); return; }
    if (e.button === 2) {
      if (this.spell || this.placing) { this.cancelTarget(); return; }
      const w = this.r.s2w(e.clientX, e.clientY);
      this.commandAt(w.x, w.y, this.pick(e.clientX, e.clientY));
      return;
    }
    if (e.button === 0) {
      if (this.spell || this.placing) { const w = this.r.s2w(e.clientX, e.clientY); this.useTargetAt(w.x, w.y, e.shiftKey, this.pick(e.clientX, e.clientY)); return; }
      this.box = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, shift: e.shiftKey };
    }
  }
  pinchState() { const [a, b] = [...this.touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; }
  onMove(e) {
    if (!this.playing) return;
    if (e.pointerType === 'touch') {
      if (!this.touches.has(e.pointerId)) return;
      const prev = this.touches.get(e.pointerId);
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2 && this.pinch) {
        const s = this.pinchState();
        this.zoomAt(s.cx, s.cy, s.d / this.pinch.d);
        this.r.cam.x -= (s.cx - this.pinch.cx) / this.r.cam.z; this.r.cam.y -= (s.cy - this.pinch.cy) / this.r.cam.z; this.r.clampCam();
        this.pinch = s; return;
      }
      if (this.tdown) {
        if (Math.hypot(e.clientX - this.tdown.x, e.clientY - this.tdown.y) > 10) this.tdown.moved = true;
        if (this.tdown.moved) { this.r.cam.x -= (e.clientX - prev.x) / this.r.cam.z; this.r.cam.y -= (e.clientY - prev.y) / this.r.cam.z; this.r.clampCam(); }
      }
      return;
    }
    this.mouseS = { x: e.clientX, y: e.clientY };
    if (this.pan) { this.r.cam.x -= (e.clientX - this.pan.x) / this.r.cam.z; this.r.cam.y -= (e.clientY - this.pan.y) / this.r.cam.z; this.pan = { x: e.clientX, y: e.clientY }; this.r.clampCam(); return; }
    if (this.box) { this.box.x1 = e.clientX; this.box.y1 = e.clientY; }
  }
  onUp(e) {
    if (!this.playing) return;
    if (e.pointerType === 'touch') {
      this.touches.delete(e.pointerId); clearTimeout(this.lpT);
      if (this.touches.size < 2) this.pinch = null;
      const td = this.tdown; this.tdown = null;
      if (td && !td.moved && !td.long && performance.now() - td.t < 450) {
        if (this.spell || this.placing) { const w = this.r.s2w(e.clientX, e.clientY); this.useTargetAt(w.x, w.y, false, this.pick(e.clientX, e.clientY)); return; }
        this.clickSelect(e.clientX, e.clientY, false);
      }
      return;
    }
    if (e.button === 1) { this.pan = null; return; }
    if (e.button !== 0 || !this.box) return;
    const b = this.box; this.box = null;
    if (Math.abs(b.x1 - b.x0) < 6 && Math.abs(b.y1 - b.y0) < 6) this.clickSelect(b.x0, b.y0, b.shift);
    else this.boxSelect(b);
  }
  onDbl(e) {
    if (!this.playing) return;
    const t = this.pick(e.clientX, e.clientY);
    if (!t || t.cls !== 'unit' || t.owner !== this.me) return;
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    const ids = this.g.units.filter(u => u.owner === this.me && u.kind === t.kind && (() => { const s = this.r.w2s(u.x, u.y); return s.x >= 0 && s.y >= 0 && s.x <= W && s.y <= H; })()).map(u => u.id);
    this.select(ids, e.shiftKey);
  }
  pick(sx, sy) {
    const g = this.g, r = this.r, z = r.cam.z;
    let best = null, bd = -1e9;
    for (const u of g.units) {
      if (!g.visibleTo(this.me, u)) continue;
      const s = r.w2s(u.x, u.y), big = u.def.big || 1, lift = u.flier ? 30 * z : 0;
      const dx = sx - s.x, dy = sy - (s.y - lift);
      if (Math.abs(dx) < 13 * big * z && dy < 8 * z && dy > -38 * big * z) { const d = u.x + u.y; if (d > bd) { bd = d; best = u; } }
    }
    if (best) return best;
    const w = r.s2w(sx, sy), tx = Math.floor(w.x), ty = Math.floor(w.y);
    for (const b of g.blds) {
      if (!g.visibleTo(this.me, b)) continue;
      if (tx >= b.x && tx < b.x + b.w && ty >= b.y && ty < b.y + b.h) return b;
      const c = r.w2s(b.x + b.w / 2, b.y + b.h / 2);
      if (Math.abs(sx - c.x) < 30 * z * b.w / 2 && sy < c.y && sy > c.y - (b.kind === 'kiln' ? 110 : 70) * z) return b;
    }
    return null;
  }
  clickSelect(sx, sy, add) {
    const t = this.pick(sx, sy);
    if (!t) { if (!add) this.select([]); return; }
    if (add && t.owner === this.me) {
      const i = this.sel.indexOf(t.id);
      if (i >= 0) this.select(this.sel.filter(x => x !== t.id)); else this.select([...this.sel.filter(id => this.g.ents.get(id)?.owner === this.me), t.id]);
    } else this.select([t.id]);
    Sound.play('select');
  }
  boxSelect(b) {
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    let us = this.g.units.filter(u => { if (u.owner !== this.me) return false; const s = this.r.w2s(u.x, u.y); const ly = s.y - (u.flier ? 30 * this.r.cam.z : 10 * this.r.cam.z); return s.x >= x0 && s.x <= x1 && ly >= y0 && ly <= y1; });
    if (us.some(u => u.kind !== 'husk' && u.kind !== 'bulwark')) us = us.filter(u => u.kind !== 'husk' && u.kind !== 'bulwark');
    const ids = us.map(u => u.id);
    this.select(b.shift ? [...new Set([...this.sel, ...ids])] : ids);
    if (ids.length) Sound.play('select');
  }
  select(ids) {
    this.sel = ids.filter(id => this.g.ents.has(id));
    this.r.selected = new Set(this.sel);
    this.selSig = ''; this.cardSig = '';
    this.refresh(true);
  }
  selected() { return this.sel.map(id => this.g.ents.get(id)).filter(Boolean); }
  myUnits() { return this.selected().filter(e => e.cls === 'unit' && e.owner === this.me); }
  cancelTarget() { this.spell = null; this.placing = null; this.cv.classList.remove('target'); this.cardSig = ''; }

  commandAt(x, y, target) {
    const g = this.g, own = this.selected().filter(e => e.owner === this.me);
    if (!own.length) return;
    const tx = Math.floor(x), ty = Math.floor(y);
    if (own.length === 1 && own[0].kind === 'kiln') {
      if (target && target.id === own[0].id) { g.players[this.me].rally = null; this.toast('Rally cleared: new husks will find their own spot.'); }
      else if (g.inb(tx, ty)) { g.players[this.me].rally = { x: tx, y: ty }; this.r.ping(tx + 0.5, ty + 0.5, '#ffd08a'); }
      Sound.play('order'); return;
    }
    const units = own.filter(e => e.cls === 'unit');
    if (!units.length) return;
    const ids = units.map(u => u.id);
    if (target && target.owner !== this.me && target.owner >= 0) {
      if (g.cmdAttack(ids, this.me, target.id)) { this.r.ping(g.center(target).x, g.center(target).y, '#ff6a5a'); Sound.play('order'); }
      return;
    }
    const pi = g.inb(tx, ty) ? g.plinthAt(tx, ty) : -1;
    if (pi >= 0 && !g.plinths[pi].shrine && units.some(u => u.kind === 'husk')) { this.openShrineChooser(pi, ids); return; }
    if (!g.inb(tx, ty)) return;
    if (g.cmdMove(ids, this.me, tx, ty, false)) { this.r.ping(x, y); Sound.play('order'); }
  }
  useTargetAt(x, y, keep, target) {
    const g = this.g;
    if (this.spell) {
      const err = g.castSpell(this.me, this.spell, x, y);
      if (err) { this.toast(err); Sound.play('error'); }
      if (!keep || err) this.cancelTarget();
      return;
    }
    if (this.placing === 'amove') {
      const ids = this.myUnits().map(u => u.id);
      if (target && target.owner !== this.me && target.owner >= 0) g.cmdAttack(ids, this.me, target.id);
      else if (g.inb(Math.floor(x), Math.floor(y))) { g.cmdMove(ids, this.me, Math.floor(x), Math.floor(y), true); this.r.ping(x, y, '#ff8a6a'); }
      Sound.play('order');
      if (!keep) this.cancelTarget();
    }
  }
  onKey(e) {
    if (this.app.state !== 'play') return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    const k = e.key, K = k.length === 1 ? k.toUpperCase() : k;
    this.keys.add(k);
    const modal = !this.el('modal').hidden;
    if (k === 'Escape') {
      e.preventDefault();
      if (this.spell || this.placing) return this.cancelTarget();
      if (modal) return this.app.closeModal();
      return this.app.openPause();
    }
    if (modal) { if ((K === 'R' && this.modalKind === 'research') || (K === 'E' && this.modalKind === 'obj')) this.app.closeModal(); return; }
    if (/^[1-9]$/.test(k)) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { this.groups[k] = this.sel.filter(id => this.g.ents.get(id)?.owner === this.me); this.toast(`Group ${k} set (${this.groups[k].length}).`); return; }
      const ids = (this.groups[k] || []).filter(id => this.g.ents.has(id));
      const now = performance.now();
      if (this.lastGroupKey === k && now - this.lastGroupT < 350 && ids.length) { const u = this.g.ents.get(ids[0]); const c = this.g.center(u); this.r.centerOn(c.x, c.y); }
      this.lastGroupKey = k; this.lastGroupT = now;
      this.select(ids); return;
    }
    if (k === ' ' || k === 'Home') {
      e.preventDefault();
      const a = this.lastAlert;
      if (k === ' ' && a && this.g.time - a.t < 12) { this.r.centerOn(a.x, a.y); this.lastAlert = null; }
      else { const kl = this.g.map.kilns[this.me]; this.r.centerOn(kl.x + 0.5, kl.y + 0.5); }
      return;
    }
    if (k === 'F1') { e.preventDefault(); return this.app.openBestiary(); }
    if (k === '.' || k === ',') {
      e.preventDefault();
      const all = this.g.units.filter(u => u.owner === this.me && u.kind !== 'bulwark' && (k === ',' ? u.kind === 'husk' : u.kind !== 'husk'));
      const idle = all.filter(u => !u.order && !u.xform && !u.settled), pool = idle.length ? idle : all;
      if (!pool.length) { this.toast(k === ',' ? 'No husks.' : 'No soldiers yet.'); return; }
      const cur = pool.findIndex(u => u.id === this.sel[0]), u = pool[(cur + 1) % pool.length];
      this.select([u.id]); this.r.centerOn(u.x, u.y); return;
    }
    if (k === 'Tab') { e.preventDefault(); this.select(this.g.units.filter(u => u.owner === this.me && u.kind !== 'husk' && u.kind !== 'bulwark').map(u => u.id)); return; }
    if (k === '+' || k === '=') return this.zoomAt(innerWidth / 2, innerHeight / 2, 1.15);
    if (k === '-' || k === '_') return this.zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.15);
    if (K === 'P') return this.app.togglePause();
    if (K === 'R' && !e.ctrlKey && !e.metaKey) return this.openResearch();
    if (K === 'E') return this.openObjective();
    if (k === 'Backspace') { e.preventDefault(); this.g.cmdCancelForge(this.me); this.refresh(true); return; }
    for (const s in SPELLS) if (K === SPELLS[s].key) return this.startSpell(s);
    // command card hotkeys
    const card = this.cardDefs();
    const c = card.find(c => c.key && c.key === K);
    if (c) { e.preventDefault(); this.runCmd(c, e.shiftKey); return; }
    if (K === 'F') { e.preventDefault(); this.forge(e.shiftKey ? 5 : 1); return; }
    if (K === 'C') { const got = this.g.cmdCollect(null, this.me); this.toast(got ? `Drew ${got} ichor from every wardstone.` : 'No ichor to draw yet.'); return; }
  }
  update(dt) {
    if (!this.playing) return;
    const r = this.r, sp = 900 * dt / r.cam.z;
    if (this.keys.has('ArrowLeft')) r.cam.x -= sp; if (this.keys.has('ArrowRight')) r.cam.x += sp;
    if (this.keys.has('ArrowUp')) r.cam.y -= sp; if (this.keys.has('ArrowDown')) r.cam.y += sp;
    if (this.app.settings.edgePan && this.mouseS && !this.box && this.el('modal').hidden && document.hasFocus()) {
      const m = this.mouseS, W = innerWidth, H = innerHeight, e = 10;
      if (m.x < e) r.cam.x -= sp; if (m.x > W - e) r.cam.x += sp;
      if (m.y < e) r.cam.y -= sp; if (m.y > H - e) r.cam.y += sp;
    }
    r.clampCam();
    if (this.mouseS) {
      this.mouseW = r.s2w(this.mouseS.x, this.mouseS.y);
      const h = this.pick(this.mouseS.x, this.mouseS.y);
      this.hoverId = h ? h.id : null;
      const tx = Math.floor(this.mouseW.x), ty = Math.floor(this.mouseW.y);
      this.plinthHover = this.g.inb(tx, ty) && this.myUnits().some(u => u.kind === 'husk') ? this.g.plinthAt(tx, ty) : -1;
      this.cv.style.cursor = this.spell || this.placing ? 'crosshair' : (h && h.owner !== this.me && h.owner >= 0 && this.myUnits().length) ? 'crosshair' : h ? 'pointer' : 'default';
    }
    // drop dead from selection
    if (this.sel.some(id => !this.g.ents.has(id))) { this.sel = this.sel.filter(id => this.g.ents.has(id)); this.r.selected = new Set(this.sel); this.selSig = ''; this.cardSig = ''; }
    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.2; this.refresh(false); this.checkHint(); }
    this.r.drawMinimap(this.mctx, this.mini.width, this.mini.height);
  }
  uiState() {
    return { box: this.box, spell: this.spell, placing: this.placing, mouseW: this.mouseW, hoverId: this.hoverId, plinthHover: this.plinthHover,
      kilnSelected: this.sel.length === 1 && this.g.ents.get(this.sel[0])?.kind === 'kiln' && this.g.ents.get(this.sel[0]).owner === this.me };
  }

  // ── actions ──────────────────────────────────────────────
  forge(n) {
    const err = this.g.cmdForge(this.me, n);
    if (err) { this.toast(err); Sound.play('error'); } else Sound.play('click');
    this.refresh(true);
  }
  startSpell(s) {
    const P = this.g.players[this.me];
    if (!P.known.has('spell:' + s)) { this.toast(`${SPELLS[s].name} is not learned. Press R to research it.`); Sound.play('error'); return; }
    if ((P.spellCd[s] || 0) > 0) { this.toast('That rite is still gathering.'); Sound.play('error'); return; }
    if (P.ichor < SPELLS[s].cost) { this.toast(`${SPELLS[s].name} needs ${SPELLS[s].cost} ichor.`); Sound.play('error'); return; }
    this.placing = null; this.spell = s; this.cv.classList.add('target'); this.cardSig = '';
  }
  runCmd(c, shift) {
    Sound.init();
    if (c.disabled) { if (c.why) this.toast(c.why); Sound.play('error'); return; }
    c.act(shift);
    this.cardSig = ''; this.refresh(true);
  }
  cardDefs() {
    const g = this.g, me = this.me, P = g.players[me], sel = this.selected(), out = [];
    if (!sel.length) {
      out.push({ key: 'F', icon: svg('forge'), title: 'Forge Husk', cost: 20, tip: 'Forge a Clay Husk at your Heart-Kiln. <kbd>Shift</kbd>+<kbd>F</kbd> queues five.', q: P.forgeQueue, act: s => this.forge(s ? 5 : 1), anyShift: true });
      out.push({ key: 'C', icon: svg('collect'), title: 'Draw All Ichor', tip: 'Pour every wardstone’s stored ichor into your reserve now.', act: () => { const got = g.cmdCollect(null, me); this.toast(got ? `Drew ${got} ichor.` : 'No ichor to draw yet.'); } });
      out.push({ key: null, icon: svg('army'), title: 'Select Army', tip: 'Select every soldier. <kbd>Tab</kbd>', act: () => this.select(g.units.filter(u => u.owner === me && u.kind !== 'husk' && u.kind !== 'bulwark').map(u => u.id)) });
      out.push({ key: null, icon: svg('research'), title: 'Research', tip: 'Spend experience on shrines, forms and rites. <kbd>R</kbd>', act: () => this.openResearch() });
      return out;
    }
    const first = sel[0];
    if (first.owner !== me) return out;
    if (first.cls === 'bld') {
      if (first.kind === 'kiln') {
        out.push({ key: 'F', icon: svg('forge'), title: 'Forge Husk', cost: 20, tip: `Forge a Clay Husk. It steps off the glowing forge mouth on its own. <kbd>Shift</kbd>+<kbd>F</kbd> queues five.<p>${esc(UNITS.husk.desc)}</p>`, q: P.forgeQueue, disabled: P.ichor < 20, why: 'Not enough ichor.', act: s => this.forge(s ? 5 : 1), anyShift: true });
        out.push({ key: null, icon: svg('forge5'), title: 'Forge Five', cost: 100, tip: 'Queue five husks (as much as you can afford).', act: () => this.forge(5) });
        out.push({ key: 'Backspace', label: 'Bksp', icon: svg('cancel'), title: 'Cancel Forging', tip: 'Cancel the last queued husk and get its ichor back. <kbd>Backspace</kbd>', disabled: !P.forgeQueue, act: () => g.cmdCancelForge(me) });
        out.push({ key: 'C', icon: svg('collect'), title: 'Draw All Ichor', tip: 'Pour every wardstone’s stored ichor into your reserve now.', act: () => { const got = g.cmdCollect(null, me); this.toast(got ? `Drew ${got} ichor.` : 'No ichor to draw yet.'); } });
        out.push({ key: null, icon: svg('rally'), title: 'Rally Point', tip: 'Right-click the ground with the kiln selected to send new husks there. Right-click the kiln to clear it.', act: () => this.toast('Right-click the ground to set a rally point.') });
        out.push({ key: null, icon: svg('research'), title: 'Research', tip: 'Spend experience. <kbd>R</kbd>', act: () => this.openResearch() });
      } else {
        out.push({ key: 'Q', icon: svg('select'), title: 'Gather Husks', tip: 'Select idle husks within eight paces of this shrine.', act: () => { const ids = g.units.filter(u => u.owner === me && u.kind === 'husk' && !u.order && g.rdist(u.x, u.y, first) < 9).map(u => u.id); this.select(ids); if (!ids.length) this.toast('No idle husks nearby.'); } });
        for (const f of SHRINES[first.type].forms) {
          const known = P.known.has('unit:' + f);
          out.push({ key: null, img: this.portrait(f, me), title: UNITS[f].name, cost: UNITS[f].cost, off: !known, lock: !known, tip: this.formTip(f, known) + '<p>Select husks and choose this form to change them here.</p>', act: () => { if (!known) this.openResearch(); else this.toast('Select husks first, then pick this form.'); } });
        }
      }
      return out;
    }
    const units = sel.filter(e => e.cls === 'unit');
    const husks = units.filter(u => u.kind === 'husk'), mobile = units.filter(u => u.def.speed > 0);
    if (mobile.length) {
      out.push({ key: 'A', icon: svg('amove'), title: 'Attack-Move', tip: 'Move, fighting anything met on the way. <kbd>A</kbd> then click.', on: this.placing === 'amove', act: () => { this.spell = null; this.placing = 'amove'; this.cv.classList.add('target'); } });
      out.push({ key: 'S', icon: svg('stop'), title: 'Stop', tip: 'Stop and stand idle. Idle husks settle into wardstones. <kbd>S</kbd>', act: () => g.cmdStop(this.sel, me) });
      out.push({ key: 'H', icon: svg('hold'), title: 'Hold Ground', tip: 'Do not move; strike only what comes in reach. <kbd>H</kbd>', act: () => g.cmdStop(this.sel, me, true) });
    }
    if (husks.length) {
      const ch = husks.reduce((s, u) => s + Math.floor(u.charge), 0);
      out.push({ key: 'C', icon: svg('collect'), title: 'Draw Ichor', tip: `Pour these husks’ stored ichor into your reserve now (${ch} stored). <kbd>Shift</kbd>+<kbd>C</kbd> draws from every wardstone.`, act: s => { const got = g.cmdCollect(s ? null : husks.map(u => u.id), me); this.toast(got ? `Drew ${got} ichor.` : 'Nothing to draw yet.'); }, anyShift: true });
      out.push({ key: 'B', img: this.portrait('bulwark', me), title: 'Bulwark', cost: 10, tip: this.formTip('bulwark', true) + '<p>Changes where it stands. Touching bulwarks share damage.</p>', act: () => { const err = g.cmdTransform(husks.map(u => u.id), me, 'bulwark'); if (err) this.toast(err); } });
      const avail = g.formsAvailable(me);
      let ki = 0;
      const order = ['pikeman', 'archer', 'knight', 'ironclad', 'mender', 'moth', 'bonewalker', 'shade', 'wyrm', 'runeseer', 'mudwright', 'colossus', 'lantern', 'seraph'];
      for (const f of order) {
        if (!avail.has(f)) continue;
        const known = P.known.has('unit:' + f);
        const key = known ? FORM_KEYS[ki++] : null;
        out.push({ key, img: this.portrait(f, me), title: UNITS[f].name, cost: UNITS[f].cost, off: !known || P.ichor < UNITS[f].cost, lock: !known,
          tip: this.formTip(f, known) + (known ? '<p>Selected husks walk to the nearest shrine that knows this form, then change.</p>' : ''),
          act: () => { if (!known) { this.openResearch(); return; } const err = g.cmdTransform(husks.map(u => u.id), me, f); if (err) this.toast(err); Sound.play('order'); } });
      }
      if (!avail.size) out.push({ key: null, icon: svg('select'), title: 'No shrine', tip: 'Raise a shrine to unlock forms: select four husks and right-click an empty plinth.', off: true, act: () => {} });
    }
    const skills = new Map();
    for (const u of units) if (u.def.skill && !u.xform) { const s = skills.get(u.def.skill.id) || { sk: u.def.skill, all: [], ready: 0, cd: 99 }; s.all.push(u.id); if (u.skillCd <= 0) s.ready++; else s.cd = Math.min(s.cd, u.skillCd); skills.set(u.def.skill.id, s); }
    let si = 0;
    for (const { sk, all, ready, cd } of skills.size > 2 ? [] : skills.values()) {
      const key = skills.size === 1 ? 'D' : null; si++;
      out.push({ key, icon: `<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:${sk.color}">${ICONS.skill}</svg>`, title: sk.name, cost: sk.cost || 0, q: all.length > 1 ? ready : 0, off: !ready || P.ichor < sk.cost,
        tip: `${esc(sk.desc)}<br>${sk.cost ? `${sk.cost} ichor each · ` : ''}ready again after ${sk.cd}s${ready ? '' : ` · <b>${Math.ceil(cd)}s</b> left`}${key ? ' · <kbd>D</kbd>' : ''}${all.length > 1 ? `<br>${ready} of ${all.length} selected are ready; all ready ones act.` : ''}`,
        act: () => { const n = g.cmdSkill(all, me, sk.id); if (!n) this.toast(P.ichor < sk.cost ? 'Not enough ichor.' : `${sk.name} is not ready yet.`); } });
    }
    if (skills.size > 1) out.push({ key: 'D', icon: svg('skill'), title: 'All Skills', tip: `Every selected soldier whose skill is ready uses it now, each paying its own ichor cost. <kbd>D</kbd><br>${[...skills.values()].map(s => `<b style="color:${s.sk.color}">${esc(s.sk.name)}</b> ${s.ready}/${s.all.length}`).join(' · ')}`, q: [...skills.values()].reduce((n, s) => n + s.ready, 0), off: ![...skills.values()].some(s => s.ready),
      act: () => { let n = 0; for (const s of skills.values()) n += g.cmdSkill(s.all, me, s.sk.id); if (!n) this.toast('No skill is ready, or not enough ichor.'); } });
    if (units.some(u => u.kind !== 'husk')) out.push({ key: 'U', icon: svg('unmake'), title: 'Unmake', tip: 'Walk back to the Heart-Kiln and return to clay as a Clay Husk. No ichor is refunded. <kbd>U</kbd>', act: () => { g.cmdUnmake(this.sel, me); Sound.play('order'); } });
    return out;
  }
  formTip(f, known) {
    const d = UNITS[f], P = this.g.players[this.me];
    const r = RESEARCH.find(r => r.id === 'unit:' + f);
    const bits = [];
    if (d.atk) bits.push(`Attack ${d.atk}${d.range > 2 ? ` · range ${d.range}` : ''}`);
    bits.push(`Health ${d.hp}`); if (d.armor) bits.push(`Armour ${Math.round(d.armor * 100)}%`);
    if (d.speed) bits.push(`Speed ${d.speed}`); if (d.flier) bits.push('Flies');
    const bon = d.bonus ? Object.entries(d.bonus).map(([k, v]) => `×${v} vs ${k}`).join(', ') : '';
    return `<h4>${esc(d.name)}</h4><span class="cost">${d.cost} ichor</span>${!known && r ? ` · <span class="xpc">learn for ${r.xp} xp</span>` : ''}<p>${bits.join(' · ')}${bon ? '<br>' + bon : ''}</p><p>${esc(d.desc)}</p>${d.skill ? `<p><b style="color:${d.skill.color}">${esc(d.skill.name)}</b> (${d.skill.cost ? d.skill.cost + ' ichor, ' : ''}every ${d.skill.cd}s): ${esc(d.skill.desc)}</p>` : ''}${!known && r && (r.req || []).some(q => !P.known.has(q)) ? '<p>Requires: ' + r.req.map(q => RESEARCH.find(x => x.id === q)?.name || q).join(', ') + '</p>' : ''}`;
  }
  portrait(kind, owner) {
    const key = kind + ':' + owner;
    if (this.portraits.has(key)) return this.portraits.get(key);
    const c = document.createElement('canvas'); c.width = 84; c.height = 104;
    const x = c.getContext('2d'), big = UNITS[kind].big || 1;
    const s = 1.9 / Math.max(1, big * 0.9);
    x.translate(42, UNITS[kind].flier ? 74 : 92); x.scale(s, s);
    const fake = { face: 1, anim: 0, moving: false, settled: false, charge: 0, id: 3, def: UNITS[kind], kind };
    this.r.sprite(x, kind, PLAYER_COLORS[owner], fake, big);
    const url = c.toDataURL();
    this.portraits.set(key, url);
    return url;
  }

  // ── HUD refresh ───────────────────────────────────────────
  refresh(force) {
    const g = this.g, me = this.me, P = g.players[me];
    if (!P) return;
    const mine = g.units.filter(u => u.owner === me);
    const husks = mine.filter(u => u.kind === 'husk'), earning = husks.filter(u => u.settled);
    const rate = earning.length * ECON.chargeRate * P.income * 60 + ECON.kilnTrickle * P.income * 60 + g.fonts.filter(f => f.owner === me).length * ECON.fontRate * 60;
    this.el('r-ichor').textContent = Math.floor(P.ichor);
    this.el('r-rate').textContent = `+${Math.round(rate)}/min`;
    this.el('r-fill').style.width = (P.ichor / ECON.reserveCap * 100) + '%';
    this.el('r-xp').textContent = P.xp;
    this.el('r-xpdot').hidden = !RESEARCH.some(r => g.researchState(me, r) === 'ready');
    this.el('r-husks').textContent = earning.length;
    this.el('r-husks2').textContent = `/ ${husks.length} earning`;
    this.el('r-army').textContent = mine.length - husks.length - mine.filter(u => u.kind === 'bulwark').length;
    this.el('clock').textContent = fmtTime(g.time);
    // selection panel
    const sel = this.selected();
    const sigSel = sel.map(e => e.id + ':' + (e.kind) + ':' + Math.ceil(e.hp / e.maxhp * 40) + ':' + (e.charge | 0) + ':' + (e.settled ? 1 : 0) + ':' + (e.xform ? 1 : 0) + ':' + (e.awaiting ? 1 : 0) + (e.relic || '') + (e.fear > 0 ? 'f' : '') + (e.daze > 0 ? 'd' : '') + (e.poison > 0 ? 'p' : '') + (e.armorBuff > 0 ? 'a' : '') + (e.haste > 0 ? 'h' : '') + (e.bind > 0 ? 'b' : '')).join(',') + '|' + P.forgeQueue + '|' + (P.rally ? 1 : 0);
    if (force || sigSel !== this.selSig) { this.selSig = sigSel; this.renderSel(sel); }
    const card = this.cardDefs();
    const sigCard = card.map(c => c.title + (c.off ? 0 : 1) + (c.disabled ? 0 : 1) + (c.q || '') + (c.on ? 1 : 0) + (c.lock ? 1 : 0)).join('|') + '|' + Object.keys(SPELLS).map(s => (P.known.has('spell:' + s) ? 1 : 0) + ':' + Math.ceil(P.spellCd[s] > 0 ? P.spellCd[s] : 0) + ':' + (P.ichor >= SPELLS[s].cost ? 1 : 0) + (this.spell === s ? 'x' : '')).join(',');
    if (force || sigCard !== this.cardSig) { this.cardSig = sigCard; this.renderCard(card); this.renderSpells(); }
  }
  renderSel(sel) {
    const box = this.el('sel'), g = this.g;
    if (!sel.length) {
      const P = g.players[this.me];
      box.innerHTML = `<p class="empty"><b>Nothing selected.</b> Click the Heart-Kiln and press <kbd>F</kbd> to forge husks. Drag to select a group; right-click to order it.${P.forgeQueue ? ` Forging ${P.forgeQueue}…` : ''}</p>`;
      return;
    }
    if (sel.length === 1) {
      const e = sel[0];
      if (e.cls === 'bld') {
        const nm = e.kind === 'kiln' ? 'Heart-Kiln' : SHRINES[e.type].name;
        const own = e.owner === this.me, P = g.players[e.owner];
        const desc = e.kind === 'kiln' ? 'The beating heart of your host. Forges Clay Husks at its glowing mouth. If it falls, you are defeated.' : SHRINES[e.type].desc + ' Husks standing beside it can take its forms: ' + SHRINES[e.type].forms.map(f => UNITS[f].name).join(', ') + '.';
        box.innerHTML = `<div class="portrait" style="font:700 34px var(--serif);color:${PLAYER_COLORS[e.owner].light}">${e.kind === 'kiln' ? '♥' : '◈'}</div><div><h3>${nm}</h3><div class="sub">${PLAYER_COLORS[e.owner].name}${e.raise < 1 ? ' · rising…' : ''}</div><div class="hpbar"><i style="width:${e.hp / e.maxhp * 100}%"></i></div><div class="stats"><span>Health <b>${Math.ceil(e.hp)}/${e.maxhp}</b></span><span>Armour <b>${Math.round(e.armor * 100)}%</b></span>${e.kind === 'kiln' && own ? `<span>Queue <b>${P.forgeQueue}</b></span>` : ''}</div><p class="desc">${esc(desc)}</p></div>`;
        return;
      }
      const d = e.def;
      const state = e.xform ? 'Transforming…' : e.kind === 'husk' ? (e.settled ? 'Settled as a wardstone, gathering ichor' : e.awaiting ? 'Waiting for ichor' : e.order ? (e.order.type === 'build' ? 'Raising a shrine' : e.order.type === 'transform' ? `Going to become a ${UNITS[e.order.form].name}` : 'On the move') : 'Settling…') : e.order ? ({ move: 'Moving', amove: 'Advancing', attack: 'Fighting', hold: 'Holding ground', unmake: 'Returning to clay', transform: 'Changing' }[e.order.type] || '') : 'Idle';
      const charge = e.kind === 'husk' ? `<div class="charge" title="Stored ichor">${Array.from({ length: 10 }, (_, k) => `<i class="${k < Math.floor(e.charge) ? 'on' : ''}"></i>`).join('')}</div>` : '';
      box.innerHTML = `<div class="portrait"><img alt="" src="${this.portrait(e.kind, e.owner)}"></div><div><h3>${esc(d.name)}</h3><div class="sub">${PLAYER_COLORS[e.owner].name} · ${state}</div><div class="hpbar"><i style="width:${e.hp / e.maxhp * 100}%"></i></div>${charge}<div class="stats"><span>Health <b>${Math.ceil(e.hp)}/${e.maxhp}</b></span>${d.atk ? `<span>Attack <b>${d.atk}</b></span>` : ''}${d.range > 2 ? `<span>Range <b>${d.range}</b></span>` : ''}${d.armor ? `<span>Armour <b>${Math.round(d.armor * 100)}%</b></span>` : ''}${d.speed ? `<span>Speed <b>${d.speed}</b></span>` : ''}${d.heal ? `<span>Heals <b>${d.heal}</b></span>` : ''}${e.haste > 0 ? '<span><b>Quickened</b></span>' : ''}${e.bind > 0 ? '<span><b>Bound</b></span>' : ''}${e.fear > 0 ? '<span><b>Fleeing</b></span>' : ''}${e.daze > 0 ? '<span><b>Blinded</b></span>' : ''}${e.poison > 0 ? '<span><b>Rotting</b></span>' : ''}${e.armorBuff > 0 ? '<span><b>Warded</b></span>' : ''}${e.risen ? '<span><b>Risen once</b></span>' : ''}</div><p class="desc">${esc(d.desc)}</p>${d.skill ? `<p class="desc"><b style="color:${d.skill.color}">${esc(d.skill.name)}</b> <kbd>D</kbd> ${esc(d.skill.desc)}</p>` : ''}${e.relic ? `<p class="desc"><b style="color:${RELICS[e.relic].color}">${RELICS[e.relic].name}</b> ${RELICS[e.relic].desc}</p>` : ''}</div>`;
      return;
    }
    const groups = new Map();
    for (const e of sel) { if (e.cls !== 'unit') continue; groups.set(e.kind, (groups.get(e.kind) || 0) + 1); }
    box.innerHTML = `<div class="group">${[...groups].map(([k, n]) => `<button class="chip" data-kind="${k}" data-tip="<h4>${esc(UNITS[k].name)}</h4>Click to select only these. Shift-click to drop them."><img alt="" src="${this.portrait(k, sel[0].owner)}"><b>${n}</b></button>`).join('')}</div>`;
    box.querySelectorAll('.chip').forEach(b => b.onclick = ev => {
      const k = b.dataset.kind;
      this.select(this.sel.filter(id => { const u = this.g.ents.get(id); return ev.shiftKey ? u.kind !== k : u.kind === k; }));
    });
  }
  renderCard(card) {
    const box = this.el('cmds');
    box.innerHTML = card.map((c, i) => `<button class="cb${c.off || c.disabled ? ' off' : ''}${c.lock ? ' lock' : ''}${c.on ? ' on' : ''}" data-i="${i}" aria-label="${esc(c.title)}" data-tip="${esc((c.tip && c.tip.startsWith('<h4>') ? '' : `<h4>${esc(c.title)}</h4>${c.cost ? `<span class="cost">${c.cost} ichor</span>` : ''}`) + (c.tip && !c.tip.startsWith('<h4>') ? `<p>${c.tip}</p>` : c.tip || ''))}">${c.img ? `<img alt="" src="${c.img}">` : c.icon}${c.key ? `<span class="k">${c.label || c.key}</span>` : ''}${c.cost ? `<span class="c">${c.cost}</span>` : ''}${c.q ? `<span class="q">${c.q}</span>` : ''}</button>`).join('');
    box.querySelectorAll('.cb').forEach(b => b.onclick = ev => this.runCmd(card[+b.dataset.i], ev.shiftKey));
  }
  renderSpells() {
    const P = this.g.players[this.me], box = this.el('spells');
    const known = Object.keys(SPELLS).filter(s => P.known.has('spell:' + s));
    box.innerHTML = known.map(s => {
      const S = SPELLS[s], cd = P.spellCd[s] > 0 ? P.spellCd[s] / S.cd : 0;
      return `<button class="cb${P.ichor < S.cost || cd ? ' off' : ''}${this.spell === s ? ' on' : ''}" data-s="${s}" style="color:${S.color}" data-tip="${esc(`<h4>${S.name}</h4><span class="cost">${S.cost} ichor</span> · gathers for ${S.cd}s<p>${S.desc}</p><p>Press <kbd>${S.key}</kbd>, then click where you can see.</p>`)}"><svg viewBox="0 0 24 24" style="fill:${S.color}">${ICONS[s]}</svg><span class="k">${S.key}</span><span class="c">${S.cost}</span>${cd ? `<span class="cd" style="height:${cd * 100}%"></span>` : ''}</button>`;
    }).join('');
    box.querySelectorAll('.cb').forEach(b => b.onclick = () => this.startSpell(b.dataset.s));
  }

  // ── toasts & alerts ───────────────────────────────────────
  toast(text, kind = 'info', x, y) {
    const box = this.el('alerts');
    const d = document.createElement('div');
    d.className = 'alert ' + kind; d.textContent = text;
    if (x != null) { d.title = 'Click to look'; d.onclick = () => this.r.centerOn(x, y); this.lastAlert = { x, y, t: this.g.time }; (this.r.miniPings ||= []).push({ x, y, t: 0 }); }
    box.prepend(d);
    while (box.children.length > 4) box.lastChild.remove();
    setTimeout(() => d.classList.add('out'), 4200);
    setTimeout(() => d.remove(), 5000);
  }

  // ── hints ─────────────────────────────────────────────────
  checkHint() {
    if (!this.hintsOn) return;
    const h = HINTS_M1[this.hintIdx];
    if (h && h.done(this.g, this.me)) { this.hintIdx++; Sound.play('capture'); this.renderHint(); }
  }
  renderHint() {
    const el = this.el('hint');
    const h = HINTS_M1[this.hintIdx];
    el.hidden = !this.hintsOn || !h;
    if (h) this.el('hint-text').innerHTML = h.text;
  }

  // ── panels ────────────────────────────────────────────────
  openResearch() {
    const g = this.g, me = this.me, P = g.players[me];
    this.modalKind = 'research';
    const groups = ['Shrines', 'Forms', 'Rites'];
    const card = r => {
      const st = g.researchState(me, r);
      const unit = r.id.startsWith('unit:') ? r.id.slice(5) : null;
      const sp = r.id.startsWith('spell:') ? SPELLS[r.id.slice(6)] : null;
      const sh = r.id.startsWith('shrine:') ? SHRINES[r.id.slice(7)] : null;
      const desc = unit ? UNITS[unit].desc : sp ? sp.desc : sh ? sh.desc + ' Forms: ' + sh.forms.map(f => UNITS[f].name).join(', ') + '.' : r.desc;
      const img = unit ? `<img alt="" src="${this.portrait(unit, me)}">` : sp ? `<svg viewBox="0 0 24 24" style="width:40px;height:40px;fill:${sp.color};flex:none">${ICONS[r.id.slice(6)]}</svg>` : `<span class="big" style="width:44px;text-align:center;color:${sh.glow}">◈</span>`;
      const status = st === 'known' ? 'Known' : st === 'ready' ? `Learn · ${r.xp} xp` : st === 'short' ? `${r.xp} xp needed` : 'Requires ' + (r.req || []).filter(q => !P.known.has(q)).map(q => RESEARCH.find(x => x.id === q)?.name).join(', ');
      return `<button class="card ${st}" data-id="${r.id}" ${st !== 'ready' ? 'aria-disabled="true"' : ''}>${img}<div><div class="t">${esc(r.name)}</div><div class="d">${esc(desc)}</div><div class="s">${esc(status)}</div></div></button>`;
    };
    const html = `<button class="close" data-close>Close <kbd>R</kbd></button><h2>Research</h2><p class="lede">You have <b style="color:#ffd88a">${P.xp} experience</b>. Earn more by forging, transforming, raising shrines, casting rites, taking fonts and defeating enemies.</p>
      <div class="cols">${groups.map(gname => `<div class="col"><h3>${gname}</h3>${RESEARCH.filter(r => r.group === gname).map(card).join('')}</div>`).join('')}</div>`;
    this.app.openModal(html, el => {
      el.querySelectorAll('.card.ready').forEach(b => b.onclick = () => { const err = g.research(me, b.dataset.id); if (err) this.toast(err); this.cardSig = ''; this.openResearch(); });
    });
  }
  openObjective() {
    const g = this.g; this.modalKind = 'obj';
    const m = this.app.mission;
    const obj = g.objective.type === 'fonts' ? `Hold both Ley Fonts at once for ${g.objective.seconds} seconds, or destroy the rival Heart-Kiln.` : 'Destroy the rival Heart-Kiln. Keep your own standing.';
    const hold = g.objective.type === 'fonts' ? `<p>Your hold: <b>${Math.floor(g.fontHold[this.me])}s</b> of ${g.objective.seconds}s. Rival hold: <b>${Math.floor(g.fontHold[1 - this.me])}s</b>.</p>` : '';
    this.app.openModal(`<button class="close" data-close>Close <kbd>E</kbd></button><h2>${m ? esc(m.title) : 'Skirmish'}</h2><p class="lede">${BIOMES[g.biome].name} · rival: ${DIFFICULTY[g.players[1 - this.me].ai]?.name || 'AI'}</p>
      <p class="big">${obj}</p>${hold}
      <div class="help"><h3>Remember</h3><ul><li>Every husk you transform, send to build, or march away stops earning ichor.</li><li>Felled shrines release four defenders. Bring a reserve before you send builders.</li><li>Forest hides units beyond a few paces; highland adds sight and sharpens arrows.</li><li>Ley Fonts trickle ichor to whoever holds them.</li></ul></div>`);
  }
  openShrineChooser(pi, ids) {
    const g = this.g, me = this.me, P = g.players[me];
    const husks = this.unitsFromIds(ids).filter(u => u.kind === 'husk');
    const pending = g.units.filter(u => u.owner === me && u.order && u.order.type === 'build' && u.order.pi === pi).length;
    this.modalKind = 'shrine';
    const html = `<button class="close" data-close>Cancel</button><h2>Raise a shrine</h2><p class="lede">Four husks stand on the plinth and become the shrine. Costs <b style="color:var(--ichorLite)">${ECON.shrineCost} ichor</b> when they arrive. ${husks.length + pending >= 4 ? `Sending ${Math.max(0, 4 - pending)} of your ${husks.length} selected husks.` : `<b style="color:var(--bad)">You need four husks: ${husks.length + pending} selected.</b>`}</p>
      <div class="cols">${Object.entries(SHRINES).map(([k, S]) => {
        const known = P.known.has('shrine:' + k), r = RESEARCH.find(r => r.id === 'shrine:' + k);
        return `<button class="card ${known ? 'ready' : 'locked'}" data-k="${k}"><span class="big" style="width:44px;text-align:center;color:${S.glow}">◈</span><div><div class="t">${S.name}</div><div class="d">${esc(S.desc)}</div><div class="d">${S.forms.map(f => UNITS[f].name).join(' · ')}</div><div class="s">${known ? 'Raise here' : `Learn in research (${r ? r.xp : '?'} xp)`}</div></div></button>`;
      }).join('')}</div>`;
    this.app.openModal(html, el => {
      el.querySelectorAll('.card').forEach(b => b.onclick = () => {
        const k = b.dataset.k;
        if (!P.known.has('shrine:' + k)) { this.openResearch(); return; }
        const err = g.cmdBuild(husks.map(u => u.id), me, pi, k);
        this.app.closeModal();
        if (err) { this.toast(err); Sound.play('error'); } else { Sound.play('order'); this.r.ping(g.plinths[pi].x + 1, g.plinths[pi].y + 1, SHRINES[k].glow); }
      });
    });
  }
  unitsFromIds(ids) { return ids.map(i => this.g.ents.get(i)).filter(Boolean); }
}
