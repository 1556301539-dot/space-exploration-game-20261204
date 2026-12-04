// The game's rules and state, with no drawing and no browser in it: the survey
// ship, the seven planets, the depot, the asteroid belt, scanning and sampling,
// fuel, hull, the discovery log and the win/lose conditions. step() advances one
// fixed step and returns what happened as bit flags, so the caller can react
// without the world knowing about screens or sound. Nothing here allocates after
// createWorld returns, except log lines and short-lived particles.

import {
  BELT, DEPOT, DRIFT_LIMIT, FUEL, HULL, PLANETS, SCAN_RANGE, SCAN_SECONDS,
  SAMPLE_SECONDS, SCORE, SHIP, SOL_SECONDS, STEP, WORLD,
} from './config.js';

export const EVENT_SCAN = 1;
export const EVENT_SURVEY = 2;
export const EVENT_HIT = 4;
export const EVENT_OVER = 8;

const PARTICLE_POOL = 240;

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** "SOL 2 · T+04:37" for the mission clock. */
export function formatClock(elapsed) {
  const sol = 1 + Math.floor(elapsed / SOL_SECONDS);
  const total = Math.floor(elapsed);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `SOL ${sol} · T+${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function createWorld(random, seed) {
  const ship = {
    x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2,
    fuel: FUEL.start, hull: HULL.start, invulnerable: 0, thrusting: false,
  };
  const planets = [];
  const asteroids = [];
  const particles = [];
  for (let index = 0; index < PARTICLE_POOL; index += 1) {
    particles.push({ active: false, kind: 'dot', x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#ffffff' });
  }
  const state = {
    ship, planets, asteroids, particles,
    log: [], score: 0, credits: 0, surveyed: 0, elapsed: 0,
    status: 'playing', endReason: '', driftTimer: 0, finalBonus: 0,
    scanTarget: null, scanProgress: 0, sampleTarget: null, sampleProgress: 0,
    navTarget: null, docked: false, shotMode: false, seed,
  };

  function freeParticle() {
    for (let index = 0; index < particles.length; index += 1) {
      if (!particles[index].active) return particles[index];
    }
    return particles[0];
  }

  function spawnParticle(kind, x, y, vx, vy, life, size, color) {
    const p = freeParticle();
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = life;
    p.maxLife = life;
    p.size = size;
    p.color = color;
  }

  function burst(x, y, color, count, speed) {
    for (let index = 0; index < count; index += 1) {
      const a = random() * Math.PI * 2;
      const v = speed * (0.4 + random() * 0.8);
      spawnParticle('dot', x, y, Math.cos(a) * v, Math.sin(a) * v, 0.6 + random() * 0.7, 2 + random() * 3, color);
    }
  }

  function addLog(text) {
    state.log.push({ t: formatClock(state.elapsed), text });
    if (state.log.length > 40) state.log.shift();
  }

  function reset() {
    const rng = random;
    ship.x = DEPOT.x;
    ship.y = DEPOT.y + 260;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.fuel = FUEL.start;
    ship.hull = HULL.start;
    ship.invulnerable = 0;
    ship.thrusting = false;
    planets.length = 0;
    for (const def of PLANETS) {
      const craters = [];
      const craterCount = 4 + Math.floor(rng() * 5);
      for (let index = 0; index < craterCount; index += 1) {
        craters.push({ a: rng() * Math.PI * 2, d: rng() * 0.62, r: 0.06 + rng() * 0.12 });
      }
      planets.push({
        ...def,
        x: def.x + (rng() - 0.5) * 70,
        y: def.y + (rng() - 0.5) * 70,
        scanned: false,
        surveyed: false,
        craters,
        swirl: rng() * Math.PI * 2,
      });
    }
    asteroids.length = 0;
    for (let index = 0; index < BELT.count; index += 1) {
      // The belt is a broad diagonal band across the north-east of the chart,
      // kept clear of planets, the depot and the ship's berth.
      let x = 0;
      let y = 0;
      let clear = false;
      for (let tries = 0; tries < 12 && !clear; tries += 1) {
        x = 1750 + rng() * 1150;
        y = 300 + rng() * 900 - (x - 1750) * 0.28;
        clear = true;
        for (const p of planets) if (distance(x, y, p.x, p.y) < p.radius + 160) clear = false;
        if (distance(x, y, DEPOT.x, DEPOT.y) < 320) clear = false;
        if (distance(x, y, ship.x, ship.y) < 300) clear = false;
      }
      asteroids.push({
        x, y,
        vx: (rng() - 0.5) * BELT.maxDrift,
        vy: (rng() - 0.5) * BELT.maxDrift,
        r: BELT.minRadius + rng() * (BELT.maxRadius - BELT.minRadius),
        spin: (rng() - 0.5) * 0.6,
        phase: rng() * Math.PI * 2,
        crags: 5 + Math.floor(rng() * 4),
      });
    }
    for (const p of particles) p.active = false;
    state.log.length = 0;
    state.score = 0;
    state.credits = 0;
    state.surveyed = 0;
    state.elapsed = 0;
    state.status = 'playing';
    state.endReason = '';
    state.driftTimer = 0;
    state.finalBonus = 0;
    state.scanTarget = null;
    state.scanProgress = 0;
    state.sampleTarget = null;
    state.sampleProgress = 0;
    state.navTarget = null;
    state.docked = false;
    addLog('SS Kestrel clears the depot. Seven worlds on the chart — survey them all.');
    addLog('WASD to thrust. E near a world to scan, then E again to sample it.');
  }

  function nearestPlanet(maxDist) {
    let best = null;
    let bestDist = maxDist;
    for (const p of planets) {
      const d = distance(ship.x, ship.y, p.x, p.y) - p.radius;
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  function cancelWork() {
    state.scanTarget = null;
    state.scanProgress = 0;
    state.sampleTarget = null;
    state.sampleProgress = 0;
  }

  function finishScan(planet) {
    planet.scanned = true;
    state.score += SCORE.scan;
    state.scanTarget = null;
    state.scanProgress = 0;
    burst(planet.x, planet.y, '#7de8f0', 26, 130);
    spawnParticle('ring', planet.x, planet.y, 0, 0, 0.9, planet.radius + 30, '#7de8f0');
    addLog(`SCANNED ${planet.name} — ${planet.kind}. ${planet.resource} detected.`);
    return EVENT_SCAN;
  }

  function finishSample(planet) {
    planet.surveyed = true;
    state.surveyed += 1;
    state.score += SCORE.survey;
    state.credits += planet.credits;
    if (planet.fuelBonus) ship.fuel = Math.min(FUEL.max, ship.fuel + planet.fuelBonus);
    state.sampleTarget = null;
    state.sampleProgress = 0;
    burst(planet.x, planet.y, planet.glow, 40, 170);
    spawnParticle('ring', planet.x, planet.y, 0, 0, 1.2, planet.radius + 60, planet.glow);
    addLog(`SURVEYED ${planet.name} (+${planet.credits} cr). ${planet.find}`);
    if (state.surveyed >= planets.length) {
      state.finalBonus = SCORE.completeBonus + Math.round(ship.hull) * 2 + Math.round(ship.fuel);
      state.score += state.finalBonus;
      state.status = 'complete';
      state.endReason = 'All seven worlds surveyed.';
      addLog(`MISSION COMPLETE — bonus +${state.finalBonus}. Kestrel, come home.`);
      return EVENT_SURVEY | EVENT_OVER;
    }
    return EVENT_SURVEY;
  }

  function endGame(status, reason) {
    state.status = status;
    state.endReason = reason;
    cancelWork();
  }

  /**
   * One fixed step. `input` is { tx, ty } thrust (-1..1 each) and `interact`
   * true on the step the E key or a planet click lands. With `harmless` set
   * (the title screen's backdrop) the chart drifts but nothing scores, breaks
   * or ends. `shotMode` (staged screenshots only) eases fuel burn and the
   * drift deadline so the autopilot can finish the whole survey in one run.
   */
  function step(dt, input, harmless) {
    let events = 0;
    if (state.status !== 'playing' && !harmless) {
      // A finished run still lets particles and rings settle.
      for (const p of particles) {
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) p.active = false;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      return 0;
    }
    state.elapsed += dt;

    // Mouse beacon: when no keys are held, the ship steers itself there.
    let tx = input.tx;
    let ty = input.ty;
    if (tx === 0 && ty === 0 && state.navTarget) {
      const dx = state.navTarget.x - ship.x;
      const dy = state.navTarget.y - ship.y;
      const d = Math.hypot(dx, dy);
      if (d < 26) {
        state.navTarget = null;
      } else {
        const want = Math.min(1, d / 240);
        tx = (dx / d) * want;
        ty = (dy / d) * want;
        // Brake before overshooting the beacon.
        const closing = (ship.vx * dx + ship.vy * dy) / d;
        if (closing > 200) {
          tx *= 0.25;
          ty *= 0.25;
        }
      }
    }

    const thrustMag = Math.min(1, Math.hypot(tx, ty));
    ship.thrusting = thrustMag > 0.05 && ship.fuel > 0 && !harmless;
    if (ship.thrusting) {
      ship.vx += (tx / Math.max(thrustMag, 0.001)) * thrustMag * SHIP.thrust * dt;
      ship.vy += (ty / Math.max(thrustMag, 0.001)) * thrustMag * SHIP.thrust * dt;
      const burn = SHIP.fuelBurn * thrustMag * dt * (state.shotMode ? 0.25 : 1);
      ship.fuel = Math.max(0, ship.fuel - burn);
      // Exhaust: two sparks a step, trailing opposite the thrust.
      const back = Math.atan2(ty, tx) + Math.PI;
      for (let index = 0; index < 2; index += 1) {
        const a = back + (random() - 0.5) * 0.7;
        spawnParticle('dot',
          ship.x + Math.cos(back) * 14, ship.y + Math.sin(back) * 14,
          Math.cos(a) * (120 + random() * 90) + ship.vx * 0.4,
          Math.sin(a) * (120 + random() * 90) + ship.vy * 0.4,
          0.35 + random() * 0.25, 2 + random() * 2.5, index === 0 ? '#7de8f0' : '#e8a83c');
      }
    }
    // Drag and the speed cap.
    const drag = Math.max(0, 1 - SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    // While a scan or a sample is running the ship holds station: the survey
    // rig damps drift hard, so the work is not lost to a stray velocity.
    if (state.scanTarget || state.sampleTarget) {
      const hold = Math.max(0, 1 - 3 * dt);
      ship.vx *= hold;
      ship.vy *= hold;
    }
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    // The chart has edges: bounce softly off them.
    if (ship.x < 30) { ship.x = 30; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > WORLD.width - 30) { ship.x = WORLD.width - 30; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 30) { ship.y = 30; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > WORLD.height - 30) { ship.y = WORLD.height - 30; ship.vy = -Math.abs(ship.vy) * 0.5; }
    if (speed > 24) ship.angle = Math.atan2(ship.vy, ship.vx);
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // The depot refuels and repairs while the ship holds station near it.
    const depotDist = distance(ship.x, ship.y, DEPOT.x, DEPOT.y);
    state.docked = depotDist < DEPOT.dockRadius;
    if (state.docked && !harmless) {
      ship.fuel = Math.min(FUEL.max, ship.fuel + DEPOT.refuelRate * dt);
      ship.hull = Math.min(HULL.max, ship.hull + DEPOT.repairRate * dt);
      state.driftTimer = 0;
    }

    // Empty tanks, far from help: the drift clock runs.
    if (ship.fuel <= 0 && !state.docked && !harmless && !state.shotMode) {
      state.driftTimer += dt;
      if (state.driftTimer >= DRIFT_LIMIT) {
        endGame('lost', 'Tanks dry, far from the depot — Kestrel drifted into the dark.');
        addLog('No fuel. No rescue. The survey ends here.');
        return EVENT_OVER;
      }
    } else if (ship.fuel > 0) {
      state.driftTimer = 0;
    }

    // Scan / sample: E starts the work, holding station finishes it.
    if (input.interact && !harmless) {
      const planet = nearestPlanet(SCAN_RANGE);
      if (planet && !state.scanTarget && !state.sampleTarget) {
        if (!planet.scanned) {
          state.scanTarget = planet;
          state.scanProgress = 0;
          spawnParticle('ring', planet.x, planet.y, 0, 0, 0.6, planet.radius + 12, '#7de8f0');
        } else if (!planet.surveyed) {
          state.sampleTarget = planet;
          state.sampleProgress = 0;
          spawnParticle('ring', planet.x, planet.y, 0, 0, 0.6, planet.radius + 12, planet.glow);
        }
      }
    }
    if (state.scanTarget) {
      const planet = state.scanTarget;
      const inRange = distance(ship.x, ship.y, planet.x, planet.y) - planet.radius < SCAN_RANGE;
      if (!inRange) {
        state.scanProgress = Math.max(0, state.scanProgress - dt * 2);
        if (state.scanProgress <= 0) state.scanTarget = null;
      } else {
        state.scanProgress += dt / SCAN_SECONDS;
        if (Math.floor(state.scanProgress * 24) !== Math.floor((state.scanProgress - dt / SCAN_SECONDS) * 24)) {
          spawnParticle('ring', planet.x, planet.y, 0, 0, 0.55, planet.radius + 14 + state.scanProgress * 60, '#7de8f0');
        }
        if (state.scanProgress >= 1) events |= finishScan(planet);
      }
    }
    if (state.sampleTarget) {
      const planet = state.sampleTarget;
      const inRange = distance(ship.x, ship.y, planet.x, planet.y) - planet.radius < SCAN_RANGE;
      if (!inRange) {
        state.sampleProgress = Math.max(0, state.sampleProgress - dt * 2);
        if (state.sampleProgress <= 0) state.sampleTarget = null;
      } else {
        state.sampleProgress += dt / SAMPLE_SECONDS;
        if (state.sampleProgress >= 1) events |= finishSample(planet);
      }
    }

    // Asteroids drift, spin and hurt.
    for (const rock of asteroids) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.phase += rock.spin * dt;
      if (rock.x < -60) rock.x = WORLD.width + 50;
      if (rock.x > WORLD.width + 60) rock.x = -50;
      if (rock.y < -60) rock.y = WORLD.height + 50;
      if (rock.y > WORLD.height + 60) rock.y = -50;
      if (harmless || ship.invulnerable > 0) continue;
      const d = distance(ship.x, ship.y, rock.x, rock.y);
      if (d < rock.r + SHIP.radius - 2) {
        ship.hull -= SHIP.hitDamage;
        ship.invulnerable = SHIP.invulnerable;
        const push = Math.max(1, d);
        ship.vx += ((ship.x - rock.x) / push) * 190;
        ship.vy += ((ship.y - rock.y) / push) * 190;
        burst(ship.x, ship.y, '#e5534b', 18, 150);
        addLog(`Hull strike — asteroid impact. Hull ${Math.max(0, Math.round(ship.hull))}%.`);
        events |= EVENT_HIT;
        if (ship.hull <= 0) {
          ship.hull = 0;
          burst(ship.x, ship.y, '#e8a83c', 60, 260);
          endGame('wrecked', 'Kestrel broke apart on the rocks.');
          addLog('Hull zero. The survey ends in debris.');
          events |= EVENT_OVER;
          return events;
        }
      }
    }

    // Particles age.
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'dot') {
        p.vx *= 0.98;
        p.vy *= 0.98;
      }
    }
    return events;
  }

  reset();
  return { state, reset, step };
}
