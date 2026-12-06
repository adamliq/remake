'use strict';
// ── app shell: screens, campaign, loop ───────────────────────────
const App = {
  state: 'menu', game: null, renderer: null, ais: [], speed: 1, paused: false, mission: null, missionIdx: -1, side: 0, challenge: 0,
  settings: Object.assign({ music: 0.45, sfx: 0.7, edgePan: true, shake: true, bars: 'damaged', ui: 1, voice: false, speed: 1 }, store.get('settings', {})),
  progress: store.get('progress', { done: [] }),
  lastCfg: null,

  boot() {
    this.ui = new UI(this);
    this.applySettings();
    this.screen = document.getElementById('screen');
    this.showMenu();
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      try { this.frame(dt); } catch (err) { console.error(err); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    document.addEventListener('pointerdown', () => Sound.init(), { once: false, capture: true });
    window.__kilnblood = this; // handy for debugging in the console
  },
  applySettings() {
    const s = this.settings;
    document.documentElement.style.setProperty('--ui', s.ui);
    Sound.setVol('music', s.music); Sound.setVol('sfx', s.sfx);
    if (this.renderer) { this.renderer.settings.shake = s.shake; this.renderer.settings.bars = s.bars; }
    store.set('settings', s);
  },

  // ── games ───────────────────────────────────────────────
  newGame(cfg) {
    this.game = new Game(cfg);
    this.renderer = new Renderer(document.getElementById('view'), this.game);
    this.renderer.settings.shake = this.settings.shake; this.renderer.settings.bars = this.settings.bars;
    this.ais = [0, 1].filter(p => cfg.ai && cfg.ai[p]).map(p => new AI(this.game, p, cfg.ai[p]));
    const focus = cfg.human >= 0 ? this.game.map.kilns[cfg.human] : { x: this.game.N / 2, y: this.game.N / 2 };
    this.renderer.centerOn(focus.x + 1.5, focus.y + 2.5);
    this.endT = 0;
  },
  startAttract() {
    const biomes = Object.keys(BIOMES);
    const seed = 1 + Math.floor(Math.random() * 9999);
    this.newGame({ size: 40, seed, biome: biomes[seed % biomes.length], human: -1, ai: { 0: 'normal', 1: 'normal' } });
    this.renderer.cam.z = 0.95; this.attractT = 0;
    this.ui.g = this.game; this.ui.r = this.renderer;
  },
  startPlay(cfg, mission) {
    this.mission = mission || null;
    this.lastCfg = cfg;
    this.newGame(cfg);
    this.renderer.cam.z = 1.1;
    this.ui.attach(this.game, this.renderer);
    this.state = 'play'; this.paused = false; this.speed = this.settings.speed || 1;
    this.screen.innerHTML = '';
    document.getElementById('hud').hidden = false;
    document.getElementById('pausedTag').hidden = true;
    this.updateSpeedBtn();
    Sound.init(); Sound.startMusic();
    const P = this.game.players[cfg.human];
    this.ui.toast(mission ? `${mission.title}: ${mission.objText}` : `Skirmish on the ${BIOMES[cfg.biome].name}. Destroy the rival Heart-Kiln.`, 'info');
    this.ui.toast(`You lead the ${P.color.name}. Your kiln lies ${cfg.human === 0 ? 'in the north' : 'in the south'}.`, 'info');
    this.ui.refresh(true);
  },
  frame(dt) {
    const g = this.game;
    Sound.tick();
    if (!g) return;
    if (this.state === 'menu') {
      // attract mode: two AIs at war behind the menu
      for (let k = 0; k < 2; k++) { for (const a of this.ais) a.update(SIM_DT); g.update(SIM_DT); }
      g.sfx.length = 0; g.alerts.length = 0;
      this.attractT += dt;
      const fighting = g.units.filter(u => u.order && (u.order.type === 'attack' || u.order.type === 'amove'));
      const tgt = fighting.length ? fighting[Math.floor(fighting.length / 2)] : null;
      const b = tgt ? this.renderer.w2b(tgt.x, tgt.y) : this.renderer.w2b(g.N / 2 + Math.sin(this.attractT * 0.05) * g.N * 0.3, g.N / 2 + Math.cos(this.attractT * 0.04) * g.N * 0.3);
      this.renderer.cam.x = lerp(this.renderer.cam.x, b.x - innerWidth * 0.12 / this.renderer.cam.z, dt * 0.3);
      this.renderer.cam.y = lerp(this.renderer.cam.y, b.y, dt * 0.3);
      this.renderer.frame(dt, null);
      if (g.over || g.time > 900) this.startAttract();
      return;
    }
    if (this.state !== 'play') return;
    if (!this.paused && !g.over) {
      this.acc = (this.acc || 0) + dt * this.speed;
      let n = 0;
      while (this.acc >= SIM_DT && n < 10) { for (const a of this.ais) a.update(SIM_DT); g.update(SIM_DT); this.acc -= SIM_DT; n++; }
      if (n >= 10) this.acc = 0;
    }
    this.drainEvents();
    this.ui.update(dt);
    this.renderer.frame(this.paused ? 0 : dt, this.ui.uiState());
    if (g.over) { this.endT += dt; if (this.endT > 2.2 && this.state === 'play') this.showEnd(); }
  },
  drainEvents() {
    const g = this.game, r = this.renderer;
    const cx = innerWidth / 2, cy = innerHeight / 2;
    for (const s of g.sfx) {
      let v = 1;
      if (s.x != null) { const p = r.w2s(s.x, s.y); const d = Math.hypot(p.x - cx, p.y - cy); v = clamp(1.2 - d / (innerWidth * 0.8), 0, 1); }
      if (v > 0.05) Sound.play(s.k, v);
    }
    g.sfx.length = 0;
    for (const a of g.alerts) this.ui.toast(a.text, a.kind, a.x, a.y);
    g.alerts.length = 0;
  },
  togglePause() { if (this.state !== 'play') return; this.paused = !this.paused; document.getElementById('pausedTag').hidden = !this.paused; },
  cycleSpeed() { const s = [0.75, 1, 1.5, 2]; this.speed = s[(s.indexOf(this.speed) + 1) % s.length]; this.updateSpeedBtn(); },
  updateSpeedBtn() { document.getElementById('b-speed').textContent = this.speed + '×'; },

  // ── modals ──────────────────────────────────────────────
  openModal(html, after) {
    const m = document.getElementById('modal'), b = document.getElementById('modal-body');
    b.innerHTML = html; m.hidden = false;
    b.querySelectorAll('[data-close]').forEach(x => x.onclick = () => this.closeModal());
    m.onclick = e => { if (e.target === m) this.closeModal(); };
    if (after) after(b);
    const f = b.querySelector('button'); if (f) f.focus({ preventScroll: true });
    if (this.state === 'play' && !this.paused) { this.modalPaused = true; this.paused = true; }
  },
  closeModal() {
    document.getElementById('modal').hidden = true;
    document.getElementById('tip').hidden = true;
    if (this.modalPaused) { this.modalPaused = false; this.paused = false; document.getElementById('pausedTag').hidden = true; }
    this.ui.modalKind = null;
  },
  openPause() {
    this.openModal(`<h2>Paused</h2><p class="lede">${this.mission ? esc(this.mission.title) : 'Skirmish'} · ${fmtTime(this.game.time)}</p>
      <button class="mbtn primary" data-close>Resume</button>
      <button class="mbtn" id="p-obj">Objective</button>
      <button class="mbtn" id="p-help">How to play</button>
      <button class="mbtn" id="p-best">Bestiary</button>
      <button class="mbtn" id="p-set">Settings</button>
      <button class="mbtn" id="p-restart">Restart this battle</button>
      <button class="mbtn" id="p-quit">Quit to main menu</button>`, b => {
      b.querySelector('#p-obj').onclick = () => { this.closeModal(); this.ui.openObjective(); };
      b.querySelector('#p-help').onclick = () => this.openModal(this.helpHTML() + '<div class="row2"><button class="mbtn" id="back">Back</button></div>', x => x.querySelector('#back').onclick = () => this.openPause());
      b.querySelector('#p-best').onclick = () => this.openBestiary(true);
      b.querySelector('#p-set').onclick = () => this.openModal(this.settingsHTML(true), x => this.bindSettings(x, () => this.openPause()));
      b.querySelector('#p-restart').onclick = () => { this.closeModal(); this.startPlay(this.lastCfg, this.mission); };
      b.querySelector('#p-quit').onclick = () => { this.closeModal(); this.showMenu(); };
    });
  },

  // ── screens ─────────────────────────────────────────────
  showMenu() {
    this.state = 'menu'; this.mission = null;
    document.getElementById('hud').hidden = true;
    document.getElementById('modal').hidden = true;
    Sound.stopMusic();
    this.startAttract();
    const done = this.progress.done.length;
    this.screen.innerHTML = `<div class="menu">
      <h1 class="logo">Kilnblood</h1>
      <div class="tag">RITES OF THE CLAY HOST</div>
      <p class="blurb">Your only worker is your only soldier. Forge clay husks from a beating kiln, let them settle into wardstones that bleed ichor, and spend them, one by one, on shrines and stranger shapes.</p>
      <button class="mbtn primary" id="m-camp">Campaign<small>${done ? `${Math.min(done, CAMPAIGN.length)} of ${CAMPAIGN.length} battles won` : 'The quarrel of Velloran’s apprentices'}</small></button>
      <button class="mbtn" id="m-sk">Skirmish<small>One battle against a rival magus, on a map of your choosing</small></button>
      <button class="mbtn" id="m-help">How to play<small>The golem economy, controls and hotkeys</small></button>
      <button class="mbtn" id="m-best">Bestiary<small>Every form: numbers, skills, strengths and relics</small></button>
      <button class="mbtn" id="m-set">Settings<small>Sound, interface size, camera</small></button>
      <p class="foot">An original strategy game in the spirit of mid-90s golem-economy RTS. Desktop with a mouse plays best; touch works too.</p>
    </div>`;
    const go = (id, fn) => { this.screen.querySelector(id).onclick = () => { Sound.init(); Sound.play('click'); fn(); }; };
    go('#m-camp', () => this.showCampaign());
    go('#m-sk', () => this.showSkirmish());
    go('#m-help', () => this.showPage(this.helpHTML()));
    go('#m-best', () => this.showPage(this.bestiaryHTML()));
    go('#m-set', () => this.showPage(this.settingsHTML(false), b => this.bindSettings(b, () => this.showMenu())));
  },
  openBestiary(fromPause) {
    this.openModal(this.bestiaryHTML() + `<div class="row2"><button class="mbtn" id="back">${fromPause ? 'Back' : 'Close'}</button></div>`, x => x.querySelector('#back').onclick = () => fromPause ? this.openPause() : this.closeModal());
  },
  bestiaryHTML() {
    const me = this.game && this.game.human >= 0 ? this.game.human : 0;
    const where = {}; for (const s in SHRINES) for (const f of SHRINES[s].forms) where[f] = SHRINES[s].name;
    const card = k => {
      const d = UNITS[k], bits = [`Health <b>${d.hp}</b>`];
      if (d.atk) bits.push(`Attack <b>${d.atk}</b>`); if (d.range > 2) bits.push(`Range <b>${d.range}</b>`);
      if (d.armor) bits.push(`Armour <b>${Math.round(d.armor * 100)}%</b>`); if (d.speed) bits.push(`Speed <b>${d.speed}</b>`); if (d.heal) bits.push(`Heals <b>${d.heal}</b>`);
      const bon = d.bonus ? Object.entries(d.bonus).map(([t, v]) => `×${v} vs ${t}`).join(', ') : '';
      const traits = [d.flier && 'flies', d.magic && 'sorcery (halves armour)', d.pierce && 'ignores armour', d.holy && 'dawnlight', d.ethereal && 'half-there', d.rises && 'may rise again', d.poison && 'rotting spit', d.splash && 'area attack'].filter(Boolean).join(' · ');
      return `<div class="bcard"><img alt="" src="${this.ui.portrait(k, me)}"><div><h4>${esc(d.name)} <small>${k === 'husk' ? 'Heart-Kiln' : k === 'bulwark' ? 'anywhere' : where[k] || ''} · ${d.cost} ichor</small></h4>
        <div class="bstats">${bits.map(b => `<span>${b}</span>`).join('')}</div>
        <p>${esc(d.desc)}</p>${traits || bon ? `<p class="dim">${[d.tags.join(', '), traits, bon].filter(Boolean).join(' · ')}</p>` : ''}
        ${d.skill ? `<p><b style="color:${d.skill.color}">★ ${esc(d.skill.name)}</b> <small>${d.skill.cost ? d.skill.cost + ' ichor · ' : ''}every ${d.skill.cd}s</small><br>${esc(d.skill.desc)}</p>` : ''}</div></div>`;
    };
    return `<h2>Bestiary</h2><p class="lede">Every shape the clay can take. Skills are used with <kbd>D</kbd> and act at once around the unit.</p>
      <div class="bestiary">${Object.keys(UNITS).map(card).join('')}</div>
      <div class="help"><h3>Relics</h3><ul>${Object.values(RELICS).map(r => `<li><b style="color:${r.color}">${r.name}</b>: ${r.desc}${r.carry ? ' One per bearer; it drops where the bearer falls.' : ''}</li>`).join('')}</ul></div>`;
  },
  showPage(inner, after) {
    this.screen.innerHTML = `<div class="setup"><div class="panel">${inner}<div class="row2"><button class="mbtn" id="pg-back">Back</button></div></div></div>`;
    this.screen.querySelector('#pg-back').onclick = () => this.showMenu();
    if (after) after(this.screen);
  },
  helpHTML() {
    return `<h2>How to play</h2><p class="lede">Everything begins at the Heart-Kiln and comes back to the clay.</p>
    <div class="help">
      <h3>The loop</h3>
      <ol>
        <li><b>Forge</b> Clay Husks at your Heart-Kiln (select it, press <kbd>F</kbd>). Each costs 20 ichor and steps off the glowing forge mouth.</li>
        <li><b>Leave them idle.</b> A husk that stands still settles into a <b>wardstone</b> and fills with up to 10 ichor. Full wardstones pour into your reserve (max 300) after a short wait; press <kbd>C</kbd> to draw early.</li>
        <li><b>Transform.</b> Select husks and pick a form from the command tablet. They walk to the nearest shrine that knows it and change. A husk that becomes a soldier stops earning.</li>
        <li><b>Raise shrines.</b> Select four husks and right-click an empty stone plinth. The four become the shrine, which decides what nearby husks can become.</li>
        <li><b>Research</b> with experience (<kbd>R</kbd>), earned by forging, changing, building, casting, capturing and killing.</li>
        <li><b>Win</b> by destroying the rival Heart-Kiln, or by meeting the mission objective (<kbd>E</kbd>).</li>
      </ol>
      <h3>The field</h3>
      <ul>
        <li><b>Forest</b> slows most feet, hides units from anyone more than a few paces away, and blunts arrows. Briar Archers and Wildmenders move through it freely.</li>
        <li><b>Highland</b> gives +2 sight and ranged attacks 25% more bite. <b>Mire</b> halves speed for the living; the dead don’t mind.</li>
        <li><b>Ley Fonts</b> trickle ichor to whoever stands on them alone long enough.</li>
        <li><b>Bulwarks</b> are husks turned to wall. They do not fight, and touching bulwarks share every blow.</li>
        <li>Most soldiers have a <b>skill</b> (<kbd>D</kbd>): a burst of healing, a taunt, a charge, a wave of dread. Skills act at once around the unit, cost a little ichor and need time to ready again. The <b>Bestiary</b> (<kbd>F1</kbd>) lists them all.</li>
        <li><b>Relics</b> glint on the field. Any walking soldier that steps on one takes it: ichor caches and mending vials are used at once; Stormbands, Wardplate and Stridegreaves are worn until the bearer falls, and then lie where it fell.</li>
        <li>A felled shrine releases <b>four defenders</b> for its owner. A unit beside your kiln can <b>Unmake</b> back into a husk.</li>
      </ul>
      <h3>Keys</h3>
      <div class="keys">
        <div><span>Select / box-select</span><span>Left click / drag</span></div>
        <div><span>Move, attack, raise shrine</span><span>Right click</span></div>
        <div><span>Attack-move</span><kbd>A</kbd></div>
        <div><span>Stop / Hold</span><span><kbd>S</kbd> <kbd>H</kbd></span></div>
        <div><span>Forge husk (×5)</span><span><kbd>F</kbd> (<kbd>Shift</kbd>)</span></div>
        <div><span>Draw ichor</span><kbd>C</kbd></div>
        <div><span>Bulwark / Unmake</span><span><kbd>B</kbd> <kbd>U</kbd></span></div>
        <div><span>Forms</span><span><kbd>Q</kbd> <kbd>W</kbd> <kbd>T</kbd> <kbd>Y</kbd>…</span></div>
        <div><span>Unit skill</span><kbd>D</kbd></div>
        <div><span>Next idle soldier / husk</span><span><kbd>.</kbd> <kbd>,</kbd></span></div>
        <div><span>Bestiary</span><kbd>F1</kbd></div>
        <div><span>Rites</span><span><kbd>Z</kbd> <kbd>X</kbd> <kbd>V</kbd> <kbd>N</kbd></span></div>
        <div><span>Research / Objective</span><span><kbd>R</kbd> <kbd>E</kbd></span></div>
        <div><span>Select all soldiers</span><kbd>Tab</kbd></div>
        <div><span>Groups</span><span><kbd>Ctrl</kbd>+<kbd>1</kbd>…<kbd>9</kbd>, <kbd>1</kbd>…<kbd>9</kbd></span></div>
        <div><span>Jump to alert / kiln</span><kbd>Space</kbd></div>
        <div><span>Pan / zoom</span><span>Arrows, edges, middle-drag / wheel</span></div>
        <div><span>Pause / menu</span><span><kbd>P</kbd> <kbd>Esc</kbd></span></div>
        <div><span>Touch</span><span>Tap select · hold to order · pinch</span></div>
      </div>
    </div>`;
  },
  settingsHTML(inGame) {
    const s = this.settings;
    const seg = (name, opts, cur) => `<div class="seg" data-name="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    return `<h2>Settings</h2><p class="lede">Saved in this browser.</p>
      <div class="field"><label for="s-music">Music</label><input id="s-music" type="range" min="0" max="1" step="0.05" value="${s.music}"></div>
      <div class="field"><label for="s-sfx">Sound effects</label><input id="s-sfx" type="range" min="0" max="1" step="0.05" value="${s.sfx}"></div>
      <div class="field"><span>Interface size</span>${seg('ui', [[0.85, 'Small'], [1, 'Normal'], [1.15, 'Large'], [1.3, 'Larger']], s.ui)}</div>
      <div class="field"><span>Default speed</span>${seg('speed', [[0.75, 'Slow'], [1, 'Normal'], [1.5, 'Fast']], s.speed)}</div>
      <div class="field"><span>Edge panning</span>${seg('edgePan', [[true, 'On'], [false, 'Off']], s.edgePan)}</div>
      <div class="field"><span>Screen shake</span>${seg('shake', [[true, 'On'], [false, 'Off']], s.shake)}</div>
      <div class="field"><span>Health bars</span>${seg('bars', [['damaged', 'When hurt'], ['selected', 'Selected only']], s.bars)}</div>
      <div class="field"><span>Read story aloud</span>${seg('voice', [[true, 'On'], [false, 'Off']], s.voice)}</div>
      ${inGame ? '<div class="row2"><button class="mbtn" id="back">Back</button></div>' : ''}`;
  },
  bindSettings(root, back) {
    const s = this.settings;
    root.querySelector('#s-music').oninput = e => { s.music = +e.target.value; this.applySettings(); };
    root.querySelector('#s-sfx').oninput = e => { s.sfx = +e.target.value; this.applySettings(); Sound.init(); Sound.play('click'); };
    root.querySelectorAll('.seg').forEach(sg => sg.querySelectorAll('button').forEach(b => b.onclick = () => {
      const n = sg.dataset.name, v = b.dataset.v;
      s[n] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
      sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      this.applySettings();
    }));
    const bk = root.querySelector('#back'); if (bk) bk.onclick = back;
  },
  showSkirmish() {
    const o = Object.assign({ biome: 'verdant', size: 48, ai: 'normal', side: 0, objective: 'kiln', seed: '' }, store.get('skirmish', {}));
    const seg = (name, opts) => `<div class="seg" data-name="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(o[name]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    this.screen.innerHTML = `<div class="setup"><div class="panel"><h2>Skirmish</h2><p class="lede">One battle, one rival magus.</p>
      <div class="field"><span>Land</span>${seg('biome', [...Object.entries(BIOMES).map(([k, b]) => [k, b.name]), ['random', 'Surprise me']])}</div>
      <div class="field"><span>Size</span>${seg('size', [[40, 'Small'], [48, 'Medium'], [56, 'Large']])}</div>
      <div class="field"><span>Rival</span>${seg('ai', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name]))}</div>
      <div class="field"><span>Your banner</span>${seg('side', [[0, 'Crimson Hand (north)'], [1, 'Azure Pact (south)']])}</div>
      <div class="field"><span>Victory</span>${seg('objective', [['kiln', 'Destroy the kiln'], ['fonts', 'Hold both fonts 120s']])}</div>
      <div class="field"><label for="sk-seed">Map seed</label><input id="sk-seed" type="number" min="1" max="99999" placeholder="random" value="${esc(o.seed)}"></div>
      <div class="row2"><button class="mbtn" id="sk-back">Back</button><button class="mbtn primary" id="sk-go">Begin</button></div></div></div>`;
    this.screen.querySelectorAll('.seg').forEach(sg => sg.querySelectorAll('button').forEach(b => b.onclick = () => {
      const n = sg.dataset.name, v = b.dataset.v; o[n] = isNaN(+v) ? v : +v;
      sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    }));
    this.screen.querySelector('#sk-back').onclick = () => this.showMenu();
    this.screen.querySelector('#sk-go').onclick = () => {
      o.seed = this.screen.querySelector('#sk-seed').value;
      store.set('skirmish', o);
      const biomes = Object.keys(BIOMES);
      const seed = +o.seed || 1 + Math.floor(Math.random() * 99999);
      const biome = o.biome === 'random' ? biomes[seed % biomes.length] : o.biome;
      this.startPlay({ size: o.size, seed, biome, human: o.side, ai: { [1 - o.side]: o.ai }, objective: o.objective === 'fonts' ? { type: 'fonts', seconds: 120 } : { type: 'kiln' } });
    };
  },
  showCampaign() {
    const done = new Set(this.progress.done);
    this.screen.innerHTML = `<div class="setup"><div class="panel"><h2>The Heart of Velloran</h2><p class="lede">Three battles between two apprentices and the half-heart each of them carries. Win one to open the next.</p>
      <div class="field"><span>Play as</span><div class="seg" data-name="side"><button data-v="0" class="${this.side === 0 ? 'on' : ''}">Maelis, Crimson Hand</button><button data-v="1" class="${this.side === 1 ? 'on' : ''}">Orrin, Azure Pact</button></div></div>
      <div class="field"><span>Challenge</span><div class="seg" data-name="challenge"><button data-v="-1" class="${this.challenge === -1 ? 'on' : ''}">Story</button><button data-v="0" class="${this.challenge === 0 ? 'on' : ''}">Standard</button><button data-v="1" class="${this.challenge === 1 ? 'on' : ''}">Hard</button></div></div>
      <div class="missions">${CAMPAIGN.map((m, i) => {
        const open = i === 0 || done.has(CAMPAIGN[i - 1].id);
        return `<button class="mission" data-i="${i}" ${open ? '' : 'disabled'}><canvas width="400" height="160" data-scene="${m.scene}"></canvas><div class="in"><div class="n">Battle ${i + 1} · ${BIOMES[m.biome].name}</div><div class="t">${m.title}</div><div class="o">${m.objText}</div>${done.has(m.id) ? '<div class="done">✓ Won</div>' : open ? '' : '<div class="o">Win the previous battle to open.</div>'}</div></button>`;
      }).join('')}</div>
      ${done.has('m3') ? '<button class="mbtn" id="c-epi">Hear the ending again</button>' : ''}
      <div class="row2"><button class="mbtn" id="c-back">Back</button></div></div></div>`;
    this.screen.querySelectorAll('.mission canvas').forEach(c => paintScene(c.getContext('2d'), c.width, c.height, c.dataset.scene, 3));
    this.screen.querySelectorAll('.seg').forEach(sg => sg.querySelectorAll('button').forEach(b => b.onclick = () => {
      this[sg.dataset.name] = +b.dataset.v; sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    }));
    this.screen.querySelectorAll('.mission').forEach(b => b.onclick = () => this.playMission(+b.dataset.i));
    this.screen.querySelector('#c-back').onclick = () => this.showMenu();
    const ep = this.screen.querySelector('#c-epi'); if (ep) ep.onclick = () => this.showNarration('The Ember Throne', 'Epilogue', EPILOGUE[this.side], 'epilogue', () => this.showCampaign(), 'Return');
  },
  playMission(i) {
    const m = CAMPAIGN[i]; this.missionIdx = i;
    this.showNarration(m.title, `BATTLE ${i + 1} · ${BIOMES[m.biome].name.toUpperCase()}`, m.story[this.side], m.scene, () => this.launchMission(i), 'Begin battle');
  },
  launchMission(i) {
    const m = CAMPAIGN[i], keys = Object.keys(DIFFICULTY);
    const ai = keys[clamp(keys.indexOf(m.ai) + this.challenge, 0, keys.length - 1)];
    this.startPlay({ size: m.size, seed: m.seed, biome: m.biome, human: this.side, ai: { [1 - this.side]: ai }, objective: m.objective, aiBonus: m.aiBonus, tutorial: m.tutorial }, m);
  },
  showNarration(title, sub, lines, scene, onDone, cta) {
    this.state = 'narration';
    if (this.game) this.game = null;
    document.getElementById('hud').hidden = true;
    this.screen.innerHTML = `<div class="narr"><canvas></canvas><div class="txt"><div class="sub">${esc(sub)}</div><h2>${esc(title)}</h2>${lines.map(l => `<p>${esc(l)}</p>`).join('')}<div class="row2"><button class="mbtn primary" id="n-go">${esc(cta)}</button><button class="mbtn" id="n-back">Back</button></div></div></div>`;
    const cv = this.screen.querySelector('canvas'), ctx = cv.getContext('2d'), ps = [...this.screen.querySelectorAll('.narr p')];
    let t = 0, last = performance.now(), alive = true, shown = 0;
    const draw = (now) => {
      if (!alive) return;
      const dt = (now - last) / 1000; last = now; t += dt;
      const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintScene(ctx, w, h, scene, t);
      const want = Math.min(ps.length, Math.floor(t / 3.2) + 1);
      while (shown < want) ps[shown++].classList.add('in');
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    if (this.settings.voice && window.speechSynthesis) {
      try { speechSynthesis.cancel(); for (const l of lines) { const u = new SpeechSynthesisUtterance(l); u.rate = 0.88; u.pitch = 0.9; speechSynthesis.speak(u); } } catch (e) { /* speech unavailable */ }
    }
    const finish = (fn) => { alive = false; try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } fn(); };
    this.screen.querySelector('#n-go').onclick = () => { Sound.init(); if (shown < ps.length) { ps.forEach(p => p.classList.add('in')); shown = ps.length; t = 99; return; } finish(onDone); };
    this.screen.querySelector('#n-back').onclick = () => finish(() => this.showCampaign());
  },
  showEnd() {
    const g = this.game, me = g.human, win = g.over.winner === me;
    this.state = 'end';
    Sound.stopMusic(); Sound.play(win ? 'victory' : 'defeat');
    if (win && this.mission && !this.progress.done.includes(this.mission.id)) { this.progress.done.push(this.mission.id); store.set('progress', this.progress); }
    const S = g.stats, rows = [['Husks forged', 'forged'], ['Husks transformed', 'transformed'], ['Shrines raised', 'raised'], ['Ichor gathered', 'gathered'], ['Rites cast', 'spells'], ['Largest army', 'peak'], ['Enemies felled', 'kills'], ['Losses', 'losses']];
    const why = g.over.reason === 'fonts' ? (win ? 'You held both Ley Fonts.' : 'Your rival held both Ley Fonts.') : (win ? 'The rival Heart-Kiln is broken.' : 'Your Heart-Kiln has fallen.');
    const next = this.mission && win ? CAMPAIGN[this.missionIdx + 1] : null;
    const last = this.mission && win && !next;
    document.getElementById('hud').hidden = true;
    this.screen.innerHTML = `<div class="end ${win ? 'win' : 'lose'}"><div class="panel"><h2>${win ? 'Victory' : 'Defeat'}</h2><p class="lede" style="margin-top:8px">${why} ${fmtTime(g.time)} of battle.</p>
      <table class="st"><thead><tr><th></th><th>You</th><th>Rival</th></tr></thead><tbody>${rows.map(([l, k]) => `<tr><td>${l}</td><td>${Math.round(S[me][k])}</td><td>${Math.round(S[1 - me][k])}</td></tr>`).join('')}</tbody></table>
      <div class="row2">${next ? '<button class="mbtn primary" id="e-next">Next battle</button>' : ''}${last ? '<button class="mbtn primary" id="e-epi">The ending</button>' : ''}<button class="mbtn${win && this.mission ? '' : ' primary'}" id="e-retry">${win ? 'Play again' : 'Try again'}</button><button class="mbtn" id="e-menu">Main menu</button></div></div></div>`;
    const q = s => this.screen.querySelector(s);
    if (q('#e-next')) q('#e-next').onclick = () => this.playMission(this.missionIdx + 1);
    if (q('#e-epi')) q('#e-epi').onclick = () => this.showNarration('The Ember Throne', 'EPILOGUE', EPILOGUE[this.side], 'epilogue', () => this.showMenu(), 'Return to the menu');
    q('#e-retry').onclick = () => this.startPlay(this.lastCfg, this.mission);
    q('#e-menu').onclick = () => this.showMenu();
  },
};
App.boot();
