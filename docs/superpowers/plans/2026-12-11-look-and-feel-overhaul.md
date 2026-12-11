# Look-and-Feel Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Iso Tactics drawn unit sprites, a diorama map, an on-map command interface with attack-reach zones, action feedback with sound, and an in-game guide, without changing the rules.

**Architecture:** Rules stay in pure modules; three new pure modules (attack reach, help content, animation timeline, road masks) are unit-tested. `src/render.js` becomes `src/render/*` (canvas drawing only, cached sprites). `src/main.js` is split into `src/ui/*` (camera/input, HUD, menus, help, audio, animation runner) with `main.js` as the controller.

**Tech Stack:** Vanilla ES modules, Canvas 2D, Web Audio, `node:test` on Node 26. No dependencies, no build, no asset files.

**Spec:** `docs/superpowers/specs/2026-12-11-look-and-feel-overhaul-design.md`

## Global Constraints

- No dependencies, no CDN, no build step, no image or audio files.
- Rules unchanged: `ai.js`, `map.js`, `data.js`, `rng.js`, `iso.js` untouched; `logic.js` and `storage.js` additive only. Saved state shape unchanged (key `iso-tactics.save.v1`).
- Projection unchanged: `TILE_W = 64`, `TILE_H = 32`; land tile tops stay where they are (picking unchanged).
- Phone portrait ~390x844 first. Tap targets >= 44 px. Canvas scaled by `devicePixelRatio` (max 3).
- All art original, drawn by code. Game name stays "Iso Tactics".
- Help numbers read from `data.js`; matchup threshold is 7.
- Nothing is drawn or animated on a tile the viewer cannot see under fog.
- `prefers-reduced-motion`: no shake, lunge or banner slide.
- Frame loop stops when the tab is hidden; a normal AI turn stays under ~8 s.
- `node --test` green after every task. No git commits unless Pierre asks.

## Review Focus

1. Double tap on `Attack`/`Wait`/shop row, or a tap while an animation runs: the action must apply once and never throw.
2. Starting a new match, or reloading, while an animation or the AI turn is in flight: no stale state is applied (epoch check); a reload during the AI turn resumes the AI.
3. `localStorage` missing or throwing: prefs (sound, guide-seen) fall back to defaults and the game still runs.
4. Rotating or resizing with the command menu, forecast or shop open: panel stays fully on screen and attached to its tile.
5. Attack reach for a unit that cannot move at all (boxed in), has moved, or is done: zone is correct (own-tile range / post-move range / empty), no crash.

Tests for 3 and 5 are in Tasks 1 and 2; a kill in the timeline (target missing from the after-state) is in Task 3; 1, 2 and 4 are in the Task 10 browser checklist.

---

### Task 1: Attack reach (pure)

**Files:** Modify `src/logic.js`; Test `tests/reach.test.js`

**Interfaces — Produces:**
`attackReach(state, unit) -> Set<tileIndex>`: every tile the unit could hit this turn. Done unit: empty. Moved unit or indirect unit: tiles at Manhattan distance `minRange..maxRange` from its own tile. Otherwise: union of that ring around every tile in `movementRange(state, unit).stops`. In-bounds only; includes tiles holding allies or nothing (it is a zone, not a target list).

- [ ] Write tests: (a) infantry on open plains at (5,5): contains (5,1) (3 moves + 1), not (5,0); (b) artillery at (5,5): contains (5,3),(5,2),(7,5), not (5,4), not (5,1), not (5,5); (c) tank with `moved:true` at (5,5): exactly the 4 neighbours; (d) `done:true`: size 0; (e) infantry boxed in by 4 enemy units: exactly its 4 neighbours; (f) tank next to a mountain wall cannot reach behind it beyond range 1 of its stops; (g) corner unit at (0,0): no out-of-range indexes (all 0..143).
- [ ] Run `node --test tests/reach.test.js` — fails (not exported).
- [ ] Implement `attackReach`.
- [ ] Run `node --test` — all pass.

### Task 2: Help content and prefs (pure)

**Files:** Create `src/help-content.js`; Modify `src/storage.js`; Test `tests/help.test.js`, `tests/prefs.test.js`

