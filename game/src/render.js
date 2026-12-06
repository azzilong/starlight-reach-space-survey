// The renderer: everything the camera sees — the sunset nebula sky, the
// parallax starfield, the star, the twelve sites with their own faces, the
// station, the rocks and storms, the Kestrel with its thrust flame, scan
// pulses and particles — and then the screens (title, pause, win, game over)
// painted over it. One canvas, one fixed 1280x720 logical size.

import { FIELD, FONT, PALETTE, STATION, WORLD } from './config.js';
import { drawHud, drawSectorMap } from './hud.js';
import { scanRangeFor } from './scan.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_MAP = 'map';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WIN = 'win';
export const SCREEN_OVER = 'over';

/** Bind the canvas and return the draw function plus the camera helpers. */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const camera = { x: WORLD.starX, y: WORLD.starY };

  /** Keep the camera centred on the ship, clamped inside the sector. */
  function follow(state) {
    camera.x = clamp(state.ship.x, FIELD.width / 2 - 160, WORLD.width - FIELD.width / 2 + 160);
    camera.y = clamp(state.ship.y, FIELD.height / 2 - 120, WORLD.height - FIELD.height / 2 + 120);
  }

  /** Convert a client click into world coordinates through the camera. */
  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * FIELD.width;
    const sy = ((clientY - rect.top) / rect.height) * FIELD.height;
    return { x: sx + camera.x - FIELD.width / 2, y: sy + camera.y - FIELD.height / 2 };
  }

  function draw(state, screen, best) {
    ctx.clearRect(0, 0, FIELD.width, FIELD.height);
    if (screen === SCREEN_TITLE) {
      // The title drifts the camera slowly across the sector behind the text.
      camera.x = WORLD.starX + Math.sin(state.time * 0.05) * 500;
      camera.y = WORLD.starY + Math.cos(state.time * 0.04) * 300;
    } else {
      follow(state);
    }
    drawSky(ctx, state, camera);
    drawWorldObjects(ctx, state, camera, screen);
    if (screen === SCREEN_MAP) {
      // The map is the whole screen: the world behind it, dimmed, and the map
      // panel with its own log. The flight HUD stays out of the way.
      drawSectorMap(ctx, state);
      return;
    }
    drawHud(ctx, state, screen);
    if (screen === SCREEN_TITLE) drawTitle(ctx, state, best);
    else if (screen === SCREEN_PAUSED) drawPaused(ctx);
    else if (screen === SCREEN_WIN) drawEnd(ctx, state, best, true);
    else if (screen === SCREEN_OVER) drawEnd(ctx, state, best, false);
  }

  return { draw, follow, clientToWorld, camera };
}

