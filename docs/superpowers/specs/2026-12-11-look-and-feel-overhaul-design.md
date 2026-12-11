# Look-and-feel overhaul: design

Date: 2026-12-11

## Intent

The game plays correctly but looks like a prototype: units are coloured
circles with a letter, the map is flat single-colour diamonds, and nothing in
the game explains how to play. Pierre wants it to be "a real good, fun and
beautiful game", in the way the classic handheld turn-based tactics games are:
readable at a glance, charming, and satisfying to act in.

The rules already work and are tested. This project changes how the game
looks, sounds and is operated. It does not change the rules.

## Goals

1. **Units** look like what they are (soldier, recon car, tank, gun) in their
   faction colour, show their state on the map, and are commanded through an
   on-map interface in the style of the genre.
2. **Map** looks like a small diorama worth looking at: depth, shading, water,
   trees, mountains, roads and buildings that read instantly.
3. **Help** is one tap away at any time: how a turn works, how to win, and
   every unit's and terrain's numbers.
4. **Feel**: actions have feedback (motion, impact, sound) so a turn is
   satisfying to play.

## Non-goals

- New rules, units, terrain types, map size or generator changes. `logic.js`,
  `ai.js`, `map.js`, `data.js` numbers and `SPEC.md` rules stay as they are.
- Full-screen battle cut-scenes, commanders/powers, campaign, music tracks.
- Online play.

## Anti-goals

- Copying another game's assets or exact screen look. All art is original and
  drawn by code. Genre conventions (HP digit, command menu, terrain box,
  damage forecast, turn banner) are fine; another game's sprites, characters,
  fonts, names or layouts are not.
- A prettier game that is harder to play on a phone. Every tap target stays at
  least 44 px, and nothing important hides behind a hover.
- Help text that can drift from the rules. Numbers in the help come from
  `data.js`, never typed twice.

## Constraints

- Front-end only. Vanilla ES modules, no build step, no dependencies, no CDN,
  no image or audio files. Everything is drawn or synthesised at run time.
- Mobile-first: phone in portrait at about 390x844 is the primary target;
  desktop is secondary. Canvas scaled by `devicePixelRatio`. Pointer events,
  tap/drag threshold, pinch zoom and safe-area insets keep working.
- The existing node tests keep passing. Saved matches from the current version
  still load (state shape is unchanged).
- Must run smoothly on a mid-range phone: static art is cached in off-screen
  canvases; the frame loop stops when the tab is hidden.

## Approaches

**A. Stay on the 2D isometric canvas and redraw everything (chosen).**
Same 64x32 diamond projection, so tap picking and its tests are untouched.
Tiles get depth and shading, features and units become drawn sprites cached
off-screen, and a continuous frame loop adds animation. No dependency.
Trade-off: no free camera rotation or real lighting; every sprite is drawn by
hand in code.

**B. Rewrite the view in three.js.** Real lighting, shadows and a rotatable
camera. Trade-offs: a vendored ~1 MB library, a full rewrite of rendering,
camera and picking, text and badges need a separate overlay layer, heavier on
phones, and the 3D by itself does not make units or the interface better;
the models would still be built by hand from primitives.

**C. 2D canvas with pre-drawn image sprite sheets.** Would look best with a
real pixel artist, but there are no assets and none can be borrowed.

Pierre left the choice of technology open ("choose the relevant
language/framework"). A is Claude's call: the three requests are about art,
interface and help, all of which A delivers without the rewrite B needs.

## Design

Everything below is Claude's proposal unless marked as Pierre's.

### 1. Map look

- **Board as a diorama.** The 12x12 board sits on a thick earth slab: the two
  front edges of the map show a soil-and-rock side face, with a soft shadow
  under it, on a background that is a vertical gradient rather than a flat
  colour.
- **Ground.** Land tops stay exactly where they are now (so picking does not
  change). Each tile gets a small deterministic colour variation (seeded by
  map seed and tile index), a light top-left edge and a darker bottom-right
  edge, and sparse grass detail on plains.
- **Water** is sunk a few pixels below land. Land tiles next to water show a
  short bank face and a foam line. The water surface has slow animated
  highlights.
- **Roads** are paved strips that join neighbours cleanly (straight, corner,
  T, cross), with a darker border and a dashed centre line.
- **Forest**: a cluster of 3-4 rounded conifers with a lit side, a dark side
  and ground shadow, slightly different per tile.
- **Mountain**: a faceted peak with lit and shaded faces and a snow cap,
  taller than today so it reads as high ground.
- **City**: an isometric block building with a lit and a shaded wall, lit
  windows, and a roof and small flag in the owner's colour (grey when
  neutral).
- **HQ**: a taller tower with a larger waving flag in the owner's colour.
- **Capture progress**: a bar over the building, plus the flag lowering as
  points drop.
- **Fog of war**: hidden tiles are darkened and desaturated; features stay
  visible, as today.
- Depth order stays `(x + y)`; tall features may overlap the tile behind.

### 2. Units on the map

