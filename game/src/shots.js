// The screenshot scenes behind ?shot=cover|map|scan|survey. Each one plays the
// real rules forward from a fresh sector for a fixed number of steps, steered
// by a simple autopilot — seek the next target, brake to arrive, hold position
// to scan, steer around rocks and storms, refuel at the station when the tank
// runs low — so the frame is what a short game really looks like, and the same
// seed always gives the same frame.

import { EVENT_OVER, EVENT_WIN, STEP, STATION } from './config.js';
import { nearestUncharted } from './planets.js';
import { scanRangeFor } from './scan.js';
import { shipSpeed, steerToward } from './ship.js';
import { SCREEN_MAP, SCREEN_OVER, SCREEN_PLAY, SCREEN_WIN } from './render.js';

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best score to show. Unknown names stage the cover.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name === 'map') return stageMap(world);
  if (name === 'scan') return stageScan(world);
  if (name === 'survey') return stageSurvey(world);
  return stageCover(world, state);
}

/** Cover: scan the nearest site, then thrust past the ringed gas giant Aurelia. */
function stageCover(world, state) {
  const aurelia = state.sites.find((s) => s.id === 'aurelia');
  let scanned = false;
  let phase = 'scan';
  for (let t = 0; t < 90; t += STEP) {
    const target = phase === 'scan' ? nearestUncharted(state.sites, state.ship.x, state.ship.y) : aurelia;
    if (phase === 'scan' && state.charted > 0) {
      scanned = true;
      phase = 'aurelia';
    }
    const input = pilot(state, target, phase === 'scan');
    const events = world.step(STEP, input);
    if (events & EVENT_OVER) break;
    if (scanned && phase === 'aurelia') {
      const d = Math.hypot(state.ship.x - aurelia.x, state.ship.y - aurelia.y);
      if (d < 340) break;
    }
  }
  return { screen: SCREEN_PLAY, best: 0 };
}

/** Map: chart five sites, then open the sector map over the living sector. */
function stageMap(world) {
  const state = world.state;
  for (let t = 0; t < 300; t += STEP) {
    if (state.charted >= 5) break;
    const input = pilot(state, pickTarget(state), true);
    const events = world.step(STEP, input);
    if (events & (EVENT_OVER | EVENT_WIN)) break;
  }
  return { screen: SCREEN_MAP, best: 0 };
}

/** Scan: fly to the ocean world Pelagia and freeze mid-scan, pulse rings out. */
function stageScan(world) {
  const state = world.state;
  const pelagia = state.sites.find((s) => s.id === 'pelagia');
  for (let t = 0; t < 120; t += STEP) {
    const input = pilot(state, pelagia, true);
    const events = world.step(STEP, input);
    if (events & (EVENT_OVER | EVENT_WIN)) break;
    if (state.scan.site === pelagia && state.scan.progress >= 0.55) break;
  }
  return { screen: SCREEN_PLAY, best: 0 };
}

/** Survey: chart all twelve, refuel as needed, come home and dock — the win. */
function stageSurvey(world) {
  const state = world.state;
  for (let t = 0; t < 590; t += STEP) {
    if (state.outcome === 'win') break;
    const input = pilot(state, pickTarget(state), true);
    const events = world.step(STEP, input);
    if (events & EVENT_OVER) break;
  }
  return { screen: state.outcome === 'win' ? SCREEN_WIN : SCREEN_OVER, best: 0 };
}

/**
 * Where the autopilot wants to go next: the station when the tank is low,
 * otherwise the nearest uncharted site; once the survey is done, home.
 */
function pickTarget(state) {
  if (state.charted >= 12) return state.home;
  if (state.ship.fuel < 35 && !state.docked) return state.home;
  return nearestUncharted(state.sites, state.ship.x, state.ship.y);
}

/**
 * One autopilot step: seek the target with arrival braking, hold still to
 * scan when inside the scan ring, steer around rocks and storms, and wait
 * docked until the tank is full. Returns a world-step input.
 */
function pilot(state, target, allowScan) {
  const ship = state.ship;
  const input = { thrust: { x: 0, y: 0 }, brake: false, scan: false };

  if (state.docked) {
    // Wait for a full tank (or an empty purse), then leave.
    if (ship.fuel >= 95 || state.credits <= 0) {
      input.thrust = { x: 0, y: -1 };
    }
    return input;
  }

  const isHome = target && target.id === 'home';
  const tx = isHome ? STATION.x : target.x;
  const ty = isHome ? STATION.y - 90 : target.y;
  const dist = Math.hypot(tx - ship.x, ty - ship.y);

  // Hold position and scan once inside the ring of a survey target.
  if (!isHome && allowScan && target) {
    const range = scanRangeFor(target, state.upgrades);
    if (dist - target.radius < range) {
      if (shipSpeed(ship) > 60) {
        input.brake = true;
      } else {
        const hold = steerToward(ship, ship.x, ship.y, 40);
        input.thrust = { x: hold.x, y: hold.y };
        input.brake = hold.brake;
        input.scan = true;
      }
      return input;
    }
  }

  // Seek, slower when the target is close or when docking.
  const maxSpeed = isHome ? (dist < 500 ? 130 : 300) : 360;
  const steer = steerToward(ship, tx, ty, maxSpeed);
  let sx = steer.x;
  let sy = steer.y;
  input.brake = steer.brake;

  // Avoidance: push away from rocks ahead and out of storms on the path.
  const avoid = avoidance(state);
  sx += avoid.x;
  sy += avoid.y;
  const len = Math.hypot(sx, sy);
  if (len > 0.01) input.thrust = { x: sx / len, y: sy / len };

  // Brake hard when barrelling into the dock.
  if (isHome && dist < 200 && shipSpeed(ship) > 90) {
    input.thrust = { x: 0, y: 0 };
    input.brake = true;
  }
  return input;
}

/** A steering push away from nearby rocks and storm fronts on the flight path. */
function avoidance(state) {
  const ship = state.ship;
  let ax = 0;
  let ay = 0;
  const speed = Math.max(shipSpeed(ship), 120);
  const aheadX = ship.x + (ship.vx / speed) * 160;
  const aheadY = ship.y + (ship.vy / speed) * 160;
  for (const rock of state.rocks) {
    const d = Math.hypot(rock.x - aheadX, rock.y - aheadY);
    if (d < rock.r + 110) {
      const push = (rock.r + 110 - d) / (rock.r + 110);
      ax += ((aheadX - rock.x) / (d || 1)) * push * 1.6;
      ay += ((aheadY - rock.y) / (d || 1)) * push * 1.6;
    }
  }
  for (const storm of state.storms) {
    const d = Math.hypot(storm.x - ship.x, storm.y - ship.y);
    if (d < storm.radius + 160) {
      const push = (storm.radius + 160 - d) / (storm.radius + 160);
      ax += ((ship.x - storm.x) / (d || 1)) * push * 1.4;
      ay += ((ship.y - storm.y) / (d || 1)) * push * 1.4;
    }
  }
  // Keep the avoidance push from overpowering the seek direction entirely.
  const len = Math.hypot(ax, ay);
  if (len > 1) {
    ax /= len;
    ay /= len;
  }
  return { x: ax, y: ay };
}
