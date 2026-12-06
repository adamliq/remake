'use strict';
// ─────────────────────────────────────────────────────────────
//  KILNBLOOD — static game data
//  An original golem-economy strategy game. All names, units,
//  places and story are original to this project.
// ─────────────────────────────────────────────────────────────

const TW = 64, TH = 32;            // isometric tile size in world pixels
const SIM_DT = 1 / 30;             // fixed simulation step (seconds)

// Terrain ids
const T = { GRASS: 0, FOREST: 1, SWAMP: 2, HILL: 3, WATER: 4, BRIDGE: 5, SNOW: 6, CRAG: 7, ROAD: 8 };

const TERRAIN = [
  { name: 'Meadow',   move: 1.0,  pass: true },
  { name: 'Forest',   move: 0.6,  pass: true, cover: true, note: 'Slows marching. Hides units from distant eyes; arrows fired into it lose a quarter of their bite.' },
  { name: 'Mire',     move: 0.5,  pass: true, note: 'Sucks at the feet of the living. The dead walk it freely.' },
  { name: 'Highland', move: 0.75, pass: true, sight: 2, note: '+2 sight. Ranged attacks from the heights strike 25% harder.' },
  { name: 'Water',    move: 0,    pass: false, note: 'Impassable except to fliers.' },
  { name: 'Bridge',   move: 1.0,  pass: true },
  { name: 'Snowfield',move: 0.7,  pass: true },
  { name: 'Crag',     move: 0,    pass: false, note: 'Impassable except to fliers.' },
  { name: 'Road',     move: 1.25, pass: true, note: 'Old flagstones: quicker going.' },
];

// Biomes recolour and reweight the generator.
const BIOMES = {
  verdant: {
    name: 'Verdant Vale', sky: ['#1d3326', '#0d1912'],
    col: { 0: '#5f8a3c', 1: '#3d6b2c', 2: '#4c5a33', 3: '#8b8a5a', 4: '#2f6f8f', 5: '#8a6440', 6: '#dfe8ea', 7: '#6d6a62', 8: '#b39a6b' },
    tree: 'round', w: { forest: 0.30, swamp: 0.06, hill: 0.12, snow: 0, crag: 0.04 }, river: 'water',
  },
  mire: {
    name: 'Drowned Fen', sky: ['#1c2a2a', '#0b1414'],
    col: { 0: '#5d6e3e', 1: '#34502f', 2: '#3f4a2c', 3: '#7c7a58', 4: '#2c4a48', 5: '#7a5a3a', 6: '#d6dcd6', 7: '#5b5a50', 8: '#9a8a62' },
    tree: 'willow', w: { forest: 0.20, swamp: 0.30, hill: 0.06, snow: 0, crag: 0.02 }, river: 'water',
  },
  volcanic: {
    name: 'Ember Wastes', sky: ['#2b1210', '#120706'],
    col: { 0: '#5a4a44', 1: '#3e3330', 2: '#4a3b2e', 3: '#7a5f52', 4: '#c2401c', 5: '#4a3a30', 6: '#bdb2a8', 7: '#2a2220', 8: '#8a6f5e' },
    tree: 'dead', w: { forest: 0.12, swamp: 0.04, hill: 0.18, snow: 0, crag: 0.10 }, river: 'lava',
  },
  tundra: {
    name: 'Rimefrost Plains', sky: ['#1c2636', '#0a1018'],
    col: { 0: '#8ea09a', 1: '#3e5a50', 2: '#6c7a78', 3: '#a2a9ad', 4: '#3a6a8e', 5: '#7a644e', 6: '#e8eef2', 7: '#5c6670', 8: '#b6ad9c' },
    tree: 'pine', w: { forest: 0.20, swamp: 0.02, hill: 0.12, snow: 0.28, crag: 0.05 }, river: 'water',
  },
  badlands: {
    name: 'Rustscar Badlands', sky: ['#2e1e14', '#140c08'],
    col: { 0: '#b07a48', 1: '#6e6a34', 2: '#7a6040', 3: '#c49466', 4: '#3a6a7a', 5: '#6a4a2e', 6: '#e6dccc', 7: '#7a4a32', 8: '#d6b48a' },
    tree: 'scrub', w: { forest: 0.10, swamp: 0.03, hill: 0.24, snow: 0, crag: 0.12 }, river: 'water',
  },
};

