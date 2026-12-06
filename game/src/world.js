// The sector itself: what exists in the Vermilion Reach, and how it changes
// every 1/60 s step. The world owns the ship, the sites, the rocks, the storms,
// the pickups, the clock and the outcome — and nothing else. It returns an event
// bitmask each step so the main loop can play sounds and announce the news.

import {
  EVENT_CHARTED, EVENT_DOCKED, EVENT_HIT, EVENT_LOW_FUEL, EVENT_NONE,
  EVENT_OVER, EVENT_PICKUP, EVENT_STORM, EVENT_UNDOCKED, EVENT_UPGRADE,
  EVENT_WIN, HAZARD, MISSION, SHIP, STATION, WORLD,
} from './config.js';
import { createShip, stepShip, shipSpeed } from './ship.js';
import { createSites, HOME } from './planets.js';
import { updateScan } from './scan.js';
import { addLog, setBanner } from './log.js';

export {
  EVENT_CHARTED, EVENT_DOCKED, EVENT_HIT, EVENT_LOW_FUEL, EVENT_NONE,
  EVENT_OVER, EVENT_PICKUP, EVENT_STORM, EVENT_UNDOCKED, EVENT_UPGRADE,
  EVENT_WIN,
} from './config.js';

/** Build a fresh sector from `random` (seeded). */
export function createWorld(random) {
  const world = {
    random,
    state: null,
  };

  function reset() {
    const sites = createSites(random);
    const ship = createShip(STATION.x, STATION.y - 90);
    world.state = {
      time: 0,
      clock: MISSION.clock,
      ship,
      sites,
      home: { ...HOME },
      credits: MISSION.startCredits,
      ore: 0,
      data: 0,
      charted: 0,
      upgrades: { longRange: false, scoop: false },
      log: [],
      banner: null,
      scan: { site: null, progress: 0, pulse: 0 },
      navTarget: null,
      docked: false,
      dockedTime: 0,
      undockGrace: 0,
      inStorm: false,
      outcome: null,
      outcomeText: '',
      stats: { scans: 0, pickups: 0, distance: 0, hits: 0 },
      lowFuelWarned: false,
      stormWarned: false,
      rocks: makeRocks(random, sites),
      storms: makeStorms(random),
      pickups: makePickups(random, sites),
      particles: [],
      // Sky dressing, rolled once per sector: nebula blobs and three star layers.
      sky: makeSky(random),
    };
    addLog(world.state, 'Survey launched from Kestrel Station. Chart all 12 sites, then come home.', 'info');
    addLog(world.state, 'WASD thrust · Space brake · E scan · M map · click sets a nav target.', 'info');
  }

  /**
   * Advance the sector one fixed step. `input` is { thrust:{x,y}, brake, scan,
   * nav } where nav is a world-space target or null. Returns an event bitmask.
   * When the ship is docked, thrust input undocks it; otherwise docking is
   * automatic when slow and close to the station.
   */
  function step(dt, input) {
    const s = world.state;
    if (s.outcome !== null) return EVENT_NONE;
    let events = EVENT_NONE;
    s.time += dt;
    s.clock -= dt;
    if (s.undockGrace > 0) s.undockGrace -= dt;
    const ship = s.ship;

    // --- storms drift, and hurt ---
    let inStorm = false;
    for (const storm of s.storms) {
      storm.x += storm.vx * dt;
      storm.y += storm.vy * dt;
      storm.spin += dt * 0.6;
      if (storm.x < 200 || storm.x > WORLD.width - 200) storm.vx *= -1;
      if (storm.y < 200 || storm.y > WORLD.height - 200) storm.vy *= -1;
      const d = Math.hypot(ship.x - storm.x, ship.y - storm.y);
      if (d < HAZARD.stormRadius) inStorm = true;
      else if (d < HAZARD.stormWarn && !s.stormWarned) {
        s.stormWarned = true;
        addLog(s, 'Solar storm on the scope — keep clear, it strips hull.', 'warn');
        setBanner(s, 'SOLAR STORM WARNING', 'The storm front is closing on your position.', 6);
        events |= EVENT_STORM;
      }
    }
    if (inStorm) {
      ship.hull -= HAZARD.stormDamage * dt;
      if (!s.inStorm) {
        s.inStorm = true;
        addLog(s, 'Inside the storm — hull taking damage! Get clear!', 'warn');
      }
    } else {
      s.inStorm = false;
    }

    // --- docked life: refuel, repair, sell, then wait for a thrust to leave ---
    if (s.docked) {
      s.dockedTime += dt;
      ship.thrusting = false;
      ship.braking = false;
      if (input.thrust.x !== 0 || input.thrust.y !== 0) {
        s.docked = false;
        s.undockGrace = 2; // a departing ship cannot re-dock for two seconds
        ship.vy = -140;
        addLog(s, 'Undocked. Survey on.', 'info');
        events |= EVENT_UNDOCKED;
      } else {
        if (ship.fuel < SHIP.fuel && s.credits > 0) {
          const want = Math.min(STATION.refuelRate * dt, SHIP.fuel - ship.fuel);
          const afford = Math.min(want, s.credits / STATION.refuelCost);
          ship.fuel += afford;
          s.credits -= afford * STATION.refuelCost;
        }
        if (ship.hull < SHIP.hull && s.credits > 0) {
          const want = Math.min(STATION.repairRate * dt, SHIP.hull - ship.hull);
          const afford = Math.min(want, s.credits / STATION.repairCost);
          ship.hull += afford;
          s.credits -= afford * STATION.repairCost;
        }
        if (s.ore > 0 || s.data > 0) {
          const sale = Math.floor(s.ore) * STATION.orePrice + Math.floor(s.data) * STATION.dataPrice;
          if (sale > 0) {
            s.credits += sale;
            addLog(s, `Sold cargo at Kestrel Station: +${sale} credits.`, 'pickup');
            s.ore = 0;
            s.data = 0;
          }
        }
      }
      // A docked ship does not fly, scan or drift.
      finishStep(s, dt, events);
      return checkOutcome(s, events);
    }

    // --- flight ---
    const prevX = ship.x;
    const prevY = ship.y;
    stepShip(ship, input.thrust, input.brake, dt);
    s.stats.distance += Math.hypot(ship.x - prevX, ship.y - prevY);

    if (ship.thrusting) {
      ship.fuel = Math.max(0, ship.fuel - SHIP.thrustBurn * dt);
      spawnExhaust(s);
    }
    if (ship.braking) ship.fuel = Math.max(0, ship.fuel - SHIP.brakeBurn * dt);

    // Fuel scoop: slow refill while close to the star, once the Veil unlocks it.
    if (s.upgrades.scoop) {
      const dStar = Math.hypot(ship.x - WORLD.starX, ship.y - WORLD.starY);
      if (dStar < 650) ship.fuel = Math.min(SHIP.fuel, ship.fuel + 1.6 * dt);
    }

    if (ship.fuel <= MISSION.lowFuelAt && !s.lowFuelWarned) {
      s.lowFuelWarned = true;
      addLog(s, 'Fuel low — make for Kestrel Station or a fuel cache.', 'warn');
      events |= EVENT_LOW_FUEL;
    }
    if (ship.fuel > MISSION.lowFuelAt + 10) s.lowFuelWarned = false;

    // --- soft collision with planets: slide around them, never through them ---
    for (const site of s.sites) {
      const d = Math.hypot(ship.x - site.x, ship.y - site.y);
      const min = site.radius + SHIP.radius;
      if (d < min && d > 0.01) {
        const nx = (ship.x - site.x) / d;
        const ny = (ship.y - site.y) / d;
        ship.x = site.x + nx * min;
        ship.y = site.y + ny * min;
        const into = ship.vx * nx + ship.vy * ny;
        if (into < 0) {
          ship.vx -= into * nx * 1.4;
          ship.vy -= into * ny * 1.4;
        }
      }
    }

    // --- rocks: drifting hazards in the belt and comet field ---
    for (const rock of s.rocks) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.spin += rock.vr * dt;
      if (rock.x < 30 || rock.x > WORLD.width - 30) rock.vx *= -1;
      if (rock.y < 30 || rock.y > WORLD.height - 30) rock.vy *= -1;
      if (ship.invulnerable <= 0) {
        const d = Math.hypot(ship.x - rock.x, ship.y - rock.y);
        if (d < rock.r + SHIP.radius) {
          ship.hull -= HAZARD.rockHit;
          ship.invulnerable = SHIP.invulnerable;
          s.stats.hits += 1;
          const nx = (ship.x - rock.x) / (d || 1);
          const ny = (ship.y - rock.y) / (d || 1);
          ship.vx = nx * 180;
          ship.vy = ny * 180;
          addLog(s, `Rock strike — hull ${Math.max(0, Math.round(ship.hull))}.`, 'warn');
          spawnSparks(s, ship.x, ship.y);
          events |= EVENT_HIT;
        }
      }
    }

    // --- pickups: fuel cells and ore chunks ---
    for (const pickup of s.pickups) {
      if (pickup.taken) continue;
      pickup.bob += dt;
      const d = Math.hypot(ship.x - pickup.x, ship.y - pickup.y);
      if (d < SHIP.radius + 26) {
        pickup.taken = true;
        s.stats.pickups += 1;
        if (pickup.kind === 'fuel') {
          ship.fuel = Math.min(SHIP.fuel, ship.fuel + 25);
          addLog(s, 'Fuel cell recovered — +25 fuel.', 'pickup');
        } else {
          s.ore += 3;
          addLog(s, 'Ore chunk recovered — +3 ore.', 'pickup');
        }
        spawnSparks(s, pickup.x, pickup.y);
        events |= EVENT_PICKUP;
      }
    }

    // --- scanning ---
    events = updateScan(s, dt, input.scan, events);

    // --- docking: slow and close to the station (and not just departed) ---
    const dHome = Math.hypot(ship.x - STATION.x, ship.y - STATION.y);
    if (s.undockGrace <= 0 && dHome < STATION.dockRadius && shipSpeed(ship) < STATION.dockSpeed) {
      s.docked = true;
      s.dockedTime = 0;
      ship.vx = 0;
      ship.vy = 0;
      ship.thrusting = false;
      ship.braking = false;
      ship.x = STATION.x;
      ship.y = STATION.y - 90;
      addLog(s, 'Docked at Kestrel Station — refuelling, repairing, selling cargo.', 'info');
      events |= EVENT_DOCKED;
    }

    finishStep(s, dt, events);
    return checkOutcome(s, events);
  }

  /** Shared tail of a step: particles age, the banner expires, storms re-arm. */
  function finishStep(s, dt, events) {
    for (let i = s.particles.length - 1; i >= 0; i -= 1) {
      const p = s.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) s.particles.splice(i, 1);
    }
    if (s.banner && s.time > s.banner.until) s.banner = null;
    void events;
  }

  /** Win, destruction, drifting adrift, or the clock running out. */
  function checkOutcome(s, events) {
    if (s.charted >= MISSION.sitesToChart && s.docked) {
      s.outcome = 'win';
      s.outcomeText = 'Survey complete — all twelve sites charted, and the Kestrel is home.';
      addLog(s, 'SURVEY COMPLETE. The Vermilion Reach is charted.', 'chart');
      return events | EVENT_WIN;
    }
    if (s.ship.hull <= 0) {
      s.ship.hull = 0;
      s.outcome = 'destroyed';
      s.outcomeText = 'Hull breached. The Kestrel is lost to the Reach.';
      return events | EVENT_OVER;
    }
    if (s.ship.fuel <= 0 && shipSpeed(s.ship) < 8 && !s.docked) {
      s.outcome = 'adrift';
      s.outcomeText = 'Fuel exhausted, adrift between the stars. The survey ends here.';
      return events | EVENT_OVER;
    }
    if (s.clock <= 0) {
      s.clock = 0;
      s.outcome = 'timeout';
      s.outcomeText = 'The mission window closed with the survey unfinished.';
      return events | EVENT_OVER;
    }
    return events;
  }

  function spawnExhaust(s) {
    if (s.particles.length > 220) return;
    const ship = s.ship;
    const back = ship.angle + Math.PI;
    s.particles.push({
      x: ship.x + Math.cos(back) * 18,
      y: ship.y + Math.sin(back) * 18,
      vx: Math.cos(back) * 60 + (random.next() - 0.5) * 30,
      vy: Math.sin(back) * 60 + (random.next() - 0.5) * 30,
      life: 0.5,
      max: 0.5,
      size: 3 + random.next() * 3,
      color: random.next() < 0.5 ? '#ffb347' : '#ff7a3c',
    });
  }

  function spawnSparks(s, x, y) {
    for (let i = 0; i < 10; i += 1) {
      const a = random.angle();
      s.particles.push({
        x, y,
        vx: Math.cos(a) * 120,
        vy: Math.sin(a) * 120,
        life: 0.4,
        max: 0.4,
        size: 2 + random.next() * 2,
        color: '#f2c94c',
      });
    }
  }

  reset();
  // `api.state` always points at the current sector: reset() replaces it.
  const api = { state: world.state, step, reset: () => { reset(); api.state = world.state; } };
  return api;
}

