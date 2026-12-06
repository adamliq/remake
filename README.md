# Kilnblood: Rites of the Clay Host

A browser real-time strategy game built around a golem economy. Your only worker is also your only soldier.

Open `index.html` in a modern browser. There's no build step, no dependencies and no server. (Fonts load from Google Fonts and fall back gracefully offline.)

## The loop

1. The **Heart-Kiln** is your one production structure. It forges **Clay Husks** (20 ichor) at its glowing forge mouth.
2. Idle husks settle into **wardstones** and fill with up to 10 **ichor**, the only currency. Full wardstones pour into your reserve (cap 300) after a short delay, or you can draw early with `C`. The kiln also gives a slow trickle.
3. Four husks on an empty **plinth** become a **shrine**. Husks standing near a shrine can **transform** into the forms that shrine knows.
4. **Experience** from forging, transforming, building, casting, capturing and killing buys research: new shrines, higher forms, and rites.
5. Win by breaking the rival Heart-Kiln, or by completing the mission objective.

Every husk you transform, send to build or march away stops earning. That trade-off is the heart of the game.

## Content

- **5 shrines, 14 forms plus the Bulwark wall**, with counters (pikes vs riders and fliers, sorcery vs heavy armour, dawnlight vs undead, siege vs buildings).
- **Unit skills** (`D`): eleven instant abilities such as Lance Charge, Iron Challenge, Thornbloom, Moth-dust, Dread and Tremor, each with an ichor cost and a cooldown. Passives too: half-there Grave Shades, Bonewalkers that may rise again, Wyrm rot.
- **Relics** scattered on every map: ichor caches, mending vials, and worn relics (damage, armour, speed) that drop where their bearer falls.
- **Bestiary** (`F1`) listing every form, its numbers, skill and counters.
- **4 rites**: Mend Clay, Quickening, Ember Rain, Root Bind.
- **Terrain that matters**: forest (slow, conceals, blunts arrows), highland (+sight, +ranged damage), mire (slow for the living), rivers with bridges, crags, roads.
- **Ley Fonts** to capture for extra income. Felled shrines release four defenders. Units beside the kiln can **Unmake** back into husks.
- **5 biomes** (Verdant Vale, Drowned Fen, Ember Wastes, Rimefrost Plains, Rustscar Badlands) on procedurally generated, point-symmetric maps.
- **Campaign**: three narrated battles, playable as either apprentice, with Story, Standard and Hard challenge levels. Progress saves in the browser.
- **Skirmish** against four AI levels (Apprentice to Archmage), with kiln or font victory.
- An AI that keeps a floor of earning husks, raises shrines, takes fonts, researches toward one of four doctrines, casts rites and attacks in waves.
- Synthesised sound and a slow generative score (Web Audio). Optional read-aloud narration.
- Quality of life: auto-clearing forge mouth, rally points, forms that walk to the nearest suitable shrine, group transforms, control groups, attack-move, alert jump, minimap orders, game speed, interface scaling, touch controls.

## Controls

| Action | Input |
|---|---|
| Select / box-select | Left click / drag (double-click: all of that kind on screen) |
| Move, attack, raise shrine on a plinth | Right click |
| Attack-move · Stop · Hold | `A` · `S` · `H` |
| Forge husk (×5) | `F` (`Shift+F`) |
| Draw ichor | `C` |
| Bulwark · Unmake | `B` · `U` |
| Forms | `Q` `W` `T` `Y` … (shown on the command tablet) |
| Unit skill | `D` |
| Next idle soldier · husk | `.` · `,` |
| Bestiary | `F1` |
| Rites | `Z` `X` `V` `N` |
| Research · Objective | `R` · `E` |
| Select all soldiers | `Tab` |
| Control groups | `Ctrl+1…9`, then `1…9` (double-tap to jump) |
| Jump to alert / kiln | `Space` |
| Camera | Arrows, screen edges, middle-drag, wheel zoom, minimap |
| Pause · Menu | `P` · `Esc` |
| Touch | Tap to select, hold to order, drag to pan, pinch to zoom |

## Code map

| File | Role |
|---|---|
| `js/data.js` | Units, shrines, research, rites, biomes, campaign text |
| `js/util.js` | RNG, noise, A*, helpers |
| `js/map.js` | Symmetric map generator |
| `js/sim.js` | Simulation: economy, orders, movement, combat, fog of war |
| `js/ai.js` | Rival AI |
| `js/render.js` | Isometric renderer, effects, minimap |
| `js/scenery.js` | Painted terrain (baked per map) and buildings |
| `js/fx.js` | Spell effects, combat hits, projectiles, debris and ground decals |
| `js/sprites.js` | Unit miniatures: inked, shaded, animated, drawn in code |
| `js/audio.js` | Synthesised effects and music |
| `js/scenes.js` | Painted narration scenes |
| `js/ui.js` | Input, selection, command tablet, panels |
| `js/main.js` | Screens, campaign flow, main loop |

## Originality

Kilnblood is inspired by the golem-economy mechanics of 1990s fantasy RTS games. Its name, world, characters, units, story, art and audio are all original.