// Tags drive counters. bonus: { tag: multiplier }
const UNITS = {
  husk: {
    name: 'Clay Husk', tier: 0, hp: 45, atk: 3, range: 1.5, cd: 1.3, speed: 1.6, armor: 0, sight: 5, cost: 20,
    tags: ['construct'], desc: 'The kiln’s first shape. Left idle it settles into a wardstone and gathers ichor. Four raise a shrine; one beside a shrine can become anything that shrine knows.',
  },
  bulwark: {
    name: 'Bulwark', tier: 0, hp: 240, atk: 0, range: 0, cd: 1, speed: 0, armor: 0.35, sight: 3, cost: 10,
    tags: ['construct', 'structure'], desc: 'A husk hardened into a wall. Does not fight. Touching bulwarks share every blow between them.',
  },
  pikeman: {
    name: 'Pikeman', skill: { id: 'brace', name: 'Brace', cost: 0, cd: 22, color: '#cfd6e6', desc: 'Lock shields: +30% armour for 8s.' }, tier: 1, hp: 115, atk: 11, range: 1.5, cd: 1.1, speed: 1.5, armor: 0.2, sight: 6, cost: 30,
    tags: ['living'], bonus: { flier: 1.6, mounted: 1.5 }, weapon: 'pike', helm: 'kettle', shield: true,
    desc: 'Steady line infantry. Long hafts punish riders and anything that swoops low.',
  },
  archer: {
    name: 'Briar Archer', skill: { id: 'nock', name: 'Quick Nock', cost: 5, cd: 20, color: '#b9ff7a', desc: 'Loose faster and run lighter for 6s.' }, tier: 1, hp: 62, atk: 9, range: 5, cd: 1.2, speed: 1.6, armor: 0, sight: 7, cost: 30,
    tags: ['living'], bonus: { flier: 1.5 }, proj: 'arrow', weapon: 'bow', hood: true, forest: true,
    desc: 'Moves through forest as if it were meadow. Good against fliers.',
  },
  knight: {
    name: 'Sunlance Knight', skill: { id: 'charge', name: 'Lance Charge', cost: 5, cd: 18, color: '#ffe27a', desc: 'Gallop for 4s; the next strike lands for more than double.' }, tier: 2, hp: 160, atk: 17, range: 1.5, cd: 1.2, speed: 2.4, armor: 0.25, sight: 6, cost: 65,
    tags: ['living', 'mounted'], bonus: { construct: 1.3 }, mount: true, weapon: 'lance',
    desc: 'Fast heavy cavalry. Runs down husks and casters. Fears pikes.',
  },
  ironclad: {
    name: 'Ironclad', skill: { id: 'challenge', name: 'Iron Challenge', cost: 5, cd: 24, color: '#ffb08a', desc: 'Enemies nearby must turn and fight the Ironclad, who gains +30% armour for 8s.' }, tier: 3, hp: 280, atk: 24, range: 1.5, cd: 1.4, speed: 1.0, armor: 0.45, sight: 5, cost: 95,
    tags: ['living', 'heavy'], weapon: 'hammer', helm: 'great', big: 1.25, mireSlow: true,
    desc: 'Plate from crown to heel. Shrugs off arrows. Founders in mire.',
  },
  mender: {
    name: 'Wildmender', skill: { id: 'bloom', name: 'Thornbloom', cost: 10, cd: 20, color: '#7dff9a', desc: 'Restore 28 health to every ally within three paces.' }, tier: 2, hp: 72, atk: 4, range: 1.5, cd: 1.2, speed: 1.6, armor: 0, sight: 6, cost: 45,
    tags: ['living'], heal: 9, healRange: 3.2, healCd: 1.4, weapon: 'staff', robe: '#4d7a3a', forest: true,
    desc: 'Knits bark over wounds. Heals the most injured ally nearby.',
  },
  moth: {
    name: 'Moth Rider', skill: { id: 'dust', name: 'Moth-dust', cost: 8, cd: 20, color: '#c9b8e0', desc: 'Shake blinding scales over nearby enemies: they strike far more slowly for 7s.' }, tier: 3, hp: 125, atk: 12, range: 1.5, cd: 0.9, speed: 2.7, armor: 0.05, sight: 9, cost: 75,
    tags: ['living', 'flier'], flier: true,
    desc: 'A rider on a great dusk-moth. Crosses water and crag. Superb scout and raider.',
  },
  bonewalker: {
    name: 'Bonewalker', rises: true, tier: 1, hp: 90, atk: 9, range: 1.5, cd: 1.2, speed: 1.15, armor: 0.15, sight: 5, cost: 22,
    tags: ['undead'], mire: true,
    desc: 'Cheap and patient. Does not slow in mire. Struck down, it may knit itself together once and stand again.',
  },
  shade: {
    name: 'Grave Shade', ethereal: true, skill: { id: 'dread', name: 'Dread', cost: 10, cd: 24, color: '#c48cff', desc: 'Living enemies nearby break and flee for 4s. Constructs and the dead do not fear.' }, tier: 2, hp: 70, atk: 13, range: 1.5, cd: 1.0, speed: 2.2, armor: 0, sight: 6, cost: 50,
    tags: ['undead'], pierce: true, drain: 0.5, mire: true,
    desc: 'Half-there: ordinary weapons do it only half harm; sorcery and dawnlight bite in full. Its touch passes through armour and drinks back half the harm it does.',
  },
  wyrm: {
    name: 'Carrion Wyrm', poison: true, tier: 3, hp: 250, atk: 20, range: 2.8, cd: 1.7, speed: 1.7, armor: 0.2, sight: 7, cost: 115,
    tags: ['undead', 'flier', 'heavy'], flier: true, proj: 'bile', splash: 1.2,
    desc: 'A winged corpse-serpent that spits rot across a small area. The rot keeps eating at the living for 4s.',
  },
  runeseer: {
    name: 'Runeseer', skill: { id: 'ward', name: 'Glyph Ward', cost: 10, cd: 24, color: '#7ad0ff', desc: 'Allies within three paces gain +30% armour for 8s.' }, tier: 1, hp: 52, atk: 13, range: 6, cd: 1.8, speed: 1.3, armor: 0, sight: 7, cost: 35,
    tags: ['living'], magic: true, bonus: { heavy: 1.5, structure: 1.2 }, proj: 'orb', weapon: 'orb', robe: '#2f4f8a',
    desc: 'Long-ranged sorcery that ignores half of any armour. Breaks heavy units.',
  },
  mudwright: {
    name: 'Mudwright', tier: 2, hp: 125, atk: 30, range: 6.5, cd: 3.0, speed: 1.0, armor: 0.1, sight: 6, cost: 60,
    tags: ['living'], bonus: { building: 2.5, structure: 2.0 }, proj: 'boulder', splash: 0.9, weapon: 'sling', big: 1.1,
    desc: 'Hurls fired clay. Slow, but cracks shrines, kilns and walls.',
  },
  colossus: {
    name: 'Basalt Colossus', skill: { id: 'tremor', name: 'Tremor', cost: 10, cd: 20, color: '#ff9a4a', desc: 'Stamp the ground: 22 damage to nearby ground enemies, who cannot move for 2.5s.' }, tier: 3, hp: 500, atk: 32, range: 1.6, cd: 2.0, speed: 0.8, armor: 0.4, sight: 5, cost: 135,
    tags: ['construct', 'heavy'], hillRegen: 6, big: 1.7,
    desc: 'A walking cliff. Mends itself while it stands on highland.',
  },
  lantern: {
    name: 'Lantern Bearer', holy: true, skill: { id: 'flare', name: 'Dawnflare', cost: 8, cd: 22, color: '#fff2a8', desc: 'A burst of dawnlight: allies nearby regain 18 health, undead nearby take 30 damage.' }, tier: 1, hp: 82, atk: 8, range: 1.5, cd: 1.1, speed: 1.5, armor: 0.1, sight: 7, cost: 35,
    tags: ['living'], bonus: { undead: 2.0 }, heal: 5, healRange: 2.6, healCd: 1.6, weapon: 'lantern', robe: '#c9b27a',
    desc: 'Dawnlight that soothes allies and scalds the dead.',
  },
  seraph: {
    name: 'Dawn Seraph', holy: true, skill: { id: 'radiance', name: 'Radiance', cost: 10, cd: 24, color: '#fff2a8', desc: 'Cleanse fear, binding, blindness and rot from nearby allies and quicken them for 5s.' }, tier: 3, hp: 155, atk: 18, range: 4.5, cd: 1.4, speed: 2.0, armor: 0.1, sight: 8, cost: 105,
    tags: ['living', 'flier'], flier: true, bonus: { undead: 1.5 }, proj: 'ray',
    desc: 'A winged herald who strikes with lances of light.',
  },
};

