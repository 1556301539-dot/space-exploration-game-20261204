// The screenshot scenes behind ?shot=start|survey|discovery|complete. Each one
// plays the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (thrust toward the nearest unsurveyed world,
// brake before overshooting it, press E to scan and sample when in range), so
// the frame is what a short game really looks like and the same seed always
// gives the same frame. Staged scenes run in shotMode: fuel burn is eased and
// the drift deadline is off, so the complete scene can finish the whole survey.
import { DEPOT, SCAN_RANGE, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const SURVEY_SECONDS = 22;
const DISCOVERY_SURVEYS = 3;
const DISCOVERY_LIMIT_SECONDS = 220;
const GIANT_APPROACH_SECONDS = 120;
const COMPLETE_LIMIT_SECONDS = 900;
const SAMPLE = 1 / 60;

/** A forced destination for one scene (the gas giant, for the discovery shot). */
let forcedTarget = null;

/** Steer the ship toward a point: thrust along the gap, brake on approach. */
function steerToward(state, x, y) {
  const ship = state.ship;
  const dx = x - ship.x;
  const dy = y - ship.y;
  const d = Math.hypot(dx, dy);
  if (d < 30) return { tx: 0, ty: 0, interact: false };
  const closing = (ship.vx * dx + ship.vy * dy) / d;
  let power = Math.min(1, d / 300);
  if (closing > 260) power *= 0.2;
  if (closing > 340) power = -0.4;
  return { tx: (dx / d) * power, ty: (dy / d) * power, interact: false };
}

function nearestUnsurveyed(state) {
  let best = null;
  let bestDist = Infinity;
  for (const planet of state.planets) {
    if (planet.surveyed) continue;
    const d = Math.hypot(planet.x - state.ship.x, planet.y - state.ship.y);
    if (d < bestDist) {
      bestDist = d;
      best = planet;
    }
  }
  return best;
}

function nearestUnscanned(state) {
  let best = null;
  let bestDist = Infinity;
  for (const planet of state.planets) {
    if (planet.scanned) continue;
    const d = Math.hypot(planet.x - state.ship.x, planet.y - state.ship.y);
    if (d < bestDist) {
      bestDist = d;
      best = planet;
    }
  }
  return best;
}

/**
 * One autopilot step: fly to the nearest world that still needs work, and
 * press E when close enough to scan or sample. Tops the tanks up at the depot
 * when fuel runs low and the depot is the nearer stop.
 */
function autopilot(state) {
  const ship = state.ship;
  const target = forcedTarget ?? nearestUnsurveyed(state) ?? nearestUnscanned(state);
  if (!target) return { tx: 0, ty: 0, interact: false };
  const gap = Math.hypot(target.x - ship.x, target.y - ship.y) - target.radius;
  if (gap < SCAN_RANGE) {
    // Hold station: kill drift, then work the planet.
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 60) {
      return { tx: (-ship.vx / speed) * 0.7, ty: (-ship.vy / speed) * 0.7, interact: false };
    }
    return { tx: 0, ty: 0, interact: true };
  }
  if (ship.fuel < 28) {
    const depotGap = Math.hypot(DEPOT.x - ship.x, DEPOT.y - ship.y);
    if (depotGap < gap) return steerToward(state, DEPOT.x, DEPOT.y);
  }
  return steerToward(state, target.x, target.y);
}

/** Run the world forward for `seconds`, steered by the autopilot. */
function fly(world, seconds) {
  let events = 0;
  const steps = Math.floor(seconds / SAMPLE);
  for (let index = 0; index < steps; index += 1) {
    const input = autopilot(world.state);
    events = world.step(SAMPLE, input, false);
    if (events & EVENT_OVER) break;
  }
  return events;
}

/** Fly until `stop` is true, or `seconds` run out. Returns the events of the last step. */
function flyUntil(world, seconds, stop) {
  let events = 0;
  const steps = Math.floor(seconds / SAMPLE);
  for (let index = 0; index < steps; index += 1) {
    const input = autopilot(world.state);
    events = world.step(SAMPLE, input, false);
    if (events & EVENT_OVER) break;
    if (stop(world.state)) break;
  }
  return events;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and
 * the best score to show. A scene that cannot finish (the survey is not done
 * in its budget) falls back to a live play frame rather than a blank one.
 */
export function stageShot(name, world) {
  world.reset();
  world.state.shotMode = true;
  if (name === 'survey') {
    fly(world, SURVEY_SECONDS);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'discovery') {
    // First survey a few worlds so the log is full, then close on the gas
    // giant, so the frame holds a big world and a full discovery log.
    flyUntil(world, DISCOVERY_LIMIT_SECONDS, (state) => state.surveyed >= DISCOVERY_SURVEYS);
    const giant = world.state.planets.find((planet) => planet.id === 'giant');
    if (giant && world.state.status === 'playing') {
      forcedTarget = giant;
      flyUntil(world, GIANT_APPROACH_SECONDS, (state) => {
        const gap = Math.hypot(giant.x - state.ship.x, giant.y - state.ship.y) - giant.radius;
        return gap < 260;
      });
      forcedTarget = null;
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'complete') {
    fly(world, COMPLETE_LIMIT_SECONDS);
    if (world.state.status === 'complete') return { screen: SCREEN_OVER, best: world.state.score };
    return { screen: SCREEN_PLAY, best: 0 };
  }
  for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, { tx: 0, ty: 0, interact: false }, true);
  return { screen: SCREEN_TITLE, best: 0 };
}
