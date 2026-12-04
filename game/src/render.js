// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 view is a camera window over the 3200x1800 chart, scaled to fit the
// browser window. Parallax starfield, nebulae, layered planets, a vector survey
// ship with engine flame, scan rings, the HUD, the discovery log, the minimap
// and the title / pause / end panels. Text that holds a number is rebuilt only
// when the number changes, so a frame allocates nothing.
import { DEPOT, FONT, FONT_MONO, FUEL, HULL, PALETTE, VIEW, WORLD } from './config.js';
import { formatClock } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TOP_BAR = 46;
const LOG_WIDTH = 308;
const MAP = { x: 16, y: 0, width: 208, height: 117 };

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

function wrapText(context, value, maxWidth) {
  const words = value.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line === '' ? word : `${line} ${word}`;
    if (context.measureText(trial).width > maxWidth && line !== '') {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

export function createRenderer(canvas, random) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // Three parallax star layers, tiled over the view: the same seed always
  // paints the same sky, and the layers slide at different rates.
  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = 70 + layer * 40;
    for (let index = 0; index < count; index += 1) {
      stars.push({
        x: random() * VIEW.width,
        y: random() * VIEW.height,
        r: 0.6 + random() * (layer === 2 ? 1.7 : 1.1),
        a: 0.35 + random() * 0.6,
        layer,
      });
    }
  }
  // Five faint nebulae, fixed in world space.
  const nebulae = [];
  const nebulaColors = ['#1e5a6a', '#6a4a1e', '#274a7a', '#1e5a4a', '#5a2e3e'];
  for (let index = 0; index < 5; index += 1) {
    nebulae.push({
      x: 260 + random() * (WORLD.width - 520),
      y: 220 + random() * (WORLD.height - 440),
      r: 320 + random() * 320,
      color: nebulaColors[index % nebulaColors.length],
    });
  }

  const scoreLabel = cachedLabel('SCORE ');
  const dataLabel = cachedLabel('DATA ');
  const creditsLabel = cachedLabel('CREDITS ');
  const fuelLabel = cachedLabel('FUEL ');
  const hullLabel = cachedLabel('HULL ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, font, bold) {
    const key = `${size}|${font ?? FONT}|${bold ? 'b' : ''}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? '700 ' : ''}${size}px ${font ?? FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function camera(state, screen) {
    const ship = state.ship;
    // On the title screen the ship sits low-left of the panel, so the depot
    // and the gas giant stay in frame instead of hiding behind the panel.
    if (screen === SCREEN_TITLE) {
      return {
        x: Math.min(Math.max(ship.x - 250, 0), WORLD.width - VIEW.width),
        y: Math.min(Math.max(ship.y - 600, 0), WORLD.height - VIEW.height),
      };
    }
    return {
      x: Math.min(Math.max(ship.x - VIEW.width / 2, 0), WORLD.width - VIEW.width),
      y: Math.min(Math.max(ship.y - VIEW.height / 2, 0), WORLD.height - VIEW.height),
    };
  }

  function drawStars(cam) {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, VIEW.width, VIEW.height);
    for (const nebula of nebulae) {
      const nx = nebula.x - cam.x * 0.55;
      const ny = nebula.y - cam.y * 0.55;
      if (nx < -nebula.r || nx > VIEW.width + nebula.r || ny < -nebula.r || ny > VIEW.height + nebula.r) continue;
      const gradient = context.createRadialGradient(nx, ny, 0, nx, ny, nebula.r);
      gradient.addColorStop(0, `${nebula.color}2e`);
      gradient.addColorStop(1, `${nebula.color}00`);
      context.fillStyle = gradient;
      context.fillRect(nx - nebula.r, ny - nebula.r, nebula.r * 2, nebula.r * 2);
    }
    for (const star of stars) {
      const factor = 0.25 + star.layer * 0.22;
      let sx = (star.x - cam.x * factor) % VIEW.width;
      let sy = (star.y - cam.y * factor) % VIEW.height;
      if (sx < 0) sx += VIEW.width;
      if (sy < 0) sy += VIEW.height;
      context.globalAlpha = star.a;
      context.fillStyle = star.layer === 2 ? '#dce8f2' : '#9ab4c8';
      context.beginPath();
      context.arc(sx, sy, star.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawPlanet(planet, cam, time) {
    const x = planet.x - cam.x;
    const y = planet.y - cam.y;
    if (x < -planet.radius - 140 || x > VIEW.width + planet.radius + 140
      || y < -planet.radius - 140 || y > VIEW.height + planet.radius + 140) return;
    // Atmosphere glow.
    const glow = context.createRadialGradient(x, y, planet.radius * 0.7, x, y, planet.radius * 1.9);
    glow.addColorStop(0, `${planet.glow}33`);
    glow.addColorStop(1, `${planet.glow}00`);
    context.fillStyle = glow;
    context.beginPath();
    context.arc(x, y, planet.radius * 1.9, 0, Math.PI * 2);
    context.fill();
    // Body.
    context.fillStyle = planet.base;
    context.beginPath();
    context.arc(x, y, planet.radius, 0, Math.PI * 2);
    context.fill();
    // Terminator: the night side, lit from the top-left.
    const shade = context.createRadialGradient(
      x - planet.radius * 0.55, y - planet.radius * 0.55, planet.radius * 0.2,
      x, y, planet.radius * 1.15,
    );
    shade.addColorStop(0, '#ffffff14');
    shade.addColorStop(0.55, '#00000000');
    shade.addColorStop(1, '#00000066');
    context.fillStyle = shade;
    context.beginPath();
    context.arc(x, y, planet.radius, 0, Math.PI * 2);
    context.fill();
    // Craters and surface marks.
    context.fillStyle = planet.dark;
    for (const crater of planet.craters) {
      const cx = x + Math.cos(crater.a) * crater.d * planet.radius;
      const cy = y + Math.sin(crater.a) * crater.d * planet.radius;
      context.globalAlpha = 0.55;
      context.beginPath();
      context.arc(cx, cy, crater.r * planet.radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // Bands: gas giant stripes, lava rivers, ocean swirls, jungle canopy.
    context.strokeStyle = planet.light;
    context.globalAlpha = 0.28;
    context.lineWidth = 3;
    for (let band = -2; band <= 2; band += 1) {
      const by = y + band * planet.radius * 0.34;
      const half = Math.sqrt(Math.max(0, planet.radius * planet.radius - (band * planet.radius * 0.34) ** 2));
      context.beginPath();
      context.arc(x, by, half, Math.PI * 1.08, Math.PI * 1.92);
      context.stroke();
    }
    context.globalAlpha = 1;
    // Ring for the gas giant.
    if (planet.ring) {
      context.strokeStyle = '#e8c890';
      context.globalAlpha = 0.65;
      context.lineWidth = 7;
      context.beginPath();
      context.ellipse(x, y, planet.radius * 1.65, planet.radius * 0.42, -0.32, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
    }
    // Surveyed planets wear a survey ring; unscanned ones pulse gently.
    if (planet.surveyed) {
      context.strokeStyle = PALETTE.good;
      context.lineWidth = 2;
      context.setLineDash([8, 6]);
      context.beginPath();
      context.arc(x, y, planet.radius + 10, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    } else if (!planet.scanned) {
      const pulse = 0.35 + 0.25 * Math.sin(time * 2 + planet.swirl);
      context.globalAlpha = pulse;
      context.strokeStyle = planet.glow;
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(x, y, planet.radius + 8, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
    }
    // Name plate, only while the world is comfortably in frame.
    if (x > 60 && x < VIEW.width - 60 && y > 60 && y < VIEW.height - 60) {
      context.textBaseline = 'alphabetic';
      text(planet.name, x, y - planet.radius - 14, 15, PALETTE.text, 'center', FONT_MONO, true);
      const status = planet.surveyed ? 'SURVEYED ✓' : planet.scanned ? 'SCANNED — press E to sample' : planet.kind;
      text(status, x, y - planet.radius + planet.radius * 2 + 24, 11, planet.surveyed ? PALETTE.good : PALETTE.muted, 'center', FONT_MONO);
    }
  }

  function drawDepot(cam, time) {
    const x = DEPOT.x - cam.x;
    const y = DEPOT.y - cam.y;
    const blink = Math.floor(time * 2) % 2 === 0;
    context.strokeStyle = PALETTE.depot;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(x, y, DEPOT.radius, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.arc(x, y, DEPOT.radius * 0.55, 0, Math.PI * 2);
    context.stroke();
    for (let arm = 0; arm < 4; arm += 1) {
      const a = (arm * Math.PI) / 2 + 0.4;
      context.beginPath();
      context.moveTo(x + Math.cos(a) * DEPOT.radius * 0.55, y + Math.sin(a) * DEPOT.radius * 0.55);
      context.lineTo(x + Math.cos(a) * DEPOT.radius, y + Math.sin(a) * DEPOT.radius);
      context.stroke();
    }
    context.fillStyle = blink ? '#ffd27a' : PALETTE.depot;
    context.beginPath();
    context.arc(x, y, 6, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = PALETTE.depot;
    context.globalAlpha = 0.25;
    context.setLineDash([4, 8]);
    context.beginPath();
    context.arc(x, y, DEPOT.dockRadius, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;
    text('DEPOT · FUEL + REPAIR', x, y - DEPOT.radius - 14, 10, PALETTE.amber, 'center', FONT_MONO);
  }

  function drawAsteroids(state, cam) {
    context.fillStyle = '#5a6672';
    context.strokeStyle = '#7e8b98';
    context.lineWidth = 1.5;
    for (const rock of state.asteroids) {
      const x = rock.x - cam.x;
      const y = rock.y - cam.y;
      if (x < -60 || x > VIEW.width + 60 || y < -60 || y > VIEW.height + 60) continue;
      context.beginPath();
      for (let point = 0; point < rock.crags; point += 1) {
        const a = rock.phase + (point / rock.crags) * Math.PI * 2;
        const rr = rock.r * (0.78 + 0.22 * Math.sin(a * 3 + rock.phase));
        const px = x + Math.cos(a) * rr;
        const py = y + Math.sin(a) * rr;
        if (point === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.stroke();
    }
  }

  function drawParticles(state, cam) {
    for (const p of state.particles) {
      if (!p.active) continue;
      const x = p.x - cam.x;
      const y = p.y - cam.y;
      if (x < -80 || x > VIEW.width + 80 || y < -80 || y > VIEW.height + 80) continue;
      const fade = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'ring') {
        context.globalAlpha = fade * 0.8;
        context.strokeStyle = p.color;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(x, y, p.size + (1 - fade) * 90, 0, Math.PI * 2);
        context.stroke();
      } else {
        context.globalAlpha = fade;
        context.fillStyle = p.color;
        context.beginPath();
        context.arc(x, y, p.size * fade + 0.5, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  function drawShip(state, cam) {
    const ship = state.ship;
    const x = ship.x - cam.x;
    const y = ship.y - cam.y;
    // Blink while invulnerable after a hit.
    if (ship.invulnerable > 0 && Math.floor(ship.invulnerable * 12) % 2 === 0) return;
    context.save();
    context.translate(x, y);
    context.rotate(ship.angle);
    if (ship.thrusting) {
      const flicker = 0.75 + 0.25 * Math.sin(state.elapsed * 47);
      const flame = context.createLinearGradient(-12, 0, -34 * flicker, 0);
      flame.addColorStop(0, '#ffd27a');
      flame.addColorStop(0.5, '#e8a83c');
      flame.addColorStop(1, '#e5534b00');
      context.fillStyle = flame;
      context.beginPath();
      context.moveTo(-12, -5);
      context.lineTo(-34 * flicker, 0);
      context.lineTo(-12, 5);
      context.closePath();
      context.fill();
    }
    // The Kestrel: a long dart with swept wings and a survey dish.
    context.fillStyle = PALETTE.ship;
    context.strokeStyle = PALETTE.shipTrim;
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-6, -7);
    context.lineTo(-14, -13);
    context.lineTo(-10, -3);
    context.lineTo(-12, 0);
    context.lineTo(-10, 3);
    context.lineTo(-14, 13);
    context.lineTo(-6, 7);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = PALETTE.accent;
    context.beginPath();
    context.arc(6, 0, 3.4, 0, Math.PI * 2);
    context.fill();
    context.restore();
    // Scan / sample progress ring around the ship's work.
    const target = state.scanTarget ?? state.sampleTarget;
    if (target) {
      const progress = state.scanTarget ? state.scanProgress : state.sampleProgress;
      const tx = target.x - cam.x;
      const ty = target.y - cam.y;
      context.strokeStyle = PALETTE.scanRing;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(tx, ty, target.radius + 20, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      context.stroke();
      text(state.scanTarget ? 'SCANNING…' : 'SAMPLING…', tx, ty - target.radius - 34, 13, PALETTE.scanRing, 'center', FONT_MONO, true);
    }
    // Mouse beacon.
    if (state.navTarget) {
      const bx = state.navTarget.x - cam.x;
      const by = state.navTarget.y - cam.y;
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(bx, by, 10, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.moveTo(bx - 15, by);
      context.lineTo(bx - 6, by);
      context.moveTo(bx + 6, by);
      context.lineTo(bx + 15, by);
      context.moveTo(bx, by - 15);
      context.lineTo(bx, by - 6);
      context.moveTo(bx, by + 6);
      context.lineTo(bx, by + 15);
      context.stroke();
    }
  }

  function drawEdgeMarkers(state, cam) {
    // Keep markers out of the log panel (top right) and the minimap (bottom left).
    const inLogPanel = (cx, cy) => cx > VIEW.width - LOG_WIDTH - 34 && cy < 400;
    const inMinimap = (cx, cy) => cx < 240 && cy > 570;
    for (const planet of state.planets) {
      if (planet.surveyed) continue;
      const x = planet.x - cam.x;
      const y = planet.y - cam.y;
      if (x > 40 && x < VIEW.width - 40 && y > 70 && y < VIEW.height - 40) continue;
      const cx = Math.min(Math.max(x, 30), VIEW.width - 30);
      const cy = Math.min(Math.max(y, TOP_BAR + 22), VIEW.height - 30);
      if (inLogPanel(cx, cy) || inMinimap(cx, cy)) continue;
      const angle = Math.atan2(y - cy, x - cx);
      context.save();
      context.translate(cx, cy);
      context.rotate(angle);
      context.fillStyle = planet.glow;
      context.beginPath();
      context.moveTo(10, 0);
      context.lineTo(-7, -7);
      context.lineTo(-7, 7);
      context.closePath();
      context.fill();
      context.restore();
      text(planet.name, cx, cy + 20, 10, planet.glow, 'center', FONT_MONO, true);
    }
    // When the tanks run low, the depot gets a marker too.
    if (state.ship.fuel < 30) {
      const x = DEPOT.x - cam.x;
      const y = DEPOT.y - cam.y;
      if (x < 40 || x > VIEW.width - 40 || y < 70 || y > VIEW.height - 40) {
        const cx = Math.min(Math.max(x, 30), VIEW.width - 30);
        const cy = Math.min(Math.max(y, TOP_BAR + 22), VIEW.height - 30);
        text('⛽ DEPOT', cx, cy + 20, 10, PALETTE.amber, 'center', FONT_MONO, true);
      }
    }
  }

  function bar(x, y, width, height, fraction, color, label) {
    context.fillStyle = '#0a1224';
    context.fillRect(x, y, width, height);
    context.fillStyle = color;
    context.fillRect(x, y, width * Math.min(1, Math.max(0, fraction)), height);
    context.strokeStyle = PALETTE.panelLine;
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, width, height);
    text(label, x, y - 6, 10, PALETTE.muted, 'left', FONT_MONO);
  }

  function drawHud(state) {
    const ship = state.ship;
    context.fillStyle = '#0d1626e6';
    context.fillRect(0, 0, VIEW.width, TOP_BAR);
    context.fillStyle = PALETTE.panelLine;
    context.fillRect(0, TOP_BAR, VIEW.width, 1);
    context.textBaseline = 'alphabetic';
    text(scoreLabel(state.score.toLocaleString('en-US')), 16, 30, 20, PALETTE.text, 'left', FONT_MONO, true);
    text(dataLabel(`${state.surveyed}/7`), 170, 30, 20, state.surveyed === 7 ? PALETTE.good : PALETTE.amber, 'left', FONT_MONO, true);
    bar(300, 24, 150, 10, ship.fuel / FUEL.max, ship.fuel < 25 ? PALETTE.danger : PALETTE.accent, fuelLabel(`${Math.round(ship.fuel)}%`));
    bar(480, 24, 150, 10, ship.hull / HULL.max, ship.hull < 25 ? PALETTE.danger : PALETTE.good, hullLabel(`${Math.round(ship.hull)}%`));
    text(creditsLabel(`${state.credits} cr`), 700, 30, 18, PALETTE.amber, 'left', FONT_MONO, true);
    text(formatClock(state.elapsed), VIEW.width - 16, 30, 18, PALETTE.text, 'right', FONT_MONO, true);
    if (state.docked) text('DOCKED · refuelling + repairs', 660, 30, 11, PALETTE.good, 'left', FONT_MONO);
    // Warnings, blinking on the mission clock's beat.
    if (state.ship.fuel <= 0 && state.status === 'playing') {
      const blink = Math.floor(state.elapsed * 2) % 2 === 0;
      if (blink) text(`DRIFTING — ${Math.max(0, 10 - Math.floor(state.driftTimer))}s to lost`, VIEW.width / 2, 66, 14, PALETTE.danger, 'center', FONT_MONO, true);
    } else if (state.ship.fuel < 25 && state.status === 'playing') {
      text('FUEL LOW — find the depot or FROST', VIEW.width / 2, 66, 13, PALETTE.amber, 'center', FONT_MONO, true);
    }
    if (state.ship.hull < 25 && state.ship.hull > 0 && state.status === 'playing') {
      text('HULL CRITICAL', VIEW.width / 2, 86, 13, PALETTE.danger, 'center', FONT_MONO, true);
    }
  }

  function drawLog(state) {
    const panelX = VIEW.width - LOG_WIDTH - 14;
    const panelY = TOP_BAR + 12;
    const entries = state.log.slice(-6);
    const rowH = 15;
    // Wrap first, so the panel is exactly as tall as its lines.
    context.font = `11px ${FONT}`;
    const rows = entries.map((entry) => ({ entry, lines: wrapText(context, entry.text, LOG_WIDTH - 24).slice(0, 2) }));
    const panelH = 34 + rows.reduce((sum, row) => sum + rowH * (row.lines.length + 1) + 6, 0);
    context.fillStyle = '#0d1626cc';
    context.fillRect(panelX, panelY, LOG_WIDTH, panelH);
    context.strokeStyle = PALETTE.panelLine;
    context.lineWidth = 1;
    context.strokeRect(panelX + 0.5, panelY + 0.5, LOG_WIDTH, panelH);
    text('▸ DISCOVERY LOG', panelX + 12, panelY + 22, 13, PALETTE.accent, 'left', FONT_MONO, true);
    context.textBaseline = 'alphabetic';
    let y = panelY + 44;
    for (const row of rows) {
      text(row.entry.t, panelX + 12, y, 10, PALETTE.faint, 'left', FONT_MONO);
      for (let index = 0; index < row.lines.length; index += 1) {
        text(row.lines[index], panelX + 12, y + (index + 1) * rowH, 11, PALETTE.text, 'left', FONT);
      }
      y += rowH * (row.lines.length + 1) + 6;
    }
    // Nearest unsurveyed world, as a compass hint under the log.
    let nearest = null;
    let nearestDist = Infinity;
    for (const planet of state.planets) {
      if (planet.surveyed) continue;
      const d = Math.hypot(planet.x - state.ship.x, planet.y - state.ship.y);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = planet;
      }
    }
    if (nearest) {
      const hintY = panelY + panelH + 22;
      text(`NEAREST UNSURVEYED: ${nearest.name} · ${Math.round(nearestDist)}m`, panelX, hintY, 11, PALETTE.muted, 'left', FONT_MONO);
    }
  }

  function drawMinimap(state, cam) {
    const mapY = VIEW.height - MAP.height - 14;
    const sx = MAP.width / WORLD.width;
    const sy = MAP.height / WORLD.height;
    context.fillStyle = '#0d1626cc';
    context.fillRect(MAP.x, mapY, MAP.width, MAP.height);
    context.strokeStyle = PALETTE.panelLine;
    context.lineWidth = 1;
    context.strokeRect(MAP.x + 0.5, mapY + 0.5, MAP.width, MAP.height);
    for (const planet of state.planets) {
      context.fillStyle = planet.surveyed ? PALETTE.good : planet.glow;
      context.beginPath();
      context.arc(MAP.x + planet.x * sx, mapY + planet.y * sy, planet.surveyed ? 3.5 : 3, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = PALETTE.depot;
    context.fillRect(MAP.x + DEPOT.x * sx - 3, mapY + DEPOT.y * sy - 3, 6, 6);
    // The camera's window.
    context.strokeStyle = PALETTE.accent;
    context.strokeRect(MAP.x + cam.x * sx, mapY + cam.y * sy, VIEW.width * sx, VIEW.height * sy);
    // The ship.
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(MAP.x + state.ship.x * sx, mapY + state.ship.y * sy, 3.5, 0, Math.PI * 2);
    context.fill();
    text('CHART', MAP.x, mapY - 6, 10, PALETTE.muted, 'left', FONT_MONO);
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 640;
    const lineH = 30;
    const height = 150 + lines.length * lineH + 64;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = '#0d1626f2';
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent ?? PALETTE.panelLine;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, width - 2, height - 2);
    context.textBaseline = 'alphabetic';
    text(title, VIEW.width / 2, y + 72, 44, accent ?? PALETTE.text, 'center', FONT, true);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], VIEW.width / 2, y + 122 + index * lineH, 17, PALETTE.muted, 'center', FONT);
    }
    text(prompt, VIEW.width / 2, y + height - 34, 18, PALETTE.amber, 'center', FONT_MONO, true);
  }

  const TITLE_LINES = [
    'Survey all seven worlds of the Vela chart — scan them, then land a sample.',
    'Fuel is a decision: every burn costs, the depot refuels, FROST ice tops you up.',
    'WASD / arrows — thrust    E — scan / sample    Click — set a course beacon',
    'P — pause    M — sound    R — restart    Asteroids hurt. The dark is patient.',
    '',
  ];

  /** Paint one frame: the chart, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, muted) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const cam = camera(state, screen);
    drawStars(cam);
    drawDepot(cam, state.elapsed);
    for (const planet of state.planets) drawPlanet(planet, cam, state.elapsed);
    drawAsteroids(state, cam);
    drawParticles(state, cam);
    drawShip(state, cam);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = best > 0 ? `Best survey score: ${best.toLocaleString('en-US')}` : 'No survey flown yet — the chart is waiting.';
      drawPanel('VELA SURVEY', TITLE_LINES, 'Press Enter or click to launch  ·  SS KESTREL', PALETTE.accent);
      context.textBaseline = 'alphabetic';
      text('DEEP CHART SURVEY · SEVEN WORLDS · ONE SHIP', VIEW.width / 2, VIEW.height - 24, 12, PALETTE.muted, 'center', FONT_MONO);
      return;
    }
    drawHud(state);
    drawLog(state);
    drawMinimap(state, cam);
    drawEdgeMarkers(state, cam);
    if (muted) text('MUTED', VIEW.width - 16, VIEW.height - 14, 11, PALETTE.faint, 'right', FONT_MONO);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The chart will wait for you.'], 'Press P to resume', PALETTE.text);
    } else if (screen === SCREEN_OVER) {
      if (state.status === 'complete') {
        const lines = [
          `Final score ${state.score.toLocaleString('en-US')}  ·  survey bonus +${state.finalBonus}`,
          `Worlds surveyed 7/7  ·  credits earned ${state.credits} cr  ·  ${formatClock(state.elapsed)}`,
          `Hull ${Math.round(state.ship.hull)}%  ·  fuel ${Math.round(state.ship.fuel)}% on return`,
          'Last finds:',
          ...state.log.slice(-3).map((entry) => {
            const line = `${entry.t} — ${entry.text}`;
            return line.length > 62 ? `  ${line.slice(0, 59)}…` : `  ${line}`;
          }),
        ];
        drawPanel('MISSION COMPLETE', lines, 'Press Enter or R to fly again', PALETTE.good);
      } else {
        const lines = [
          state.endReason,
          `Worlds surveyed ${state.surveyed}/7  ·  score ${state.score.toLocaleString('en-US')}  ·  credits ${state.credits} cr`,
          `Survey time ${formatClock(state.elapsed)}`,
        ];
        drawPanel('KESTREL LOST', lines, 'Press Enter or R to fly again', PALETTE.danger);
      }
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, camera };
}