// Relics lie on the field. Any soldier that walks over one takes it; a carried relic drops where its bearer falls.
const RELICS = {
  cache:  { name: 'Ichor Cache',  color: '#ff5a6e', carry: false, desc: '+40 ichor to whoever opens it.' },
  vial:   { name: 'Mending Vial', color: '#7dff9a', carry: false, desc: 'Restores the finder to full health.' },
  storm:  { name: 'Stormbands',   color: '#7ad0ff', carry: true,  desc: 'Bearer deals 35% more damage.' },
  plate:  { name: 'Wardplate',    color: '#e6dcc0', carry: true,  desc: 'Bearer gains 20% armour.' },
  stride: { name: 'Stridegreaves',color: '#ffe27a', carry: true,  desc: 'Bearer moves a quarter faster.' },
};

const SHRINES = {
  ironhall: { name: 'Iron Hall',       forms: ['pikeman', 'archer', 'knight', 'ironclad'], hue: '#9aa3ad', glow: '#ffd08a', desc: 'Drill-yard and armoury. Soldiers of every weight.' },
  grove:    { name: 'Thornwood Grove', forms: ['archer', 'mender', 'moth'],                 hue: '#4f8a3a', glow: '#b9ff7a', desc: 'Living wood. Archers, healers, and the moth riders.' },
  barrow:   { name: 'Barrow Mound',    forms: ['bonewalker', 'shade', 'wyrm'],              hue: '#6b5a7a', glow: '#c48cff', desc: 'An opened grave. Cheap, relentless dead.' },
  glyph:    { name: 'Glyph Circle',    forms: ['runeseer', 'mudwright', 'colossus'],        hue: '#5a6f8a', glow: '#7ad0ff', desc: 'Standing stones that hum. Sorcery and siege.' },
  chapel:   { name: 'Chapel of Dawn',  forms: ['lantern', 'knight', 'seraph'],              hue: '#d9cfb4', glow: '#fff2a8', desc: 'A bell that rings at first light. Healing, horse and wing.' },
};