**Interfaces — Produces:**
- `STRONG_THRESHOLD = 7`
- `unitFacts() -> [{ type, name, cost, move, cls, range: '1'|'2-3', vision, role, strong: string[], vulnerable: string[], notes: string[] }]` in `UNIT_TYPES` order; `strong`/`vulnerable` hold unit display names; `role` is fixed copy per unit except: a unit with empty `strong` gets role `'Not a fighter: use it for speed and vision'`.
- `terrainFacts() -> [{ type, name, foot: number|null, wheeled: number|null, defense }]` (null = impassable), order road, plains, forest, mountain, water, city, hq.
- `damageTable() -> { types: string[], rows: [{ name, values: number[] }] }`
- `howToPlay() -> [{ title, lines: string[] }]` sections: Goal, Your turn, Zones (blue = move, red = attack reach, crosshair = attackable this turn), Capturing, Income and recruiting, Fog of war, Controls. Numbers interpolated from `data.js` (`CAPTURE_POINTS`, `INCOME_PER_BUILDING`, `UNIT_CAP`).
- `getPref(key, fallback)`, `setPref(key, value)` in `storage.js` (JSON under `iso-tactics.pref.<key>`, try/catch, returns fallback on any failure).

- [ ] Tests: tank `strong` = Infantry, Scout, Artillery; scout `strong` empty and role is the fixed line; infantry `vulnerable` = Tank, Artillery; every fact's cost/move equals `UNITS[type]`; mountain `wheeled === null`, water both null; `howToPlay()` text contains `String(CAPTURE_POINTS)` and `String(INCOME_PER_BUILDING)`; `getPref('x', 5)` returns 5 when `globalThis.localStorage` is undefined and when its `getItem` throws; `setPref` does not throw then.
- [ ] Run — fail. Implement. Run `node --test` — pass.

### Task 3: Road masks and animation timeline (pure)

**Files:** Create `src/roads.js`, `src/timeline.js`; Test `tests/roads.test.js`, `tests/timeline.test.js`

**Interfaces — Produces:**
- `roadMask(tiles, x, y) -> number` bit 1 = (x+1,y), 2 = (x-1,y), 4 = (x,y+1), 8 = (x,y-1); a neighbour counts if it is road, city or hq and in bounds. For a city/hq tile only road neighbours count.
- `actionSteps(before, action, path, visible) -> Step[]` where `visible` is `Set|null` (null = all) and `path` is tile indexes for a move (else null). Steps, each with `seen: boolean`:
  - move: `{ kind:'move', unitId, path, seen }` — `path` trimmed to the longest run touching visible tiles; `seen` false if no tile visible and the unit is not the viewer's (viewer = owner whose `visible` it is; pass `viewer` as 5th arg, default 0).
  - attack: `{ kind:'strike', from:{x,y}, to:{x,y}, indirect, damage, kills, attackerSeen, seen }` then, if `counter > 0`, a second strike with roles swapped; damage/counter from `previewAttack(before, ...)`; `kills` = target hp - damage <= 0. `seen` = target tile visible; `attackerSeen` = attacker tile visible.
  - capture: `{ kind:'capture', x, y, flips, owner, seen }`.
  - recruit: `{ kind:'spawn', x, y, seen }`.
  - wait: `[]`. endTurn: `[{ kind:'banner', player, day, seen:true }]` for the next player (day incremented when next player is 0).

- [ ] Tests: masks for straight, corner, T, cross, map edge, city-next-to-city = 0; attack with counter gives 2 strikes with swapped from/to; lethal attack gives 1 strike with `kills:true`; artillery strike `indirect:true`, no counter; with `visible` excluding the attacker tile, `attackerSeen:false, seen:true`; hidden enemy move → `seen:false`; endTurn from player 1 on day 3 → banner `{player:0, day:4}`.
- [ ] Run — fail. Implement. Run `node --test` — pass.

### Task 4: Map rendering

**Files:** Create `src/render/palette.js`, `src/render/terrain.js`, `src/render/buildings.js`

**Interfaces — Produces:**
- `palette.js`: `FACTION = ['#2f6fed','#e0453a']`, `FACTION_DARK`, `FACTION_LIGHT`, `FACTION_NAME = ['Blue','Red']`, `NEUTRAL`, `shade(hex, amount)`, `hash2(seed, i) -> 0..1`.
- `terrain.js`: `drawBackdrop(ctx, w, h)`, `drawSlab(ctx)` (earth sides on the two front map edges + shadow), `drawGround(ctx, state, x, y, cx, cy, time)` (tile top, variation, water sunk 5 px with banks/foam, roads via `roadMask`), `drawFeature(ctx, state, x, y, cx, cy, alpha)` (forest, mountain), `terrainIcon(type, size) -> HTMLCanvasElement` (for info box and help).
- `buildings.js`: `drawBuilding(ctx, b, cx, cy, time, alpha)` (city block / HQ tower, owner roof + waving flag, flag lowers and bar shows when `capture < CAPTURE_POINTS`).

