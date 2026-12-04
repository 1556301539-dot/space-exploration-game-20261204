[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/1556301539-dot/space-exploration-game-20261204/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/1556301539-dot/space-exploration-game-20261204/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

# VELA SURVEY — 深空勘测

An original space exploration game for the [best-space-exploration-game-20261204-1200](https://make.fun/bounty/best-space-exploration-game-20261204-1200) bounty on make.fun. You pilot the survey ship SS Kestrel across a 3200×1800 star chart. Seven worlds wait out there — a lava world, an ocean world, an ice world, a desert world, a jungle world, a gas giant and a ruined world that should not exist. Scan each one, land a sample, mind your fuel and your hull, and bring the discovery log home.

No coins, no ads, no network: the game is static files under `game/`, and every sound is synthesised live with WebAudio.

## How to play

Open `game/index.html` in a desktop browser, or serve it locally:

```sh
node serve.ts
# → http://localhost:8080
```

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` or arrow keys | Thrust (with real drift — kill your velocity to stop) |
| `E` near a world | Scan it, then press `E` again to land a sample |
| Mouse click | Click a nearby world to work it, or anywhere else to set a course beacon |
| `P` / `Esc` | Pause |
| `M` | Sound on / off |
| `R` | Restart |
| `Enter` / click | Launch, fly again |

## Rules

- **Score** sits at the top, next to **DATA x/7** (worlds surveyed), **FUEL** and **HULL** bars, **CREDITS** and the mission clock (**SOL**).
- Scanning a world pays 25 points and reveals its resource; sampling it pays 150 points plus credits — and FROST ice tops your tanks up by 35.
- Fuel burns with every thrust. The **DEPOT** at the chart's centre refuels and repairs while you hold station near it. Run dry far from help and you drift — ten seconds of drift and the survey is over.
- Asteroids in the north-east belt hit for 11 hull. Hull zero and Kestrel breaks apart.
- Survey all seven worlds and the mission completes with a bonus for the hull and fuel you bring home.
- The **discovery log** on the right records every find, and the **chart** at the bottom left shows the whole system, the camera window and your ship.

## Layout

```
main.ts                  hand-in program (Node 22, stdlib only)
vendor/makefun-game.ts   the kit's dossier library, unchanged
serve.ts                 local static server for play-testing
game/
  index.html             the page — canvas, no external references
  src/
    config.js            tuning numbers, the palette, the seven worlds
    random.js            seeded RNG (mulberry32) — replays are exact
    audio.js             synthesised sound effects (WebAudio)
    input.js             keyboard + mouse state
    world.js             simulation: ship, planets, belt, scanning, scoring
    render.js            all drawing: starfield, planets, HUD, log, screens
    shots.js             deterministic screenshot scenes + autopilot
    main.js              boot, fixed-step loop, ?shot= scenes
screenshots/            4 real renders of the game's own code
```

Screenshot scenes (`?shot=start|survey|discovery|complete&seed=N`) play the real rules forward with an autopilot and freeze the frame, setting `window.__shotReady` when done. See `shots.json`.

## License

MIT — see [LICENSE](LICENSE).