/** Rocks cluster in the belt and the comet field, with a few loners elsewhere. */
function makeRocks(random, sites) {
  const clusters = sites.filter((s) => s.kind === 'belt' || s.kind === 'comet');
  const rocks = [];
  for (let i = 0; i < HAZARD.rockCount; i += 1) {
    const c = clusters[i % clusters.length];
    const a = random.angle();
    const d = random.range(0, c.radius + 60);
    rocks.push({
      x: clamp(c.x + Math.cos(a) * d, 60, WORLD.width - 60),
      y: clamp(c.y + Math.sin(a) * d, 60, WORLD.height - 60),
      vx: random.range(-14, 14),
      vy: random.range(-14, 14),
      r: random.range(7, 18),
      spin: random.angle(),
      vr: random.range(-0.6, 0.6),
      shade: random.range(0.4, 0.8),
    });
  }
  return rocks;
}

/** Two storm fronts that drift across the sector on slow, fixed headings. */
function makeStorms(random) {
  const storms = [];
  for (let i = 0; i < HAZARD.stormCount; i += 1) {
    const a = random.angle();
    storms.push({
      x: random.range(900, WORLD.width - 900),
      y: random.range(700, WORLD.height - 700),
      vx: Math.cos(a) * HAZARD.stormSpeed,
      vy: Math.sin(a) * HAZARD.stormSpeed,
      radius: HAZARD.stormRadius,
      spin: 0,
    });
  }
  return storms;
}