const SPELLS = {
  mend:  { name: 'Mend Clay',   cost: 25, cd: 10, radius: 2.6, key: 'Z', color: '#7dff9a', desc: 'Restore 45 health to your units in the circle.' },
  haste: { name: 'Quickening',  cost: 20, cd: 12, radius: 2.6, key: 'X', color: '#ffe27a', desc: 'Your units in the circle move half again as fast and strike quicker for 12s.' },
  ember: { name: 'Ember Rain',  cost: 40, cd: 14, radius: 1.9, key: 'V', color: '#ff6a3a', desc: 'After a breath, fire falls: 48 damage to enemies in the circle (half to buildings).' },
  bind:  { name: 'Root Bind',   cost: 30, cd: 16, radius: 2.1, key: 'N', color: '#b98cff', desc: 'Enemies in the circle cannot move for 6s. They can still strike.' },
};

// Research. Experience is spent here. known at start: shrine ironhall, grove; units husk, bulwark, pikeman, archer.
const RESEARCH = [
  { id: 'shrine:barrow', name: 'Barrow Mound',   xp: 30, group: 'Shrines', desc: 'Learn to raise the Barrow Mound. Unlocks Bonewalkers.' },
  { id: 'shrine:glyph',  name: 'Glyph Circle',   xp: 35, group: 'Shrines', desc: 'Learn to raise the Glyph Circle. Unlocks Runeseers.' },
  { id: 'shrine:chapel', name: 'Chapel of Dawn', xp: 35, group: 'Shrines', desc: 'Learn to raise the Chapel of Dawn. Unlocks Lantern Bearers.' },
  { id: 'unit:knight',   name: 'Sunlance Knight', xp: 30, group: 'Forms', req: [] },
  { id: 'unit:mender',   name: 'Wildmender',      xp: 20, group: 'Forms', req: [] },
  { id: 'unit:shade',    name: 'Grave Shade',     xp: 25, group: 'Forms', req: ['shrine:barrow'] },
  { id: 'unit:mudwright',name: 'Mudwright',       xp: 30, group: 'Forms', req: ['shrine:glyph'] },
  { id: 'unit:ironclad', name: 'Ironclad',        xp: 45, group: 'Forms', req: ['unit:knight'] },
  { id: 'unit:moth',     name: 'Moth Rider',      xp: 40, group: 'Forms', req: ['unit:mender'] },
  { id: 'unit:wyrm',     name: 'Carrion Wyrm',    xp: 60, group: 'Forms', req: ['unit:shade'] },
  { id: 'unit:colossus', name: 'Basalt Colossus', xp: 60, group: 'Forms', req: ['unit:mudwright'] },
  { id: 'unit:seraph',   name: 'Dawn Seraph',     xp: 55, group: 'Forms', req: ['shrine:chapel', 'unit:knight'] },
  { id: 'spell:mend',    name: 'Mend Clay',       xp: 15, group: 'Rites' },
  { id: 'spell:haste',   name: 'Quickening',      xp: 15, group: 'Rites' },
  { id: 'spell:ember',   name: 'Ember Rain',      xp: 30, group: 'Rites', req: ['spell:mend'] },
  { id: 'spell:bind',    name: 'Root Bind',       xp: 25, group: 'Rites', req: ['spell:haste'] },
];
const START_KNOWN = ['shrine:ironhall', 'shrine:grove', 'unit:husk', 'unit:bulwark', 'unit:pikeman', 'unit:archer',
  'unit:bonewalker', 'unit:runeseer', 'unit:lantern'];