- **Four original sprites**, drawn in code in a chunky, outlined, slightly
  toy-like style, each in Blue and Red:
  - Infantry: helmeted soldier with rifle.
  - Scout: small open recon car.
  - Tank: hull, tracks, turret and barrel.
  - Artillery: wheeled gun with a long raised barrel.
- **Facing.** Each sprite has a left-facing and right-facing version. Units
  face the direction they last moved; at match start they face the enemy HQ.
  Facing is view state only (not saved in game state); after a reload units
  face the enemy HQ again.
- **Idle animation**: a gentle two-frame bob for units that can still act.
- **Acted units** are drawn desaturated and darker, with no bob.
- **HP digit**: a small number plate at the unit's lower right when HP is
  below 10 (hidden at full HP, as the genre does).
- **Capturing marker**: a small flag icon on an infantry unit that has started
  a capture.
- **Selected unit**: bright outline and a pulsing ring on its tile.

### 3. Commanding units

The flow keeps the same number of taps as today for a move, and moves the
controls from the footer onto the map.

1. **Tap one of your units.** Tiles it can reach are tinted blue; enemies it
   can attack from where it stands are tinted red with the damage forecast
   over them.
2. **Tap a reachable tile.** A path arrow is drawn and the unit walks along
   it.
3. **A command menu pops up next to the unit**, with only the commands that
   apply: `Fire`, `Capture`, `Wait`, and `Cancel` (which undoes the move when
   undo is allowed, i.e. not under fog; otherwise it just closes the menu and
   the unit stays selected). The menu is HTML positioned over the canvas, kept
   inside the screen, and follows the unit if the map is panned.
   Tapping the unit itself without moving opens the same menu in place.
4. **Fire**: attackable enemies are highlighted. Tapping one shows a forecast
   box (damage dealt, counter-damage taken, both as HP) with `Attack` and
   `Back`. `Attack` resolves it. This is one more tap than today, on purpose:
   it prevents misfires on a small screen.
   Tapping a red-tinted enemy directly in step 1 opens the same forecast box.
- **Cursor**: tapping any tile puts an animated bracket cursor on it.
- **Info box** (bottom-left of the map area, above the footer): for the tile
  under the cursor, a small picture of the terrain, its name and defence as
  stars; if a visible unit is there, its sprite, name, HP, move and range.
  Replaces today's two lines of text.
- **Recruiting**: tapping your empty HQ or city opens a shop panel: one row
  per unit type with sprite, name, cost, move and range; rows you cannot
  afford are greyed. `Close` dismisses it.
- **Top bar**: faction badge, day, funds and income as chips; `?` (help),
  sound toggle, `Fit`, `Menu`.
- **Footer**: a one-line hint for the current step, and `End turn`. The
  context button row goes away.
- **End turn** asks for confirmation only if some of your units have not acted
  yet.

### 4. Feedback and feel

- **Turn banner**: "Day N - Blue" slides across the map at the start of each
  turn, in the faction colour, for about a second. It does not block input
  for longer than that.
- **Movement**: the unit travels its path with a small hop per tile.
- **Attack**: the attacker lunges toward the target (artillery recoils and a
  shell arcs over), a muzzle flash, an impact burst on the target, a short
  screen shake, and the damage number pops up. Then the counter-attack plays
  the same way. A destroyed unit goes up in a larger burst and fades.
- **Capture**: the flag drops; when the building flips, it flashes in the new
  owner's colour.
- **Recruit**: the new unit drops in with a small bounce.
- **AI turn**: uses the same animations, so the player can follow what
  happened.
- **Sound**: short synthesised effects through the Web Audio API (select,
  move, shot, explosion, capture, building taken, turn start, win, lose). No
  audio files, no music. A toggle in the top bar mutes it; the choice is
  remembered in `localStorage`. Sound starts only after the first user tap, as
  browsers require. If Web Audio is missing, the game stays silent.
- **Reduced motion**: when the system asks for reduced motion, the screen
  shake, lunge and banner slide are skipped and replaced by simple fades.

### 5. Help

- A `?` button in the top bar opens a full-screen guide at any time, including
  during the AI's turn. It never changes game state.
- Three tabs:
  - **How to play**: goal (two ways to win), the turn in four steps (select,
    move, act, end turn), capturing, income and recruiting, fog of war,
    controls (tap, drag to pan, pinch or wheel to zoom).
  - **Units**: one card per unit with its sprite, cost, move, movement class,
    range, vision, a one-line role, "strong against" and "weak against"
    derived from the damage table, special rules (only infantry captures and
    crosses mountains; artillery cannot fire after moving and is not
    countered), and the full damage table underneath.
  - **Terrain**: one row per terrain with its tile picture, move cost on foot
    and on wheels, and defence.
- All numbers are read from `data.js`. Sprites and tile pictures are the same
  drawing code as the map.
- The guide opens by itself the first time a match is started on a device
  (remembered in `localStorage`), and never automatically again.
- The start screen also gets a `How to play` button.

### 6. Start and end screens

Restyled to match: a title with a small drawn scene of the two factions'
units, the same options as today (opponent, seed, fog), and an end screen with
the winner's colour, the reason and the day count. The name stays "Iso
Tactics".

## Code structure