/** Fuel cells and ore chunks scattered through the sector, denser near the belt. */
function makePickups(random, sites) {
  const pickups = [];
  const belt = sites.find((s) => s.kind === 'belt');
  for (let i = 0; i < 26; i += 1) {
    const nearBelt = i < 10 && belt;
    const x = nearBelt
      ? clamp(belt.x + random.range(-260, 260), 80, WORLD.width - 80)
      : random.range(200, WORLD.width - 200);
    const y = nearBelt
      ? clamp(belt.y + random.range(-260, 260), 80, WORLD.height - 80)
      : random.range(200, WORLD.height - 200);
    pickups.push({
      x, y,
      kind: i % 3 === 0 ? 'fuel' : 'ore',
      taken: false,
      bob: random.range(0, Math.PI * 2),
    });
  }
  return pickups;
}

/** Nebula blobs and three parallax star layers, rolled once per sector.
 * Sky elements live in a 1600x1000 tile that wraps with the camera, so the
 * density of stars never changes no matter where the ship flies. */
function makeSky(random) {
  const nebulas = [];
  const nebColors = ['#ff7a3c', '#c2415a', '#1f6f7a', '#5a3d99', '#b84a6e'];
  for (let i = 0; i < 9; i += 1) {
    nebulas.push({
      x: random.range(0, 1600),
      y: random.range(0, 1000),
      r: random.range(420, 900),
      color: nebColors[i % nebColors.length],
      alpha: random.range(0.10, 0.22),
    });
  }
  const stars = [[], [], []];
  for (let layer = 0; layer < 3; layer += 1) {
    for (let i = 0; i < 130; i += 1) {
      stars[layer].push({
        x: random.range(0, 1600),
        y: random.range(0, 1000),
        r: random.range(0.6, 1.4 + layer * 0.5),
        tw: random.range(0, Math.PI * 2),
        warm: random.next() < 0.25,
      });
    }
  }
  return { nebulas, stars };
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
