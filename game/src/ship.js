// The Kestrel's flight model: thrust changes velocity, velocity carries, and
// space itself barely slows you down. That drift is the whole game — every burn
// costs fuel, every approach needs a braking burn, and a stopped ship is a ship
// that spent fuel to stop.

import { SHIP, WORLD } from './config.js';

/** A fresh ship, parked at the home station, nose pointing up-sector. */
export function createShip(x, y) {
  return {
    x, y,
    vx: 0, vy: 0,
    angle: -Math.PI / 2,
    thrusting: false,
    braking: false,
    fuel: SHIP.fuel,
    hull: SHIP.hull,
    invulnerable: 0,
  };
}

/**
 * One physics step. `thrust` is a unit vector (or {x:0, y:0} for no thrust);
 * `brake` damps velocity toward zero. Returns nothing — the ship is mutated —
 * and the caller reads ship.thrusting / ship.braking for fuel burn and sound.
 */
export function stepShip(ship, thrust, brake, dt) {
  ship.thrusting = thrust.x !== 0 || thrust.y !== 0;
  ship.braking = brake && !ship.thrusting;

  if (ship.thrusting) {
    ship.vx += thrust.x * SHIP.accel * dt;
    ship.vy += thrust.y * SHIP.accel * dt;
    ship.angle = turnToward(ship.angle, Math.atan2(thrust.y, thrust.x), 7 * dt);
  } else if (ship.braking) {
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 1) {
      const cut = Math.min(speed, SHIP.brakeAccel * dt);
      ship.vx -= (ship.vx / speed) * cut;
      ship.vy -= (ship.vy / speed) * cut;
    }
  }

  // A whisper of drag keeps a coasting ship from drifting forever at full speed.
  const drag = 1 - SHIP.drag * dt;
  ship.vx *= drag;
  ship.vy *= drag;

  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // The sector has an edge: bounce off it softly instead of leaving the map.
  if (ship.x < 40) { ship.x = 40; ship.vx = Math.abs(ship.vx) * 0.4; }
  if (ship.x > WORLD.width - 40) { ship.x = WORLD.width - 40; ship.vx = -Math.abs(ship.vx) * 0.4; }
  if (ship.y < 40) { ship.y = 40; ship.vy = Math.abs(ship.vy) * 0.4; }
  if (ship.y > WORLD.height - 40) { ship.y = WORLD.height - 40; ship.vy = -Math.abs(ship.vy) * 0.4; }

  if (ship.invulnerable > 0) ship.invulnerable -= dt;
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

/**
 * Steering for a nav target or an autopilot: the thrust vector that chases a
 * desired velocity toward (tx, ty), slowing as the target nears so the ship
 * arrives instead of overshooting it. Returns { x, y, brake }.
 */
export function steerToward(ship, tx, ty, maxSpeed) {
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 12) return { x: 0, y: 0, brake: shipSpeed(ship) > 30 };
  // Arrive behaviour: wanted speed grows with distance, capped at maxSpeed.
  const wanted = Math.min(maxSpeed, 60 + dist * 0.45);
  const wx = (dx / dist) * wanted;
  const wy = (dy / dist) * wanted;
  const ax = wx - ship.vx;
  const ay = wy - ship.vy;
  const aLen = Math.hypot(ax, ay);
  if (aLen < 24) return { x: 0, y: 0, brake: false };
  return { x: ax / aLen, y: ay / aLen, brake: false };
}

/** Turn `angle` toward `target` by at most `step` radians, the short way round. */
function turnToward(angle, target, step) {
  let diff = target - angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= step) return target;
  return angle + Math.sign(diff) * step;
}