- [ ] Implement per spec section 1. Static per-tile art may be cached per `state.seed` in an off-screen canvas keyed by tile; water and flags animate from `time` (ms).
- [ ] Verified visually in Task 6 (first runnable point).

### Task 5: Unit sprites, effects, scene

**Files:** Create `src/render/units.js`, `src/render/effects.js`, `src/render/scene.js`; Delete `src/render.js`

**Interfaces — Produces:**
- `units.js`: `drawUnit(ctx, u, cx, cy, { facing: 1|-1, time, selected, done, capturing, alpha, hop })`, `unitIcon(type, owner, size) -> HTMLCanvasElement`. Sprites cached per (type, owner, facing, done). HP plate when `hp < MAX_HP`.
- `effects.js`: `drawEffect(ctx, e, now)` for kinds `flash`, `burst`, `boom`, `text`, `shell`, `ring`, `dust`; each effect `{ kind, x, y, t0, dur, ... }` in grid coordinates.
- `scene.js`: `render(ctx, view)` with `view = { state, cam, dpr, width, height, time, viewer, visible, selectedId, moveZone: Set|null, reachZone: Set|null, targets: Map<idx,{damage,counter}>, marks: Set<idx>, cursor, pathPreview: idx[]|null, facing: Map<id,1|-1>, overrides: Map<id,{x,y,hop,alpha,dx,dy}>, hiddenIds: Set, effects, shake:{x,y} }`.
  Draw order: backdrop, slab, ground pass in (x+y) order with zones (red tint + outline of whole zone under blue), cursor brackets, path arrow; standing pass with feature fade at 45% when a visible unit stands on the tile at (x-1,y-1), (x-1,y) or (x,y-1) relative to the feature's tile... i.e. any tile directly behind it; units; crosshair on `marks`; forecast labels on `targets`; effects last.

- [ ] Implement per spec sections 2, 3 (zones, cursor, markers) and the review decisions.
- [ ] Verified visually in Task 6.

### Task 6: Shell, camera, HUD

**Files:** Modify `index.html`, `style.css`, `src/main.js`; Create `src/ui/camera.js`, `src/ui/hud.js`

**Interfaces — Produces:**
- `camera.js`: `createCamera(canvas, stage, { onTap(vx,vy), onChange() }) -> { cam, viewW, viewH, dpr, fit(), start(hasState), ensureVisible(x,y), tileToView(x,y) -> {x,y}, resize() }` — moves today's camera and pointer code unchanged in behaviour.
- `hud.js`: `updateTopBar({ player, aiTurn, day, funds, income })`, `setHint(text)`, `showInfo({ terrain, building, unit } | null)`, `setEndTurn({ enabled })`.
- Markup: top bar chips, `#btn-help`, `#btn-sound`, `#info-box` over the stage bottom-left, footer = hint + End turn, containers `#cmd-menu`, `#forecast`, `#shop`, `#banner`, `#overlay-help`, `#overlay-confirm`.

- [ ] Implement; `main.js` renders through `scene.render` in a continuous `requestAnimationFrame` loop paused on `visibilitychange` hidden.
- [ ] Run `npm start`, open at 390x844: map, buildings and units render; pan, pinch/wheel zoom, Fit work. Screenshot and review. Stop the server.

### Task 7: Command flow

**Files:** Modify `src/main.js`; Create `src/ui/menu.js`, `src/ui/shop.js`

**Interfaces — Produces:**
- `menu.js`: `showCommands(anchorView, items: [{ id, label, primary? }], onPick)`, `showForecast(anchorView, { attacker, target, damage, counter }, onAttack, onBack)`, `hideMenus()`, `repositionMenus(anchorView)`; panels clamped to the stage rectangle.
- `shop.js`: `showShop({ funds, rows: [{ type, name, cost, move, range, affordable, icon }] }, onBuy, onClose)`, `hideShop()`.
- Controller states: `idle`, `selected` (move zone + reach zone + marks + direct targets), `moved` (command menu), `firing` (targets), `forecast`, `shop`, `inspect` (enemy threat zones), `busy`.

