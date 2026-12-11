# Iso Tactics: rules as implemented

A small two-player, turn-based strategy game on a 12x12 isometric grid.
All numbers below come from `src/data.js`.

## Map

- 12x12 tiles, generated from an integer seed (mulberry32). The same seed
  always gives the same map.
- The map is symmetric under a 180-degree rotation, so both sides get the same
  terrain.
- Blue HQ at (10,10), Red HQ at (1,1). A road links them. The 3x3 area around
  each HQ is clear.
- 6 neutral cities: 2 near each HQ, 2 on the centre line at equal distance from
  both HQs.
- Every building is reachable on foot from both HQs.

## Terrain

| Terrain  | Move cost, foot | Move cost, wheeled | Defense |
|----------|-----------------|--------------------|---------|
| Road     | 1               | 1                  | 0       |
| Plains   | 1               | 2                  | 1       |
| Forest   | 2               | 3                  | 2       |
| Mountain | 3               | impassable         | 3       |
| Water    | impassable      | impassable         | n/a     |
| City     | 1               | 1                  | 2       |
| HQ       | 1               | 1                  | 3       |

## Units

Every unit has 10 HP. At most 8 units per side.

| Unit      | Cost | Move | Class   | Range | Vision | Notes |
|-----------|------|------|---------|-------|--------|-------|
| Infantry  | 100  | 3    | foot    | 1     | 3      | The only unit that captures. Can cross mountains. |
| Scout     | 200  | 8    | wheeled | 1     | 5      | Fast, weak. |
| Tank      | 400  | 6    | wheeled | 1     | 3      | Strong. |
| Artillery | 350  | 5    | wheeled | 2-3   | 3      | Cannot fire after moving. Never counterattacks and is never countered at range. |

Each side starts with 2 infantry, 1 scout, 1 tank and 1 artillery next to its HQ.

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

## Capture

- An infantry unit standing on a city or HQ it does not own can capture.
  Each capture action lowers the building's 20 capture points by the unit's
  current HP. At 0 the building changes owner and its points return to 20.
- Progress is lost if the capturing unit leaves the tile or is destroyed.

## Economy

- At the start of your turn you receive 100 for your HQ plus 100 for each city
  you own. Blue starts the game with its first income (100).
- Recruit on an empty HQ or city you own. The new unit cannot act until your
  next turn.

## Winning

- Capture the enemy HQ, or
- destroy every enemy unit.

## AI

Three levels, chosen on the start screen when playing vs AI and stored in the
match (`options.difficulty`; a save without it plays as Normal). No level gets
extra money. All levels ignore fog of war: they see the whole map.

- **Normal** is a heuristic. For each unit it scores every tile it can reach
  together with the best action there: capturing (infantry), attacking when the
  damage trade is favourable, or else moving closer to an objective (buildings
  for infantry, enemy units and the enemy HQ for the others). Artillery prefers
  tiles 2 to 3 away from an enemy. It then recruits (infantry up to 3, then
  tanks and one artillery) and ends its turn.
- **Easy** scores the same way but about half the time settles for one of its
  next-best options, takes fights it should not, sometimes skips recruiting and
  buys mostly infantry and scouts.
- **Hard** takes its five best-scored options for a unit, plays each one out
  followed by the enemy's whole reply turn (as Normal would play it), and keeps
  the option that leaves the best position (unit value, buildings, capture
  progress). It also values finishing damaged units, hunting artillery and
  clearing enemies near its HQ, and buys to counter the enemy's tanks.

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
- **Recruiting.** Tap your empty HQ or city. Each row shows the unit's cost,
  move, range, vision, role and matchups before you pay.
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
- A unit that has acted is drawn greyed out. A damaged unit shows its HP. A
  unit hidden behind a mountain or building is drawn through it.
