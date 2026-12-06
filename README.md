# Starlight Reach — Deep-Space Survey: Chart 12 Planets, Mine Fuel, Scan Anomalies & Outrun Solar Storms Across the Vermilion Reach

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![make.fun rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/azzilong/starlight-reach-space-survey/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![make.fun reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/azzilong/starlight-reach-space-survey/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**Starlight Reach** is a 2D deep-space survey game. You fly the survey vessel
*Kestrel* across the Vermilion Reach — a procedural star sector with twelve
sites worth reaching: a ringed gas giant, an ice world, a desert world, an
ocean world, an asteroid belt, a derelict station, a jungle world, a volcanic
world, a comet field, an ancient ring, and two anomalies that rewrite what
your ship can do.

## The loop

- **Fly with inertia.** Thrust changes velocity; velocity carries. Every burn
  costs fuel, every approach needs a braking burn, and a stopped ship is a
  ship that spent fuel to stop.
- **Scan to chart.** Hold position inside a site's scan ring and hold **E**
  while the pulse runs. A completed scan banks data, ore and credits, lands
  in the discovery log, and raises a discovery banner.
- **Fuel is the real boss.** Pick up fuel cells and ore in the field, or dock
  at Kestrel Station to refuel, repair and sell cargo — but the station
  charges credits, and the mission clock never pauses.
- **Hazards.** Drifting rocks strip hull on impact; two solar storms cross the
  sector and strip hull while you are inside them.
- **Anomalies unlock the next move.** Charting The Maw unlocks the
  Long-Range Scanner; charting The Veil unlocks the Fuel Scoop, which refills
  your tank near the star. Outer systems are richer than inner ones, so every
  route is a decision.
- **Win** by charting all 12 sites and bringing the Kestrel home before the
  clock runs out. **Lose** on hull 0, adrift on fuel 0, or when the mission
  window closes.

## Controls

| Key | Action |
| --- | --- |
| WASD / arrows | Thrust |
| Space | Brake |
| E (hold) | Scan |
| M | Sector map (pauses the game) |
| P | Pause |
| R | Restart |
| N | Mute |
| Mouse click | Set a nav target — the Kestrel flies itself there |

## Play

Open `game/index.html` in a desktop browser — no build step, no network
requests, no audio files. All sound is synthesised WebAudio (thrust hum, scan
ping, discovery chime). The sector is seeded (`?seed=N` fixes it); screenshots
are deterministic from seed 1 (`?shot=cover|map|scan|survey&seed=1`).

## Source layout

- `game/src/config.js` — all tuning numbers and colours
- `game/src/random.js` — seeded random source
- `game/src/world.js` — sector generation and the simulation step
- `game/src/ship.js` — inertia flight model and steering
- `game/src/planets.js` — the twelve survey sites
- `game/src/scan.js` — the scan instrument and charting payoff
- `game/src/hud.js` — HUD, discovery log, minimap, sector map
- `game/src/render.js` — sky, planets, ship, screens
- `game/src/log.js` — discovery log and banners
- `game/src/audio.js` — synthesised WebAudio
- `game/src/input.js` — keyboard and mouse
- `game/src/shots.js` — deterministic screenshot scenes
- `game/src/main.js` — boot and the fixed-step loop
