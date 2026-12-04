// VELA SURVEY — every tuning number and colour in one place.
// The world is a fixed 3200x1800 star chart; the camera shows a 1280x720
// window of it. No rule below depends on the screen size.

export const WORLD = { width: 3200, height: 1800 };
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One mission day, in seconds of play, for the SOL clock. */
export const SOL_SECONDS = 90;

export const SHIP = {
  radius: 14,
  /** Thrust acceleration, px/s^2, at full stick. */
  thrust: 430,
  /** Top speed the engines will hold, px/s. */
  maxSpeed: 390,
  /** Gentle drag so the ship drifts instead of sliding forever. */
  drag: 0.12,
  /** Fuel burned per second at full thrust. */
  fuelBurn: 3.2,
  /** Hull lost on an asteroid hit. */
  hitDamage: 11,
  /** Seconds of mercy after a hit before the next one can land. */
  invulnerable: 1.2,
};

export const FUEL = { max: 100, start: 100 };
export const HULL = { max: 100, start: 100 };

/** How close the ship must be to a planet to scan or sample it. */
export const SCAN_RANGE = 110;
/** Seconds a scan takes while the ship holds station in range. */
export const SCAN_SECONDS = 1.1;
/** Seconds a surface sample takes once a planet is scanned. */
export const SAMPLE_SECONDS = 0.8;

export const SCORE = {
  scan: 25,
  survey: 150,
  completeBonus: 500,
};

export const DEPOT = {
  x: 1600,
  y: 900,
  radius: 46,
  /** Radius inside which the depot refuels and repairs. */
  dockRadius: 230,
  refuelRate: 26,
  repairRate: 12,
};

/** Seconds of empty tanks before the ship is declared lost in the dark. */
export const DRIFT_LIMIT = 10;

/** Asteroids in the belt: count, sizes, drift. */
export const BELT = { count: 26, minRadius: 12, maxRadius: 34, maxDrift: 14 };

/** The seven worlds worth reaching. Positions are anchors; the seed jitters them. */
export const PLANETS = [
  {
    id: 'ember', name: 'EMBER', kind: 'Lava world',
    x: 480, y: 330, radius: 62,
    base: '#c2452d', dark: '#7e2418', light: '#f08a3c', glow: '#ff7a3c',
    resource: 'Magma ore', credits: 180,
    find: 'Rivers of molten rock — magma ore veins mapped, worth a fortune back home.',
  },
  {
    id: 'tide', name: 'TIDE', kind: 'Ocean world',
    x: 2650, y: 380, radius: 74,
    base: '#2a7fa8', dark: '#174a66', light: '#7fd4e8', glow: '#4fc3e8',
    resource: 'Abyssal brine', credits: 150,
    find: 'A world with no land at all. The brine holds rare salts — and something moving below.',
  },
  {
    id: 'frost', name: 'FROST', kind: 'Ice world',
    x: 2820, y: 1420, radius: 66,
    base: '#bcd8e8', dark: '#7fa8c4', light: '#ffffff', glow: '#a8d8f0',
    resource: 'Water ice', credits: 120,
    find: 'Glaciers of clean water ice. Tanks topped up — this ice is fuel, out here.',
    fuelBonus: 35,
  },
  {
    id: 'dune', name: 'DUNE', kind: 'Desert world',
    x: 560, y: 1480, radius: 70,
    base: '#c99a4a', dark: '#8a6528', light: '#eed28a', glow: '#e8b45a',
    resource: 'Silica glass', credits: 130,
    find: 'Dunes like frozen waves. The sand fuses into flawless silica glass.',
  },
  {
    id: 'verdant', name: 'VERDANT', kind: 'Jungle world',
    x: 1520, y: 260, radius: 78,
    base: '#3f8a4a', dark: '#1f5429', light: '#8ad47a', glow: '#6ac45a',
    resource: 'Xenoflora', credits: 200,
    find: 'A green so dense it hums. Spore samples glow in the dark — new biology, whole.',
  },
  {
    id: 'giant', name: 'GIANT', kind: 'Gas giant',
    x: 2350, y: 1120, radius: 108,
    base: '#c98a5a', dark: '#8a5a34', light: '#f0c08a', glow: '#e8a86a',
    resource: 'Helium-3', credits: 220,
    ring: true,
    find: 'Storms bigger than moons. Skimming its clouds pulls helium-3 — and a view to die for.',
  },
  {
    id: 'anomaly', name: 'ANOMALY', kind: 'Ruined world',
    x: 920, y: 860, radius: 58,
    base: '#5a6a7a', dark: '#2e3844', light: '#9ab4c8', glow: '#8ad8c8',
    resource: 'Relic alloy', credits: 260,
    find: 'Not a planet — a machine, dead a million years. Its alloy should not exist. It does.',
  },
];

export const PALETTE = {
  backdrop: '#070b16',
  deep: '#0a1224',
  panel: '#0d1626',
  panelLine: '#1e3248',
  text: '#dce8f2',
  muted: '#7e97ab',
  faint: '#4a6175',
  accent: '#39c8d8',
  accentDim: '#1e7d8c',
  amber: '#e8a83c',
  danger: '#e5534b',
  good: '#5ac47a',
  ship: '#e8eef4',
  shipTrim: '#39c8d8',
  depot: '#e8a83c',
  scanRing: '#7de8f0',
};

export const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
export const FONT_MONO = '"SF Mono", "Cascadia Mono", Consolas, monospace';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'vela-survey.best';