// Tier-1 forms of locked shrines are "known" but only usable once that shrine can be raised (or is captured).

const ECON = {
  reserveCap: 300, kilnTrickle: 0.5, huskCap: 10, chargeRate: 0.55, settleDelay: 2.5, autoTransferDelay: 4,
  shrineCost: 25, transformTime: 2.6, raiseTime: 2.2, fontRate: 0.45, startIchor: 120, startHusks: 4,
};
const XPGAIN = { forge: 2, transform: 4, raise: 12, spell: 3, destroyBuilding: 20, capture: 8 };

const PLAYER_COLORS = [
  { name: 'Crimson Hand', main: '#d23a3a', dark: '#7a1622', light: '#ff8a7a' },
  { name: 'Azure Pact',   main: '#3a7ad2', dark: '#16367a', light: '#8ac4ff' },
];

const DIFFICULTY = {
  easy:     { name: 'Apprentice', think: 2.0, income: 0.75, huskBase: 5, attackBase: 200, attackGrow: 70,  firstAttack: 330, spells: false },
  normal:   { name: 'Adept',      think: 1.2, income: 1.0,  huskBase: 6, attackBase: 230, attackGrow: 110, firstAttack: 230, spells: true },
  hard:     { name: 'Magister',   think: 0.8, income: 1.15, huskBase: 7, attackBase: 270, attackGrow: 130, firstAttack: 170, spells: true },
  archmage: { name: 'Archmage',   think: 0.5, income: 1.35, huskBase: 8, attackBase: 300, attackGrow: 150, firstAttack: 140, spells: true },
};