- [ ] Implement spec section 3 and the attack-reach section: select → zones; tap reachable tile → move (animated) → command menu (`Fire` only when `attackTargets` non-empty, `Capture` when `canCapture`, `Wait`, `Cancel`); tap own selected unit → menu in place; tap red-tinted enemy → forecast; tap visible enemy when idle → inspect zones; End turn confirm when a unit of the current player is not done.
- [ ] Every action handler guards on `busy` and re-validates against current state (Review Focus 1).
- [ ] Browser check at 390x844: move, cancel (undo), fire with forecast, capture, recruit, inspect enemy. Stop the server.

### Task 8: Animation runner, feedback, AI turn

**Files:** Create `src/ui/anim.js`; Modify `src/main.js`, `src/render/effects.js`

**Interfaces — Consumes:** `actionSteps` (Task 3). **Produces:** `createRunner({ view, sound, reducedMotion }) -> { play(steps) -> Promise, skip(), busy }`; `play` resolves early when `skip()` is called. Durations: move 80 ms/tile, strike 420 ms, kill +250 ms, capture 350 ms, spawn 250 ms, banner 1000 ms.

- [ ] Implement: hop movement, lunge/recoil + shell arc, flash, burst, shake, damage text, boom on kill, capture flash, spawn bounce, turn banner (`#banner`). Unseen steps play nothing; a strike with `attackerSeen:false` plays only impact + number.
- [ ] AI turn plays each action through the runner; a tap on the map during the AI turn calls `skip()` and applies remaining actions immediately. Epoch check after every await (Review Focus 2). On load with `current === 1` in AI mode, the AI resumes.
- [ ] Browser check: watch a full AI turn, fast-forward one, start a new match mid-AI-turn. Stop the server.

### Task 9: Sound

**Files:** Create `src/ui/audio.js`; Modify `src/main.js`

**Interfaces — Produces:** `createSound() -> { play(name), setMuted(bool), muted }`, names: `select, move, menu, shot, cannon, boom, capture, taken, turn, win, lose, deny`. Lazy `AudioContext` on first pointer event; silent no-op when unavailable; mute stored with `setPref('muted', bool)`.

- [ ] Implement with oscillators and noise bursts; wire to controller, runner and `#btn-sound`.

### Task 10: Help, start/end screens, docs, verification

**Files:** Create `src/ui/help.js`; Modify `index.html`, `style.css`, `src/main.js`, `SPEC.md`

**Interfaces — Consumes:** `unitFacts`, `terrainFacts`, `damageTable`, `howToPlay`, `unitIcon`, `terrainIcon`, `getPref/setPref`. **Produces:** `openHelp(tab = 'play')`, `closeHelp()`.

- [ ] Implement the three-tab guide (spec section 5); auto-open once on first new match (`getPref('guideSeen', false)`); `How to play` button on the start screen; restyle start and end screens (spec section 6).
- [ ] Update `SPEC.md`: interface section (command flow, zones, help, sound, fast-forward); rules text untouched.
- [ ] `node --test` — report output.
- [ ] Browser checklist at 390x844 and ~1280x800, screenshots reviewed: help tabs; select/move/menu/cancel; fire + forecast; capture to flip; recruit; end-turn confirm; AI turn; fog match; hot-seat pass screen; end screen; double-tap on Attack; rotate/resize with menu open; reload mid-match.
- [ ] Stop every server started.

### Task 11 (added): AI difficulty

**Files:** Modify `src/ai.js`, `src/logic.js` (`createGame` accepts `difficulty`), `index.html`, `src/main.js`; Test `tests/ai.test.js`

**Interfaces — Produces:** `createGame({ seed, mode, fog, difficulty = 'normal' })` stores `options.difficulty`; `aiNextAction(state, rnd = Math.random)` reads `state.options.difficulty ?? 'normal'` (`'easy' | 'normal' | 'hard'`); `DIFFICULTIES = ['easy','normal','hard']` exported from `ai.js`.

- [ ] Tests: for each level, a full AI-vs-AI match with a seeded `rnd` ends or reaches the turn cap with only legal actions; a state with no `options.difficulty` behaves as normal (same action as explicit `'normal'`); hard beats easy in a majority of 6 seeded matches (sides swapped).
- [ ] Implement; add the Easy/Normal/Hard segmented control on the start screen, hidden for hot-seat.

### Task 7 addendum: shop rows

Shop rows carry `vision, role, strong, vulnerable` from `unitFacts()` and a `reason` (`'funds' | 'cap' | null`).
