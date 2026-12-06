// Starlight Reach — every tuning number and colour in one place, so a balance
// change never means hunting through the simulation. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, and the sector
// itself is much larger than one screen, so the camera follows the ship.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The Vermilion Reach in world units. The star sits near its centre, the home
 * station orbits just below it, and the twelve survey sites ring out from there. */
export const WORLD = { width: 4800, height: 3400, starX: 2400, starY: 1700 };

/** The survey vessel Kestrel: a light ship with real drift. Thrust is the only
 * way to change velocity; space itself barely slows you down. */
export const SHIP = {
  accel: 300,
  maxSpeed: 400,
  drag: 0.08,
  brakeAccel: 380,
  radius: 16,
  hull: 100,
  fuel: 100,
  thrustBurn: 2.4, // fuel per second of main thrust
  brakeBurn: 0.9, // fuel per second of braking
  invulnerable: 1.0, // seconds of grace after a rock strike
};

/** The mission: chart all twelve sites, then come home, inside the clock. */
export const MISSION = {
  clock: 600, // mission seconds on the clock at launch
  startCredits: 80,
  sitesToChart: 12,
  surveyFee: 30, // credits paid per charted site, on top of its data value
  lowFuelAt: 20, // fuel level that raises the low-fuel warning
};

/** Scanning: hold position inside a site's scan ring while the pulse runs. */
export const SCAN = {
  time: 2.4, // seconds for a full scan
  baseRange: 170, // plus the site's own radius
  longRangeBonus: 120, // added once the Maw anomaly unlocks the long-range suite
};

/** Kestrel Station: dock slow and close; fuel, repairs and sales happen here. */
export const STATION = {
  x: 2400,
  y: 2050,
  dockRadius: 130,
  dockSpeed: 70,
  refuelRate: 45, // fuel per second while docked
  refuelCost: 0.25, // credits per unit of fuel
  repairRate: 12, // hull per second while docked
  repairCost: 1, // credits per point of hull
  orePrice: 5, // credits per unit of ore sold
  dataPrice: 3, // credits per unit of data sold
};

/** Hazards: drifting rocks and two slow solar storms that cross the sector. */
export const HAZARD = {
  rockCount: 42,
  rockHit: 8, // hull lost on a rock strike
  stormCount: 2,
  stormRadius: 260,
  stormSpeed: 9,
  stormDamage: 3, // hull per second inside a storm
  stormWarn: 420, // distance at which the storm warning lights up
};

export const PALETTE = {
  spaceTop: '#04060f',
  spaceMid: '#0a0f26',
  spaceLow: '#1c0f2e',
  sunset: '#ff7a3c',
  sunsetSoft: '#c2415a',
  nebulaTeal: '#1f6f7a',
  nebulaViolet: '#5a3d99',
  panel: 'rgba(8, 14, 30, 0.78)',
  panelBorder: 'rgba(120, 170, 255, 0.35)',
  text: '#e8eefc',
  muted: '#93a3c4',
  gold: '#f2c94c',
  cyan: '#4fd8e8',
  green: '#7be495',
  red: '#ff5d5d',
  orange: '#ff9a3c',
  fuel: '#ffb347',
  hull: '#7be495',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Event bits a world step returns, so the main loop can play sounds and
 * announce what happened without the world knowing about audio or text. */
export const EVENT_NONE = 0;
export const EVENT_CHARTED = 1;
export const EVENT_PICKUP = 2;
export const EVENT_HIT = 4;
export const EVENT_STORM = 8;
export const EVENT_DOCKED = 16;
export const EVENT_UNDOCKED = 32;
export const EVENT_UPGRADE = 64;
export const EVENT_WIN = 128;
export const EVENT_OVER = 256;
export const EVENT_LOW_FUEL = 512;

/** Where the best survey score is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-reach.best';
