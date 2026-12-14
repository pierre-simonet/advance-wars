# Iso Tactics: rules as implemented

A small two-player, turn-based strategy game on a square isometric grid
(10x10, 12x12 or 16x16 in a skirmish; 8x8 to 12x12 in the campaign).
All numbers below come from `src/data.js`.

## Map

- Skirmish maps come in three sizes: Small 10x10, Medium 12x12, Large 16x16.
  They are generated from an integer seed (mulberry32). The same seed and size
  always give the same map. The positions below are for Medium; other sizes
  scale (Blue HQ two tiles in from the bottom corner, Red HQ at (1,1)).
- Where a road crosses water it becomes a bridge.
- Large maps have up to 8 neutral cities instead of 6.
- The map is symmetric under a 180-degree rotation, so both sides get the same
  terrain.
- Blue HQ at (10,10), Red HQ at (1,1). A road links them. The 3x3 area around
  each HQ is clear.
- 6 neutral cities: 2 near each HQ and 2 contested ones, mirror images of each
  other.
- Every building is reachable on foot from both HQs, and vehicles can drive
  from one HQ to the other.

### Fields

A skirmish is played on one of five fields, chosen in the New match panel.
"Random" (the default) lets the seed pick. A field sets the look of the map and
its recipe: how much forest, mountain and water it has and which shapes it
takes. It never changes the terrain rules: a cactus or palm grove is a forest
and a mesa is a mountain.

| Field     | Made of                                        | Shapes                           |
|-----------|------------------------------------------------|----------------------------------|
| Grassland | A bit of everything                            | classic, river, lake, woods, open |
| Autumn    | Half as much forest again, fewer mountains     | woods (often), river, classic, lake |
| Snow      | Half as many mountains again, a little less water | pass (often), lake, classic, woods |
| Desert    | A quarter of the forest, half as many mountains again, no water but one oasis | open, pass, classic |
| Islands   | Sea, more forest, few mountains                | islands (often), river, lake     |

### Shapes

The seed picks one of the field's shapes, then the details.

- **Classic.** Forest, mountains and ponds scattered either side of the road.
  Here, and on every shape below that does not say otherwise, the contested
  cities stand on the centre line, at the same distance from both HQs.
- **River.** A river runs from one edge to the other between the two sides.
  The only ways over are the road bridge in the centre and the contested
  cities, which stand in the river.
- **Pass.** The same with a mountain ridge: vehicles get through on the road
  and through the contested cities; infantry can also climb over.
- **Lake.** A lake fills the centre and the road crosses it on a long bridge.
- **Woods.** Forest nearly everywhere.
- **Open.** Little cover; side roads lead to one near city and to the
  contested cities.
- **Islands.** Between a third and 60% of the map is sea. Each HQ, the centre and the
  contested cities have an island of their own, and every building is joined
  to the road by road and bridge.

## Terrain

| Terrain  | Move cost, foot | Move cost, wheeled | Defense |
|----------|-----------------|--------------------|---------|
| Road     | 1               | 1                  | 0       |
| Bridge   | 1               | 1                  | 0       |
| Plains   | 1               | 2                  | 1       |
| Forest   | 2               | 3                  | 2       |
| Mountain | 3               | impassable         | 3       |
| Water    | impassable      | impassable         | n/a     |
| City     | 1               | 1                  | 2       |
| HQ       | 1               | 1                  | 3       |

## Units

Every unit has 10 HP. At most 8 units per side (12 on a Large map).

| Unit      | Cost | Move | Class   | Range | Vision | Notes |
|-----------|------|------|---------|-------|--------|-------|
| Infantry  | 100  | 3    | foot    | 1     | 3      | The only unit that captures. Can cross mountains. |
| Scout     | 200  | 8    | wheeled | 1     | 5      | Fast, weak. |
| Tank      | 400  | 6    | wheeled | 1     | 3      | Strong. |
| Artillery | 350  | 5    | wheeled | 2-3   | 3      | Cannot fire after moving. Never counterattacks and is never countered at range. |

A skirmish starts with no units on the board: each side recruits its own,
starting from its HQ. Campaign missions start with the units of their scenario.

## Turn

Blue moves first. On your turn, each unit may move once and then take one
action (attack, capture or wait). An action ends the unit's turn. A unit may
also act without moving. Ending the turn resets all units, passes play to the
other side, and pays that side its income. The day counter goes up when play
returns to Blue.

In the interface, a move can be undone until the unit acts or another unit is
selected (not with fog of war on).

