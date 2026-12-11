# Prompt: 2D isometric turn-based strategy game (front-end only)

Build a small 2D isometric, turn-based strategy game in the folder
`C:\Users\Pierre\workspaces\perso\fable-test` (currently empty).
Inspired by Advance Wars and Polytopia, but much smaller.

## Goal

A front-end-only game with no backend. Mobile-first and responsive: the
primary target is a phone in portrait (about 390x844). Desktop is secondary.

## Scope (fixed, do not expand)

- **Map:** 12x12 isometric grid, generated with a seeded RNG so a match is
  reproducible. Terrain types: plains, forest, mountain, water (impassable),
  road. Each terrain has a movement cost and a defense bonus.
- **Factions:** two (Blue and Red). Each has an HQ. Capturing the enemy HQ or
  eliminating all enemy units wins.
- **Units:** four types.
  - Infantry: short move, fights anywhere.
  - Scout: fast, weak.
  - Tank: strong, slow.
  - Artillery: ranged, minimum range 2, cannot move and fire in the same turn.
- **Turn structure:** move, attack, end turn. Each unit acts once per turn.
  Income comes from owned cities.
- **Opponents:** single-player vs a simple heuristic AI, and hot-seat (two
  players, one device). The player chooses at the start.
- **Fog of war:** optional. Build it last, and skip it if time runs short.
  Say so in the final message if you cut it.
- **Saves:** localStorage so a match survives a page refresh. The app must
  still work if localStorage is unavailable or throws (use try/catch).

## Architecture

- Keep all game rules in pure ES modules with no DOM access (for example
  `logic.js`). Rendering and input go in a separate file (for example
  `render.js` or an inline script in `index.html`).
- Write the rules and their tests first. Use `node:test` with `node --test`,
  on Node 26 (already installed).
- No frameworks, no build step, no CDN dependencies. Vanilla JS, Canvas.

## Tests to include

- Screen <-> grid round trip, including tile edges and corners. Diamond
  picking is where taps usually go wrong.
- Movement range via Dijkstra on terrain cost. Allies can be passed through,
  enemies block movement, and the map edge is respected.
- Attack range. Artillery's minimum range is enforced.
- Damage with terrain defense applied.
- Turn end resets unit state. Win by elimination and by HQ capture.
- The AI only makes legal moves and always finishes its turn. Add a test that
  runs a full AI-vs-AI game with a fixed seed to completion within a turn cap.

## Mobile requirements

- Canvas backing store scaled by `devicePixelRatio`, so it isn't blurry.
- `touch-action: none` on the canvas. Viewport meta without user scaling.
- Pointer events. Distinguish tap from drag with a movement threshold, so
  panning doesn't register as a move. Support two-finger pinch zoom using
  tracked pointer IDs.
- Recompute the fit on `resize` and `orientationchange`. Respect safe-area
  insets for bottom controls. Thumb-reachable buttons with large tap targets.
- Draw tiles and units in `(x + y)` order so depth sorts correctly.

## Verification (required before you finish)

- Run the node tests and report the actual output.
- Serve the game locally, open it in Chrome with the claude-in-chrome tools,
  and resize to about 390x844. Then: select a unit, move it, attack, end the
  turn, and watch the AI play. Take screenshots and review them.
- Stop every server you start when you finish. Kill it if needed.
- Do not claim something works unless you verified it. Report failures
  plainly.

## Deliverables

- `SPEC.md` in the folder with the rules as implemented (numbers for unit
  stats, terrain costs and defense, income).
- The game files plus the test files.
- A final message that says which model built the game, lists what you cut,
  gives the test results, and gives the exact command to run the game.

Work through it in order: spec, rules and tests, then rendering and input,
then browser verification. Keep the design clean and readable, with no
decorative clutter.