/** The sky: gradient, nebula blobs and three star layers at three parallaxes. */
function drawSky(ctx, state, camera) {
  const g = ctx.createLinearGradient(0, 0, FIELD.width, FIELD.height);
  g.addColorStop(0, PALETTE.spaceTop);
  g.addColorStop(0.55, PALETTE.spaceMid);
  g.addColorStop(1, PALETTE.spaceLow);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  // The sunset side of the Reach: a warm glow that never moves with the ship.
  const sunset = ctx.createRadialGradient(1080, 90, 20, 1080, 90, 620);
  sunset.addColorStop(0, 'rgba(255, 122, 60, 0.34)');
  sunset.addColorStop(0.5, 'rgba(194, 65, 90, 0.16)');
  sunset.addColorStop(1, 'rgba(194, 65, 90, 0)');
  ctx.fillStyle = sunset;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  const sky = state.sky;
  for (const neb of sky.nebulas) {
    const px = mod(neb.x - camera.x * 0.12, 1600) - 160;
    const py = mod(neb.y - camera.y * 0.12, 1000) - 140;
    const r = neb.r * 0.5;
    if (px < -r || px > FIELD.width + r || py < -r || py > FIELD.height + r) continue;
    const ng = ctx.createRadialGradient(px, py, 0, px, py, r);
    ng.addColorStop(0, hexA(neb.color, neb.alpha));
    ng.addColorStop(1, hexA(neb.color, 0));
    ctx.fillStyle = ng;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }
  const parallaxes = [0.25, 0.5, 0.85];
  sky.stars.forEach((layer, li) => {
    const p = parallaxes[li];
    for (const star of layer) {
      const px = mod(star.x - camera.x * p, 1600) - 160;
      const py = mod(star.y - camera.y * p, 1000) - 140;
      if (px < -4 || px > FIELD.width + 4 || py < -4 || py > FIELD.height + 4) continue;
      const twinkle = 0.55 + 0.45 * Math.sin(state.time * 1.7 + star.tw);
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = star.warm ? '#ffd9a0' : '#dfe9ff';
      ctx.beginPath();
      ctx.arc(px, py, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.globalAlpha = 1;
}

/** Everything that lives in world coordinates, drawn through the camera.
 * `labels` is false on the title screen, where the big title text sits. */
function drawWorldObjects(ctx, state, camera, screen) {
  const labels = screen !== SCREEN_TITLE;
  const ox = FIELD.width / 2 - camera.x;
  const oy = FIELD.height / 2 - camera.y;
  ctx.save();
  ctx.translate(ox, oy);

  drawStar(ctx, state);
  for (const site of state.sites) drawSite(ctx, state, site, labels);
  drawStation(ctx, state, labels);
  for (const pickup of state.pickups) if (!pickup.taken) drawPickup(ctx, pickup, state.time);
  for (const rock of state.rocks) drawRock(ctx, rock);
  for (const storm of state.storms) drawStorm(ctx, storm, state.time);
  drawNavTarget(ctx, state);
  drawScan(ctx, state);
  drawShip(ctx, state);
  drawParticles(ctx, state);

  ctx.restore();
}

function drawStar(ctx, state) {
  const x = WORLD.starX;
  const y = WORLD.starY;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, 260);
  glow.addColorStop(0, 'rgba(255, 190, 90, 0.9)');
  glow.addColorStop(0.25, 'rgba(255, 122, 60, 0.35)');
  glow.addColorStop(1, 'rgba(255, 122, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 260, y - 260, 520, 520);
  const core = ctx.createRadialGradient(x - 8, y - 8, 0, x, y, 46);
  core.addColorStop(0, '#fff3c4');
  core.addColorStop(0.6, '#ffb347');
  core.addColorStop(1, '#ff7a3c');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(x, y, 46, 0, Math.PI * 2);
  ctx.fill();
}

/** One site, drawn by kind, lit from the direction of the star. */
function drawSite(ctx, state, site, labels) {
  const { x, y, radius: r } = site;
  // Scan ring for the nearest uncharted site, so the player can see the target.
  if (!site.charted) {
    const range = scanRangeFor(site, state.upgrades);
    ctx.strokeStyle = 'rgba(79, 216, 232, 0.18)';
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(x, y, r + range, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.save();
  ctx.translate(x, y);
  if (site.kind === 'gas') drawGasGiant(ctx, site);
  else if (site.kind === 'anomaly') drawAnomaly(ctx, site, state.time);
  else if (site.kind === 'nebula') drawNebulaSite(ctx, site, state.time);
  else if (site.kind === 'belt' || site.kind === 'comet') drawFieldSite(ctx, site, state.time);
  else if (site.kind === 'derelict') drawDerelict(ctx, site, state.time);
  else if (site.kind === 'ring') drawRingSite(ctx, site);
  else drawPlanet(ctx, site);
  ctx.restore();

  // Night side: shade the half turned away from the star (not for structures
  // and fields, which draw their own shapes).
  if (!['anomaly', 'nebula', 'belt', 'comet', 'derelict', 'ring'].includes(site.kind)) {
    const la = Math.atan2(WORLD.starY - y, WORLD.starX - x);
    const shade = ctx.createLinearGradient(
      x - Math.cos(la) * r, y - Math.sin(la) * r,
      x + Math.cos(la) * r, y + Math.sin(la) * r,
    );
    shade.addColorStop(0, 'rgba(0,0,10,0.42)');
    shade.addColorStop(0.55, 'rgba(0,0,10,0)');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Atmosphere rim and label.
  ctx.strokeStyle = hexA(site.glow, 0.55);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r + 1, 0, Math.PI * 2);
  ctx.stroke();
  if (!labels) return;
  ctx.fillStyle = site.charted ? PALETTE.gold : PALETTE.text;
  ctx.font = `700 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${site.charted ? '✓ ' : ''}${site.name}`, x, y - r - 16);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `11px ${FONT}`;
  ctx.fillText(site.kind.toUpperCase(), x, y + r + 14);
}

function drawPlanet(ctx, site) {
  const r = site.radius;
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, site.color);
  g.addColorStop(1, site.dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  // Surface marks: craters, dunes, cloud swirls, lava cracks by kind.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  for (const m of site.marks) {
    const mx = Math.cos(m.a) * m.d * r;
    const my = Math.sin(m.a) * m.d * r;
    if (site.kind === 'volcanic') {
      ctx.strokeStyle = `rgba(255, 110, 40, ${0.5 + m.shade * 0.5})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(mx - m.r, my);
      ctx.lineTo(mx + m.r, my + m.r * 0.4);
      ctx.stroke();
    } else if (site.kind === 'ocean') {
      ctx.fillStyle = `rgba(255,255,255,${0.10 + m.shade * 0.14})`;
      ctx.beginPath();
      ctx.ellipse(mx, my, m.r * 1.8, m.r * 0.7, m.a, 0, Math.PI * 2);
      ctx.fill();
    } else if (site.kind === 'jungle') {
      ctx.fillStyle = `rgba(20, 60, 30, ${0.25 + m.shade * 0.3})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r * 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(0, 0, 0, ${0.12 + m.shade * 0.16})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (site.kind === 'ice') {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i += 1) {
      const a = site.seed * 10 + i * 1.3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
      ctx.lineTo(Math.cos(a + 0.9) * r * 0.9, Math.sin(a + 0.9) * r * 0.9);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGasGiant(ctx, site) {
  const r = site.radius;
  // Rings first, behind the planet, then the banded sphere, then the front ring.
  ctx.save();
  ctx.rotate(-0.35);
  ctx.strokeStyle = 'rgba(232, 200, 140, 0.75)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.9, r * 0.42, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(232, 200, 140, 0.45)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.15, r * 0.5, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, site.color);
  g.addColorStop(1, site.dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  const bands = ['rgba(255, 220, 160, 0.35)', 'rgba(120, 60, 20, 0.3)', 'rgba(255, 190, 120, 0.28)', 'rgba(90, 40, 60, 0.3)'];
  for (let i = 0; i < 6; i += 1) {
    ctx.fillStyle = bands[i % bands.length];
    ctx.fillRect(-r, -r + (i * 2 * r) / 6, r * 2, r / 4);
  }
  // The great storm: a pale oval that never moves.
  ctx.fillStyle = 'rgba(255, 230, 200, 0.5)';
  ctx.beginPath();
  ctx.ellipse(r * 0.25, r * 0.3, r * 0.28, r * 0.14, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.rotate(-0.35);
  ctx.strokeStyle = 'rgba(232, 200, 140, 0.75)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.9, r * 0.42, 0, 0, Math.PI);
  ctx.stroke();
  ctx.restore();
}

function drawAnomaly(ctx, site, time) {
  const r = site.radius;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.6);
  g.addColorStop(0, 'rgba(10, 2, 26, 0.95)');
  g.addColorStop(0.5, 'rgba(138, 92, 246, 0.4)');
  g.addColorStop(1, 'rgba(138, 92, 246, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = site.glow;
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 3; i += 1) {
    const a0 = time * (0.9 + i * 0.25) + (i * Math.PI * 2) / 3;
    ctx.globalAlpha = 0.9 - i * 0.22;
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.35 + i * 0.3), a0, a0 + Math.PI * 1.4);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0a021a';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

function drawNebulaSite(ctx, site, time) {
  const r = site.radius;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.4);
  g.addColorStop(0, hexA(site.color, 0.55));
  g.addColorStop(0.6, hexA(site.glow, 0.25));
  g.addColorStop(1, hexA(site.glow, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 8; i += 1) {
    const a = site.seed * 20 + i * 0.8 + time * 0.05;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFieldSite(ctx, site, time) {
  const r = site.radius;
  ctx.strokeStyle = hexA(site.glow, 0.5);
  ctx.setLineDash([3, 7]);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < 12; i += 1) {
    const a = site.seed * 30 + i * 0.55 + time * 0.02 * (i % 2 === 0 ? 1 : -1);
    const d = r * (0.25 + ((i * 37) % 70) / 100);
    const rockR = 4 + ((i * 13) % 9);
    ctx.fillStyle = `rgba(154, 148, 168, ${0.5 + ((i * 7) % 5) / 10})`;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d, rockR, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawDerelict(ctx, site, time) {
  const blink = Math.sin(time * 3) > 0;
  ctx.strokeStyle = '#b9c4d6';
  ctx.lineWidth = 3;
  ctx.strokeRect(-26, -10, 52, 20);
  ctx.strokeRect(-10, -22, 20, 44);
  ctx.beginPath();
  ctx.moveTo(-26, 0);
  ctx.lineTo(-44, -14);
  ctx.moveTo(-26, 0);
  ctx.lineTo(-44, 14);
  ctx.stroke();
  ctx.fillStyle = blink ? '#ff5d5d' : '#571708';
  ctx.beginPath();
  ctx.arc(30, -12, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(185, 196, 214, 0.8)';
  ctx.font = `10px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('MERIDIAN', 0, 34);
}

function drawRingSite(ctx, site) {
  const r = site.radius;
  ctx.strokeStyle = '#e8d27a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.7, r * 0.5, -0.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#8a7a3a';
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 1.7 * 0.8, Math.sin(a) * r * 0.5 * 0.8, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
  g.addColorStop(0, site.color);
  g.addColorStop(1, site.dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
  ctx.fill();
}

function drawStation(ctx, state, labels) {
  const x = STATION.x;
  const y = STATION.y;
  ctx.save();
  ctx.translate(x, y);
  // Dock ring.
  ctx.strokeStyle = 'rgba(123, 228, 149, 0.5)';
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, 130, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // The station: hub, spokes and solar wings.
  ctx.fillStyle = '#c7d3ea';
  ctx.fillRect(-46, -8, 92, 16);
  ctx.fillStyle = '#7b8aa5';
  ctx.fillRect(-12, -26, 24, 52);
  ctx.fillStyle = '#2a4a7a';
  ctx.fillRect(-70, -22, 22, 44);
  ctx.fillRect(48, -22, 22, 44);
  ctx.strokeStyle = '#7be495';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  if (!labels) return;
  ctx.fillStyle = PALETTE.green;
  ctx.font = `700 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KESTREL STATION', x, y - 150);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `11px ${FONT}`;
  ctx.fillText('HOME — dock slow to refuel & sell', x, y + 148);
}

function drawPickup(ctx, pickup, time) {
  const bob = Math.sin(time * 2 + pickup.bob) * 4;
  ctx.save();
  ctx.translate(pickup.x, pickup.y + bob);
  if (pickup.kind === 'fuel') {
    ctx.fillStyle = '#ffb347';
    ctx.fillRect(-6, -8, 12, 16);
    ctx.fillStyle = '#7a4a1e';
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('F', 0, 1);
  } else {
    ctx.fillStyle = '#b8b2c8';
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(8, -2);
    ctx.lineTo(5, 8);
    ctx.lineTo(-6, 7);
    ctx.lineTo(-8, -4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f2c94c';
    ctx.beginPath();
    ctx.arc(1, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRock(ctx, rock) {
  ctx.save();
  ctx.translate(rock.x, rock.y);
  ctx.rotate(rock.spin);
  ctx.fillStyle = `rgba(120, 112, 130, ${rock.shade})`;
  ctx.beginPath();
  ctx.moveTo(-rock.r, -rock.r * 0.5);
  ctx.lineTo(-rock.r * 0.3, -rock.r);
  ctx.lineTo(rock.r * 0.7, -rock.r * 0.6);
  ctx.lineTo(rock.r, rock.r * 0.3);
  ctx.lineTo(rock.r * 0.2, rock.r);
  ctx.lineTo(-rock.r * 0.7, rock.r * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStorm(ctx, storm, time) {
  ctx.save();
  ctx.translate(storm.x, storm.y);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, storm.radius);
  g.addColorStop(0, 'rgba(255, 60, 60, 0.20)');
  g.addColorStop(0.7, 'rgba(255, 120, 40, 0.12)');
  g.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, storm.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 93, 93, 0.75)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i += 1) {
    const a0 = time * 0.7 + storm.spin + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, storm.radius * (0.5 + i * 0.22), a0, a0 + Math.PI * 1.1);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.red;
  ctx.font = `700 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⚠ SOLAR STORM', storm.x, storm.y - storm.radius - 12);
}

function drawNavTarget(ctx, state) {
  if (!state.navTarget) return;
  const { x, y } = state.navTarget;
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 20, y);
  ctx.lineTo(x - 8, y);
  ctx.moveTo(x + 8, y);
  ctx.lineTo(x + 20, y);
  ctx.moveTo(x, y - 20);
  ctx.lineTo(x, y - 8);
  ctx.moveTo(x, y + 8);
  ctx.lineTo(x, y + 20);
  ctx.stroke();
}

function drawScan(ctx, state) {
  const scan = state.scan;
  if (!scan.site) return;
  const ship = state.ship;
  const site = scan.site;
  const pulseR = 20 + scan.pulse * 160;
  // Expanding pulse rings from the ship toward the site.
  ctx.strokeStyle = 'rgba(79, 216, 232, 0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ship.x, ship.y, pulseR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(79, 216, 232, 0.35)';
  ctx.beginPath();
  ctx.arc(ship.x, ship.y, pulseR * 0.6, 0, Math.PI * 2);
  ctx.stroke();
  // A line from the ship to the target, and a progress arc around the site.
  ctx.strokeStyle = 'rgba(79, 216, 232, 0.5)';
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(ship.x, ship.y);
  ctx.lineTo(site.x, site.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = PALETTE.cyan;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(site.x, site.y, site.radius + 18, -Math.PI / 2, -Math.PI / 2 + scan.progress * Math.PI * 2);
  ctx.stroke();
}

/** The Kestrel: a swept delta with a survey dish, flame when thrusting. */
function drawShip(ctx, state) {
  const ship = state.ship;
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  // Thrust flame, flickering with mission time.
  if (ship.thrusting) {
    const flick = 26 + Math.sin(state.time * 31) * 6 + Math.sin(state.time * 47) * 4;
    const flame = ctx.createLinearGradient(-14, 0, -14 - flick, 0);
    flame.addColorStop(0, 'rgba(255, 220, 140, 0.95)');
    flame.addColorStop(0.5, 'rgba(255, 122, 60, 0.7)');
    flame.addColorStop(1, 'rgba(255, 122, 60, 0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-12, -6);
    ctx.lineTo(-14 - flick, 0);
    ctx.lineTo(-12, 6);
    ctx.closePath();
    ctx.fill();
  }
  // Invulnerability blink after a hit.
  if (ship.invulnerable > 0 && Math.floor(state.time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
  // Swept-delta hull.
  const hull = ctx.createLinearGradient(-16, 0, 20, 0);
  hull.addColorStop(0, '#5d7ea6');
  hull.addColorStop(0.6, '#9fb8d8');
  hull.addColorStop(1, '#d6e6f5');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.lineTo(-6, -7);
  ctx.lineTo(-16, -18);
  ctx.lineTo(-11, -4);
  ctx.lineTo(-11, 4);
  ctx.lineTo(-16, 18);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2a3a52';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Cockpit and survey dish.
  ctx.fillStyle = '#12324e';
  ctx.beginPath();
  ctx.ellipse(8, 0, 6, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d6e6f5';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(-2, -9, 4, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-2, -9);
  ctx.lineTo(-2, -4);
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawTitle(ctx, state, best) {
  ctx.fillStyle = 'rgba(3, 5, 12, 0.55)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 64px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STARLIGHT REACH', FIELD.width / 2, 190);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText('Deep-Space Survey of the Vermilion Reach', FIELD.width / 2, 240);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `15px ${FONT}`;
  ctx.fillText('Chart all 12 sites — planets, belts, derelicts and anomalies — then bring the Kestrel home', FIELD.width / 2, 272);
  ctx.fillText('before the mission clock runs out. Fuel is life: thrust spends it, the station sells it back.', FIELD.width / 2, 296);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 16px ${FONT}`;
  ctx.fillText('WASD / arrows — thrust      Space — brake      E — scan      M — sector map      P — pause', FIELD.width / 2, 360);
  ctx.fillText('Click anywhere to set a nav target — the Kestrel flies itself there', FIELD.width / 2, 386);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 20px ${FONT}`;
  const pulse = 0.7 + 0.3 * Math.sin(state.time * 3);
  ctx.globalAlpha = pulse;
  ctx.fillText('PRESS ENTER OR CLICK TO LAUNCH', FIELD.width / 2, 450);
  ctx.globalAlpha = 1;
  if (best > 0) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `14px ${FONT}`;
    ctx.fillText(`Best survey score: ${best}`, FIELD.width / 2, 490);
  }
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(3, 5, 12, 0.6)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `700 40px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PAUSED', FIELD.width / 2, 330);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `16px ${FONT}`;
  ctx.fillText('P or Enter to resume · R to restart the survey', FIELD.width / 2, 380);
}

function drawEnd(ctx, state, best, won) {
  ctx.fillStyle = won ? 'rgba(10, 30, 14, 0.72)' : 'rgba(30, 8, 8, 0.72)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.fillStyle = won ? PALETTE.gold : PALETTE.red;
  ctx.font = `700 52px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(won ? 'SURVEY COMPLETE' : 'SURVEY LOST', FIELD.width / 2, 150);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `17px ${FONT}`;
  ctx.fillText(state.outcomeText, FIELD.width / 2, 200);
  const score = computeScore(state, won);
  ctx.font = `600 19px ${FONT}`;
  ctx.fillText(
    `Charted ${state.charted} / 12 sites   ·   ${Math.floor(state.credits)} credits   ·   ${state.stats.scans} scans   ·   ${state.stats.pickups} pickups`,
    FIELD.width / 2, 250,
  );
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText(`SCORE  ${score}`, FIELD.width / 2, 296);
  if (score > best) {
    ctx.fillStyle = PALETTE.green;
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText('New best survey!', FIELD.width / 2, 330);
  }
  // The final chart: every site, ticked or not.
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 15px ${FONT}`;
  ctx.textAlign = 'left';
  const cols = 3;
  state.sites.forEach((site, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = 330 + col * 230;
    const y = 380 + row * 30;
    ctx.fillStyle = site.charted ? PALETTE.gold : PALETTE.muted;
    ctx.fillText(`${site.charted ? '✓' : '○'}  ${site.name}`, x, y);
  });
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('Press R or Enter to fly again', FIELD.width / 2, 540);
}

/** Score: credits plus a per-site bonus, plus the time left when the survey wins. */
export function computeScore(state, won) {
  let score = Math.floor(state.credits) + state.charted * 100 + state.stats.pickups * 10;
  if (won) score += Math.floor(state.clock) * 2;
  return score;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function mod(n, m) {
  return ((n % m) + m) % m;
}

/** '#rrggbb' plus an alpha, as an rgba() string. */
function hexA(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