## Movement

- 4 directions. A unit can reach any tile whose cheapest path cost (sum of the
  cost of each tile entered) is within its move points.
- A unit can pass through friendly units but cannot stop on one.
- Enemy units block movement.

## Combat

- Distance is Manhattan distance. Infantry, scouts and tanks attack at
  distance 1. Artillery attacks at distance 2 or 3, never at distance 1.
- Damage is deterministic:

  `damage = max(1, floor(base * attackerHP * (10 - defense) / 100))`

  where `defense` is the defense of the tile the defender stands on.
- Base damage (attacker in rows, defender in columns):

  |           | Infantry | Scout | Tank | Artillery |
  |-----------|----------|-------|------|-----------|
  | Infantry  | 5        | 4     | 2    | 5         |
  | Scout     | 4        | 3     | 1    | 4         |
  | Tank      | 8        | 8     | 5    | 8         |
  | Artillery | 8        | 7     | 6    | 7         |

- If the defender survives a distance-1 attack and is not artillery, it
  counterattacks with its remaining HP, using the same formula.
- A unit at 0 HP is removed.

## Repair and joining

- A unit that starts its side's turn on a building that side owns gets 2 HP
  back, up to 10. It is free.
- Join: a unit next to a friendly unit of the same type can merge into it when
  at least one of the two is damaged. The joining unit is removed and the
  other gets the sum of their HP, up to 10. Joining is the unit's action for
  the turn and can follow a move.

## Capture

- An infantry unit standing on a city or HQ it does not own can capture.
  Each capture action lowers the building's 20 capture points by the unit's
  current HP. At 0 the building changes owner and its points return to 20.
- Progress is lost if the capturing unit leaves the tile or is destroyed.

## Economy

- At the start of your turn you receive 100 for your HQ plus 100 for each city
  you own. Blue starts the game with its first income (100), enough for one
  infantry on day 1.
- Recruit on an empty HQ or city you own. The new unit cannot act until your
  next turn.

## Winning

- Capture the enemy HQ, or
- destroy the last enemy unit in an attack. A side that has not recruited yet
  has not lost.

## AI

Three levels, chosen on the start screen when playing vs AI and stored in the
match (`options.difficulty`; a save without it plays as Normal). No level gets
extra money. With fog of war on, every level plays on what its own side can
see: an enemy unit outside the vision of its units and buildings does not exist
for its planning, including the Hard level's look-ahead. Like a human player it
always knows terrain and building ownership, and a hidden unit can still block
its path.

- **Normal** is a heuristic. For each unit it scores every tile it can reach
  together with the best action there: capturing (infantry), attacking when the
  damage trade is favourable, or else moving closer to an objective (buildings
  for infantry, enemy units and the enemy HQ for the others). Artillery prefers
  tiles 2 to 3 away from an enemy. A unit that cannot capture avoids resting on
  a building its side does not own, so it does not block its own infantry. It then recruits (infantry up to 3, then
  tanks and one artillery) and ends its turn.
- **Easy** scores the same way but about half the time settles for one of its
  next-best options, takes fights it should not, sometimes skips recruiting and
  buys mostly infantry and scouts.
- **Hard** takes its five best-scored options for a unit, plays each one out
  followed by the enemy's reply (as Normal would move its units), and keeps
  the option that leaves the best position (unit value, buildings, capture
  progress). The reply covers the enemy's units, not what it recruits
  afterwards: otherwise killing a unit would look bad whenever the enemy is at
  its unit limit with money to spare. It also values finishing damaged units,
  hunting artillery and clearing enemies near its HQ, and buys to counter the
  enemy's tanks.

## Fog of war (optional, chosen at start)

- You see tiles within the vision range of your units (Manhattan distance)
  and within 2 tiles of your buildings. Enemy units elsewhere are hidden.
- Terrain and building ownership are always shown.
- Hidden enemy units still block movement, so the reachable area can hint at
  them. Undoing a move is disabled when fog is on.
- In hot-seat with fog, a "pass the device" screen appears between turns.

## Saves

The match is stored in `localStorage` after every action and restored on page
load. If storage is unavailable the game still runs, without saves.

## Interface

- **Selecting.** Tap one of your units. Blue tiles show where it can move. A
  red outline shows every tile it could hit this turn, moving included, and a
  crosshair marks each enemy inside it. Enemies it can hit without moving are
  tinted red with the damage they would take.