// ── Campaign ──────────────────────────────────────────────────
const CAMPAIGN = [
  {
    id: 'm1', title: 'The Waking Clay', biome: 'verdant', size: 40, seed: 1101, ai: 'easy', tutorial: true,
    objective: { type: 'kiln' },
    objText: 'Destroy the rival Heart-Kiln. Keep your own kiln standing.',
    scene: 'kiln',
    story: {
      0: [
        'When the archmage Velloran died, his heart did not stop. It went on beating inside a kiln of black iron, and the kiln went on making things.',
        'You are Maelis of the Crimson Hand, his elder apprentice. You carried half the heart out of the burning tower in a lantern of your own blood.',
        'Your brother Orrin carried the other half west, across the Vale. Tonight both halves are warm. Tonight the clay wakes.',
        'Teach it to stand. Teach it to gather. Then go and take back what is yours.',
      ],
      1: [
        'When the archmage Velloran died, his heart did not stop. It went on beating inside a kiln of black iron, and the kiln went on making things.',
        'You are Orrin of the Azure Pact, his younger apprentice. Your sister fled the burning tower with half the heart and the master’s blessing besides.',
        'You were left the half that was cracked. It beats all the same, and it is hungry.',
        'Wake the clay. Show the Vale which of Velloran’s children learned his lessons.',
      ],
    },
  },
  {
    id: 'm2', title: 'The Drowned Fen', biome: 'mire', size: 48, seed: 2207, ai: 'normal',
    objective: { type: 'fonts', seconds: 90 },
    objText: 'Hold both Ley Fonts at once for 90 seconds, or destroy the rival Heart-Kiln.',
    scene: 'fen',
    story: {
      0: [
        'The first battle ended in smoke and nothing else. Your brother’s kiln was carried off on a cart before the walls fell.',
        'He has gone to ground in the Drowned Fen, where two ley fonts bubble up through the peat like slow silver.',
        'Whoever drinks from both fonts at once will hear the old heart speak plainly.',
        'Wade in. Hold the fonts. Listen.',
      ],
      1: [
        'Your sister’s soldiers burned your camp in the Vale, but the heart came with you, wrapped in wet sacking and singing.',
        'In the Drowned Fen the ley fonts rise. The dead there remember being useful.',
        'If you hold both fonts the heart will tell you what Velloran truly wanted, and then she will have nothing left to say.',
        'Dig. Raise the barrows. Hold the water.',
      ],
    },
  },
  {
    id: 'm3', title: 'The Ember Throne', biome: 'volcanic', size: 52, seed: 3313, ai: 'hard', aiBonus: true,
    objective: { type: 'kiln' },
    objText: 'Destroy the rival Heart-Kiln. Your rival begins with a stronger host.',
    scene: 'throne',
    story: {
      0: [
        'The fonts spoke. Velloran never meant the heart for either of you. He meant it to be rejoined, and he meant the one who rejoined it to sit the Ember Throne.',
        'Your brother heard the same words and went first. His host waits on the black glass slopes with the heat at its back.',
        'There is no third battle after this one. There is one kiln at the end of it, and one heart beating inside.',
        'Climb.',
      ],
      1: [
        'The fonts spoke, and now you know: the heart wants to be whole, and whoever makes it whole will sit the Ember Throne.',
        'You reached the mountain first. Your sister follows with every husk the Crimson Hand can fire.',
        'Let her climb into the ash. You have had time to dig in.',
        'Hold the throne. End this.',
      ],
    },
  },
];
const EPILOGUE = {
  0: ['The two halves of the heart touched in the ash and became one sound.', 'Maelis sat the Ember Throne. The kiln beneath it still beats, slower now, like something that has finally been heard.', 'Somewhere in the Vale the clay lies down to sleep.'],
  1: ['The two halves of the heart touched in the ash and became one sound.', 'Orrin sat the Ember Throne, and the cracked half healed in the heat.', 'Somewhere in the Fen the dead lie down again, grateful.'],
};

const HINTS_M1 = [
  { id: 'forge', text: 'Your <b>Heart-Kiln</b> makes Clay Husks. Click the kiln, then press <kbd>F</kbd> (Forge Husk). New husks step off the forge mouth on their own.', done: (g, p) => g.stats[p].forged >= 1 },
  { id: 'settle', text: 'Leave husks <b>idle</b>. After a moment they settle into <b>wardstones</b> and fill with ichor (the pips above them). Full ones pour into your reserve on their own; press <kbd>C</kbd> to draw early.', done: (g, p) => g.stats[p].gathered >= 10 },
  { id: 'transform', text: 'Select a husk and pick a form in the command card. It walks to your <b>Iron Hall</b> and changes. Every husk you transform stops earning, so forge replacements.', done: (g, p) => g.stats[p].transformed >= 1 },
  { id: 'raise', text: 'Select <b>four husks</b> and right-click an empty stone <b>plinth</b> to raise a new shrine. Try a Thornwood Grove.', done: (g, p) => g.stats[p].raised >= 1 },
  { id: 'research', text: 'Everything you do earns <b>experience</b>. Press <kbd>R</kbd> to spend it on new forms and rites.', done: (g, p) => g.players[p].researched >= 1 },
  { id: 'attack', text: 'Gather an army and <b>attack-move</b> (<kbd>A</kbd>, then click) toward the rival kiln in the far corner. Press <kbd>E</kbd> to re-read your objective.', done: () => false },
];
