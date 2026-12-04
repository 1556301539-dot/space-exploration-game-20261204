// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused
// and game over (mission complete or lost). Sound is synthesised live.
//
// ?seed=N fixes the chart. ?shot=start|survey|discovery|complete (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_HIT, EVENT_OVER, EVENT_SCAN, EVENT_SURVEY, formatClock } from './world.js';
import { ACTION_CONFIRM, ACTION_INTERACT, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed), seed);
const renderer = createRenderer(canvas, createRandom(seed ^ 0x9e3779b9));
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, false);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      window.__shotState = {
        screen: scene.screen,
        status: world.state.status,
        surveyed: world.state.surveyed,
        score: world.state.score,
        credits: world.state.credits,
        fuel: Math.round(world.state.ship.fuel),
        hull: Math.round(world.state.ship.hull),
        log: world.state.log.length,
      };
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let muted = false;
  let accumulator = 0;
  let last = performance.now();
  let hadScanTarget = false;

  // A live handle for play-testing and smoke tests: always the current state.
  Object.defineProperty(window, '__world', {
    value: {
      get screen() { return screen; },
      get score() { return world.state.score; },
      get surveyed() { return world.state.surveyed; },
      get credits() { return world.state.credits; },
      get fuel() { return world.state.ship.fuel; },
      get hull() { return world.state.ship.hull; },
      get status() { return world.state.status; },
      get log() { return world.state.log.length; },
      get elapsed() { return world.state.elapsed; },
      get working() { return Boolean(world.state.scanTarget || world.state.sampleTarget); },
      get best() { return best; },
      get muted() { return muted; },
      get ship() { return { x: world.state.ship.x, y: world.state.ship.y }; },
      get planets() { return world.state.planets.map((p) => ({ name: p.name, x: p.x, y: p.y, r: p.radius, scanned: p.scanned, surveyed: p.surveyed })); },
    },
  });

  // Screen readers (and anyone watching the page's text) hear the screen changes and each find.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Survey under way. Scan the seven worlds.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    if (world.state.status === 'complete') {
      audio.complete();
      announce(`Mission complete. Score ${world.state.score}. Best ${best}.`);
    } else {
      audio.gameOver();
      announce(`Kestrel lost. Score ${world.state.score}. Best ${best}.`);
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      muted = !muted;
      audio.setMuted(muted);
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      audio.unlock();
      startGame();
      return actions;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      audio.unlock();
      audio.click();
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(0);
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Survey under way.');
    }
    return actions;
  }

  function handleClick() {
    const click = input.takeClick();
    if (!click || screen !== SCREEN_PLAY) return;
    const cam = renderer.camera(world.state);
    const rect = canvas.getBoundingClientRect();
    const scaleX = 1280 / rect.width;
    const scaleY = 720 / rect.height;
    const wx = cam.x + click.x * scaleX;
    const wy = cam.y + click.y * scaleY;
    // A click on a nearby world works it; anywhere else sets a course beacon.
    let near = null;
    let nearDist = Infinity;
    for (const planet of world.state.planets) {
      const d = Math.hypot(planet.x - wx, planet.y - wy) - planet.radius;
      if (d < nearDist) {
        nearDist = d;
        near = planet;
      }
    }
    const shipGap = near ? Math.hypot(world.state.ship.x - near.x, world.state.ship.y - near.y) - near.radius : Infinity;
    if (near && nearDist < 40 && shipGap < 110) {
      world.state.navTarget = null;
      pendingInteract = true;
    } else {
      world.state.navTarget = { x: Math.min(Math.max(wx, 30), 3170), y: Math.min(Math.max(wy, 30), 1770) };
    }
  }

  let pendingInteract = false;

  function step(interactPressed) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { tx: 0, ty: 0, interact: false }, true);
      return;
    }
    const thrust = input.thrust();
    const interact = pendingInteract || interactPressed;
    pendingInteract = false;
    const events = world.step(STEP, { tx: thrust.x, ty: thrust.y, interact }, false);
    const state = world.state;
    if (state.scanTarget && !hadScanTarget) audio.scanStart();
    if (events & EVENT_SCAN) audio.scanDone();
    if (events & EVENT_SURVEY) audio.discover();
    if (events & EVENT_HIT) audio.hit();
    hadScanTarget = Boolean(state.scanTarget);
    audio.setThrust(state.ship.thrusting ? Math.min(1, Math.hypot(state.ship.vx, state.ship.vy) / 300 + 0.4) : 0);
    if (state.ship.fuel < 25 && state.ship.fuel > 0 && state.status === 'playing') audio.alarm();
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_HIT) announce(`Hull strike. Hull ${Math.round(state.ship.hull)}%.`);
    else if (events & EVENT_SURVEY) announce(`Surveyed a world. ${state.surveyed} of 7. Score ${state.score}.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = handleActions();
    handleClick();
    const interactPressed = Boolean(actions & ACTION_INTERACT);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(interactPressed);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, muted);
  }

  // Leaving the tab pauses a running game rather than letting the ship drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(0);
      announce('Paused.');
    }
  });

  announce('VELA SURVEY. Press Enter or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
