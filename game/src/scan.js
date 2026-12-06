// Scanning: the survey instrument. Hold position inside a site's scan ring and
// hold E (or keep the scan key down) while the pulse runs. Leaving the ring
// pauses the pulse rather than resetting it, so a scan can be finished in two
// passes — but the clock never pauses.

import { EVENT_CHARTED, EVENT_UPGRADE, SCAN } from './config.js';
import { addLog, setBanner } from './log.js';

/** How far out a site can be scanned from, with upgrades applied. */
export function scanRangeFor(site, upgrades) {
  return site.radius + SCAN.baseRange + (upgrades.longRange ? SCAN.longRangeBonus : 0);
}

/**
 * Advance the scan by dt. `wantScan` is true while the player holds the scan
 * key; `state` carries ship, sites and upgrades. Returns an event bitmask
 * (EVENT_CHARTED / EVENT_UPGRADE) — the world turns those into sound and score.
 * This module owns the scan state and the charting payoff; the world owns the
 * win check that follows a chart.
 */
export function updateScan(state, dt, wantScan, events) {
  const scan = state.scan;
  const ship = state.ship;

  // Find the closest uncharted site inside its scan ring.
  let target = null;
  let targetDist = Infinity;
  for (const site of state.sites) {
    if (site.charted) continue;
    const d = Math.hypot(site.x - ship.x, site.y - ship.y) - site.radius;
    if (d < scanRangeFor(site, state.upgrades) && d < targetDist) {
      target = site;
      targetDist = d;
    }
  }

  if (target && wantScan && state.outcome === null) {
    if (scan.site !== target) {
      scan.site = target;
      scan.progress = 0;
    }
    scan.progress += dt / SCAN.time;
    scan.pulse = (scan.pulse + dt * 2.2) % 1;
    if (scan.progress >= 1) {
      scan.progress = 0;
      scan.site = null;
      return chartSite(state, target, events);
    }
  } else if (scan.site) {
    // Not scanning right now: the pulse holds while the target stays in the
    // ring, and fades away if the ship drifts out of it.
    if (!target || target !== scan.site) {
      scan.progress = Math.max(0, scan.progress - dt * 0.1);
      if (scan.progress === 0) scan.site = null;
    }
  }
  return events;
}

/** Apply a completed chart: bank the yields, log it, banner it, unlock upgrades. */
function chartSite(state, site, events) {
  site.charted = true;
  state.charted += 1;
  state.data += site.data;
  state.ore += site.ore;
  state.ship.fuel = Math.min(100, state.ship.fuel + site.fuel);
  state.credits += 30 + site.data;
  state.stats.scans += 1;

  const yields = [];
  if (site.data) yields.push(`+${site.data} data`);
  if (site.ore) yields.push(`+${site.ore} ore`);
  if (site.fuel) yields.push(`+${site.fuel} fuel`);
  addLog(state, `Charted ${site.name} — ${site.blurb} (${yields.join(', ')})`, 'chart');
  setBanner(state, `DISCOVERY — ${site.name.toUpperCase()}`, site.blurb);

  if (site.upgrade === 'longRange' && !state.upgrades.longRange) {
    state.upgrades.longRange = true;
    addLog(state, 'Upgrade: Long-Range Scanner — scan ring widened.', 'upgrade');
    events |= EVENT_UPGRADE;
  }
  if (site.upgrade === 'scoop' && !state.upgrades.scoop) {
    state.upgrades.scoop = true;
    addLog(state, 'Upgrade: Fuel Scoop — refuel slowly near the star.', 'upgrade');
    events |= EVENT_UPGRADE;
  }
  return events | EVENT_CHARTED;
}