- **Commanding.** Tap a blue tile to move; a command menu opens next to the
  unit with the commands that apply: Fire, Capture, Wait, Cancel. Tap the
  selected unit to open the menu without moving. Cancel takes the move back
  (not with fog of war on).
- **Attacking.** Tapping a target shows the forecast (HP both units end with)
  and asks for confirmation.
- **Enemy reach.** Tap an enemy unit to see where it can move and what it can
  hit next turn.
- **New match.** Opponent, AI difficulty, map size, field (Random or one of
  the five), map seed and fog of war.
- **Recruiting.** Tap your empty HQ or city. Each row shows the unit's cost,
  move, range, vision, role and matchups before you pay.
- **Army count.** Under the funds, "5 / 8" shows how many units you have and
  the most you may have. It turns amber with one place left and red when full.
  The recruit panel repeats it. The enemy's count is never shown.
- **Info box.** The tile under the cursor (name, defense, owner) and the unit
  on it (HP, move, range).
- **End turn** asks for confirmation if some of your units have not acted.
- **Enemy turn.** Tap the map to fast-forward it. Under fog, nothing that
  happens on a tile you cannot see is shown.
- **Guide.** The `?` button opens How to play, Units and Terrain at any time.
  It opens by itself the first time a match is started on a device. In the
  guide a unit is "strong against" every type it deals 7 or more base damage
  to, and "vulnerable to" every type that deals 7 or more to it.
- **Sound.** Synthesised effects; the note button mutes them and the choice is
  remembered.
- **Animations.** The star button next to it switches animations off: moves,
  attacks and the enemy turn then apply at once (damage numbers and the turn
  recap still show), battle close-ups and the turn banner are skipped, and the
  map stops moving (water, flags, idle units). The choice is remembered.
- A unit that has acted is drawn greyed out. A damaged unit shows its HP. A
  unit hidden behind a mountain or building is drawn through it.

## Campaign

Five missions against the AI, played as Blue, unlocked in order. Progress is
remembered on the device. Each has a hand-made map and a short briefing.

| # | Mission       | Teaches                          | Map   | AI     |
|---|---------------|----------------------------------|-------|--------|
| 1 | First steps   | Moving and attacking             | 8x8   | Easy   |
| 2 | Take the town | Capturing, income and recruiting | 10x10 | Easy   |
| 3 | High ground   | Terrain defense                  | 10x10 | Normal |
| 4 | Big guns      | Artillery                        | 12x12 | Normal |
| 5 | Final push    | Everything                       | 12x12 | Hard   |

Mission 5 uses a generated map (grassland, seed 2025: open ground) on which each side starts with
2 infantry, 1 scout, 1 tank and 1 artillery next to its HQ. The win conditions
are the usual ones.

## Interface additions

- **Move preview.** The first tap on a blue tile shows the path, the unit on
  that tile and what it could hit from there. A second tap on the same tile
  moves.
- **Next unit** selects the next unit that has not acted and brings it into
  view. The camera also follows the selected unit and opens on your own HQ
  when the map does not fit the screen.
- **On a building**, the building is drawn toward the back of the tile and the
  unit toward the front, so both stay visible.
- **Battle close-up.** Your own attacks play as a short side view with both
  units' HP. The enemy's attacks play on the map only, to keep its turn short.
  Close-ups can be turned off on the start screen and are skipped when the
  system asks for reduced motion.
- **Enemy turn recap.** After the AI's turn a card lists what changed for you:
  units lost, damage taken, enemy units destroyed, buildings taken or under
  capture, and enemy recruits you can see.
- **Turn start.** Each building that paid shows its income, and each repaired
  unit shows the HP it got back.
- **End of match.** Units recruited, destroyed and lost, and buildings
  captured, for both sides.

## Units and buildings on the board

- **Four views.** Each unit has a front and a back drawing, both mirrored for
  the left headings. A unit heading up the board is seen from behind. A unit
  that has not moved yet looks toward the enemy HQ; after that it keeps the
  heading of its last move or attack.
- **Two frames.** Each drawing has two frames (tracks and wheels rolling, a
  soldier breathing). They alternate slowly while a unit waits and quickly
  while it moves, and stop when animations are switched off or the unit has
  finished its turn.
- **Sizes.** On the board units are drawn smaller than their artwork and
  buildings larger, so buildings stand over the units and neighbours do not
  pile up. Health and capture markers are drawn above every unit.
- **Losses and takeovers.** A destroyed unit goes up in a fireball with a
  ground shockwave and debris. When a building changes hands it flashes, a
  flag in the new owner's colour is run up over it and confetti falls.