- `src/logic.js`, `ai.js`, `map.js`, `data.js`, `rng.js`, `iso.js`,
  `storage.js`: unchanged, except small additive helpers if needed.
- `src/render.js` is replaced by a `src/render/` folder with focused modules:
  palette, terrain, buildings, unit sprites, effects, and the scene composer
  that orders the draw calls.
- `src/main.js` is split so each file has one job: camera and pointer input,
  the game controller (selection and actions), HUD and command menu, shop,
  help, audio, animation queue.
- New pure modules that can be unit-tested without a DOM: the help content
  builder (derives unit/terrain facts and matchups from `data.js`), road
  auto-join masks, and the animation timeline (given an action and its result,
  which steps play in which order).

## Testing and verification

- `node --test` stays green; new tests cover the pure modules above.
- Browser check with Chrome at about 390x844 and at desktop size: start a
  match, open help on each tab, select, move, open the command menu, cancel,
  fire with forecast, capture, recruit, end turn, watch the AI turn, reach an
  end screen; with fog on; in hot-seat. Screenshots reviewed for each.
- Any server started for the check is stopped afterwards.

## Left to the builder

Exact colours, sprite proportions, timings, easing, sound design, wording of
the help text, and the internal file split, within what is described above.

## Decisions added after review (Claude's calls)

- **Fog and animations.** Nothing is drawn on a tile the viewer cannot see.
  During the AI turn: a move is animated only over the visible tiles of its
  path; an attack by a hidden unit shows only the impact and damage number on
  the player's unit (no lunge, flash or shell origin); hidden recruits and
  captures play nothing. The animation timeline takes the viewer's visible
  set as input and marks each step visible or not.
- **Tall art never hides a unit.** When a unit stands on the tile directly
  behind a mountain, forest, city or HQ (or behind another tall feature that
  covers it), that feature is drawn at about 45% opacity for as long as the
  unit is there. Art can therefore be as tall as looks good.
- **Fast-forward.** The animation queue is interruptible. Tapping the map
  during the AI turn fast-forwards the rest of that turn (state applied at
  once, banner and remaining effects skipped). A normal AI turn should stay
  under about 8 seconds without fast-forward: per-action timings are set to
  fit that.
- **Matchup wording in help.** From the base damage table: a unit is
  "strong against" every type it deals 7 or more to, and "vulnerable to"
  every type that deals 7 or more to it. A unit with no "strong against"
  entry (the scout) gets the line "Not a fighter: use it for speed and
  vision" instead. The threshold lives in one constant next to the help
  builder and is covered by a test.

## Attack reach shown before moving (Pierre's request, 2026-12-11)

Pierre: "a radius to indicate which unit can be attacked with a unit before a
move". How it works is Claude's proposal:

- When one of your units is selected and has not moved, the map shows two
  zones at once:
  - **blue**: tiles it can move to (as before);
  - **red**: every tile it could hit this turn, i.e. all tiles within its
    attack range of any tile it can stop on (including where it stands).
    Red is drawn as a lighter tint with a solid outline around the whole
    zone, under the blue where they overlap.
- **Enemy units inside the red zone get a crosshair marker**, so the answer
  to "who can I attack with this unit this turn?" is visible before
  committing to a move. Enemies attackable without moving keep the stronger
  red tint and damage forecast described in section 3.
- **Artillery** cannot fire after moving, so its red zone is only the ring at
  distance 2-3 from where it stands. After any unit has moved, the red zone
  shrinks to what it can hit from its new tile.
- **Enemy threat check**: tapping an enemy unit you can see shows the same
  two zones for it (where it can move and what it can hit next turn), without
  selecting it.
- **Fog**: hidden enemies are never marked; the zone itself is still drawn.
- The zone comes from a new pure function in `logic.js` (additive, no rule
  change), built on `movementRange` and the unit's range, with tests:
  direct unit, artillery, moved unit, blocked by terrain and by enemies.
- The help's "How to play" tab explains the blue and red zones.

## Added by Pierre during the build (2026-12-11)

Pierre: "add difficulty level of IA and also charac of unit before building
them to help reminder their charac". The details are Claude's proposal.

- **AI difficulty**: Easy, Normal, Hard, chosen on the start screen next to
  the opponent choice (only when playing vs AI). Stored in
  `state.options.difficulty`; a save without it plays as Normal.
  - Normal is the AI as it is today.
  - Easy plays legally but loosely: it often picks a merely good option
    instead of its best one, takes unfavourable fights, and recruits mostly
    cheap units.
  - Hard plays the same rules with no extra money or vision beyond what the AI
    already has: it weighs counter-damage and kills, focuses wounded units,
    keeps artillery out of reach, contests buildings harder and buys a
    stronger unit mix.
  - This lifts the "ai.js unchanged" non-goal. The AI must still only make
    legal moves and always finish its turn at every level (tests run a full
    AI-vs-AI match per level).
- **Unit characteristics in the recruit panel**: each row shows the sprite,
  name, cost, move, range and vision, its one-line role, and its "strong
  against" / "vulnerable to" lists, from the same source as the help. Rows
  that cannot be bought stay readable (greyed price, reason shown: not enough
  funds or unit cap reached).
