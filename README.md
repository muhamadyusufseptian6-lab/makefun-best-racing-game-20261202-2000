# PETIR BAY GP: 3 laps, 4 drivers, 12 corners, 1 storm bridge — out-brake the lightning at Teluk Petir

[![make.fun bounty](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/muhamadyusufseptian6-lab/makefun-best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/muhamadyusufseptian6-lab/makefun-best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

**Out-brake Mira, Dimas and Sari around Teluk Petir — and beat the storm home.** An original top-down racing game for the [Make the best racing game](https://make.fun/bounty/best-racing-game-20261202-2000) bounty ($100, top 50 share the pot). You start P4. The field stays close. The bridge has no runoff. The storm cuts grip.

## The race in numbers

- **3 laps** around Teluk Petir Circuit, **4 drivers** on the grid.
- **12 corners** — including Hairpin Batu Karang, the S-Kilat Esses and the 90-degree Hairpin Teluk exit onto the start straight.
- **1 storm bridge** — a narrow wooden bridge over the bay, 80 px wide with rails and no runoff. Touch a rail and you spark.
- **STORM IN 2:30** — the named deadline. When it hits zero the rain comes down, the track darkens and grip drops 15%. Finish before it, or race the storm.
- **212 km/h** top speed down Lurus Petir, the long start straight.
- **3 rivals who drive differently** — Mira #12 (teal dart: agile, brakes latest, lowest top speed), Dimas #33 (red stock: balanced), Sari #88 (purple wing: fastest on the straights, widest in the corners). A rubber band keeps the field within a few seconds for the whole race.
- **Brake-zone chevrons** mark every corner entry: brake early and you carry speed out; brake late and you meet the wall.
- **Best lap** timed to the millisecond, **position tower** and **minimap** live on screen, off the road.

## How to play

**↑/W** gas, **↓/S** brake/reverse, **←/→** or **A/D** steer, **SPACE** handbrake drift (smoke, tyre marks, real slide), **P** pause, **R** restart, **ENTER** or click **START RACE**. Three red lights, then GO. First across the line after 3 laps wins; the results board shows every driver's time and best lap.

## Play it

```sh
node serve.ts   # then open http://localhost:8080
```

No build step, no network, no libraries: vanilla JavaScript + canvas, split by job — `track.js` (the circuit), `car.js` (physics + drawing), `ai.js` (the rivals), `race.js` (laps, positions, the storm), `render.js` (camera, HUD, minimap), `input.js`, `audio.js` (synthesised engine, beeps, scrape), `main.js` (fixed-step loop + screenshot staging).

## Screenshots

1. `1-cover-race.jpg` — lap 2, 184 km/h, P2, finish line ahead.
2. `2-start.jpg` — the grid under the lights, 3-2-1.
3. `3-drift.jpg` — sideways through Hairpin Batu Karang, smoke up.
4. `4-finish.jpg` — the results board in the rain after the storm hits.
