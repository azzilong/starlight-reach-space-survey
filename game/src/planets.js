// The twelve survey sites of the Vermilion Reach: what each one is, what it
// pays, and where it sits. Positions are hand-placed so the sector map reads
// well — inner, middle and outer rings around the star — then jittered by the
// seeded random source, so seed 1 always builds the same sector and a new seed
// shuffles it a little without ever breaking the layout.

import { WORLD } from './config.js';

/**
 * One site definition. `kind` drives how the renderer draws it; `data`, `ore`
 * and `fuel` are what a completed scan banks; `blurb` is the discovery-log
 * line the player reads when the scan lands; `upgrade` names the unlock an
 * anomaly hands over when it is charted.
 */
export const SITE_DEFS = [
  { id: 'aurelia', name: 'Aurelia', kind: 'gas', x: 3950, y: 620, radius: 96, data: 64, ore: 6, fuel: 0,
    color: '#e8a34c', dark: '#7a4a1e', glow: '#ffb347',
    blurb: 'Ringed gas giant — helium rain and a storm wider than a moon.' },
  { id: 'glacies', name: 'Glacies', kind: 'ice', x: 1150, y: 480, radius: 62, data: 52, ore: 2, fuel: 26,
    color: '#bfe6f5', dark: '#5d8aa8', glow: '#9fdcf2',
    blurb: 'Ice world — subglacial ocean venting fuel-rich vapour.' },
  { id: 'ember', name: 'Ember Dune', kind: 'desert', x: 3150, y: 1150, radius: 58, data: 44, ore: 8, fuel: 0,
    color: '#d8a05a', dark: '#8a5a28', glow: '#e8b878',
    blurb: 'Desert world — glass dunes and buried ore seams.' },
  { id: 'pelagia', name: 'Pelagia', kind: 'ocean', x: 1750, y: 2350, radius: 66, data: 58, ore: 0, fuel: 0,
    color: '#3f8fd2', dark: '#144a7a', glow: '#6db3e8',
    blurb: 'Ocean world — a single sea, deep and strangely warm.' },
  { id: 'shatter', name: 'The Shatter', kind: 'belt', x: 3400, y: 2650, radius: 130, data: 40, ore: 14, fuel: 0,
    color: '#9a94a8', dark: '#4c4757', glow: '#b8b2c8',
    blurb: 'Asteroid belt — the wreckage of a planet that never formed.' },
  { id: 'meridian', name: 'Meridian Derelict', kind: 'derelict', x: 1950, y: 1050, radius: 46, data: 48, ore: 4, fuel: 0,
    color: '#b9c4d6', dark: '#4a5568', glow: '#d6e2f2',
    blurb: 'Derelict station — dead for a century, logs intact.' },
  { id: 'maw', name: 'The Maw', kind: 'anomaly', x: 700, y: 2400, radius: 70, data: 72, ore: 0, fuel: 0,
    color: '#8a5cf6', dark: '#2c1155', glow: '#b18cff', upgrade: 'longRange',
    blurb: 'Anomaly — a wound in space that hums in prime numbers. Long-range scanner unlocked.' },
  { id: 'verdant', name: 'Verdant', kind: 'jungle', x: 2950, y: 2050, radius: 60, data: 56, ore: 2, fuel: 0,
    color: '#4caf6d', dark: '#1e5c34', glow: '#7be495',
    blurb: 'Jungle world — chlorophyll readings off every scale.' },
  { id: 'cinder', name: 'Cinder', kind: 'volcanic', x: 4300, y: 1950, radius: 56, data: 50, ore: 10, fuel: 0,
    color: '#c2502e', dark: '#571708', glow: '#ff7a3c',
    blurb: 'Volcanic world — rivers of lava, veins of rare ore.' },
  { id: 'choir', name: 'Pale Choir', kind: 'comet', x: 900, y: 1500, radius: 120, data: 46, ore: 6, fuel: 22,
    color: '#cfe8ff', dark: '#5a7a99', glow: '#d6ecff',
    blurb: 'Comet field — a hundred frozen voices, rich in volatiles.' },
  { id: 'halo', name: 'Halo Array', kind: 'ring', x: 2600, y: 800, radius: 52, data: 60, ore: 0, fuel: 0,
    color: '#e8d27a', dark: '#6b5a1e', glow: '#f2e29a',
    blurb: 'Ancient ring — a structure older than the Reach itself.' },
  { id: 'veil', name: 'The Veil', kind: 'nebula', x: 1500, y: 2900, radius: 110, data: 68, ore: 0, fuel: 0,
    color: '#c26bd8', dark: '#3d1155', glow: '#e09aff', upgrade: 'scoop',
    blurb: 'Nebula anomaly — the cloud itself is fuel. Fuel scoop unlocked.' },
];

/** The home station, charted from the start: where the survey begins and ends. */
export const HOME = { id: 'home', name: 'Kestrel Station', kind: 'station', x: 2400, y: 2050, radius: 40 };

/** Build the sector's sites from the definitions, jittered by the seed. */
export function createSites(random) {
  return SITE_DEFS.map((def) => ({
    ...def,
    x: clamp(def.x + random.range(-70, 70), 220, WORLD.width - 220),
    y: clamp(def.y + random.range(-70, 70), 220, WORLD.height - 220),
    charted: false,
    // Pre-rolled surface marks so each planet keeps its own face every frame.
    marks: Array.from({ length: def.kind === 'gas' ? 0 : 14 }, () => ({
      a: random.angle(),
      d: random.range(0.15, 0.85),
      r: random.range(3, 11),
      shade: random.range(0.5, 1),
    })),
    seed: random.next(),
  }));
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/** The nearest uncharted site to a point, or null when the survey is done. */
export function nearestUncharted(sites, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const site of sites) {
    if (site.charted) continue;
    const d = Math.hypot(site.x - x, site.y - y);
    if (d < bestD) {
      bestD = d;
      best = site;
    }
  }
  return best;
}

/** Distance from a point to the closest site of any kind (charted or not). */
export function nearestSite(sites, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const site of sites) {
    const d = Math.hypot(site.x - x, site.y - y);
    if (d < bestD) {
      bestD = d;
      best = site;
    }
  }
  return { site: best, dist: bestD };
}
