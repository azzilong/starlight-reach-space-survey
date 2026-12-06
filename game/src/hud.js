// The heads-up display: every panel the player reads while flying — fuel and
// hull, credits and cargo, the mission clock and objective, the discovery log,
// the scan readout, the velocity vector, the sector minimap, and the full
// sector map that M opens. All of it is drawn, never DOM, so it shows up in
// screenshots exactly as the player sees it.

import { FIELD, FONT, MISSION, PALETTE, STATION, WORLD } from './config.js';
import { scanRangeFor } from './scan.js';
import { nearestSite } from './planets.js';
import { shipSpeed } from './ship.js';

const LOG_COLORS = { chart: '#f2c94c', pickup: '#7be495', warn: '#ff5d5d', upgrade: '#b18cff', info: '#c7d3ea' };

/** Draw the whole HUD over the world: top bar, log, scan readout, minimap.
 * On the win / game-over screens the banner and the docked panel are skipped —
 * the end screen speaks for itself. */
export function drawHud(ctx, state, screen) {
  drawTopBar(ctx, state);
  drawLogPanel(ctx, state);
  drawScanReadout(ctx, state);
  drawMinimap(ctx, state);
  if (screen !== 'win' && screen !== 'over') {
    drawBanner(ctx, state);
    if (state.docked) drawDockedPanel(ctx, state);
  }
  drawHints(ctx, state);
  if (state.inStorm) drawStormVignette(ctx);
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, frac, color, label, valueText) {
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  roundRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  const fw = Math.max(0, Math.min(1, frac)) * w;
  if (fw > 2) {
    roundRect(ctx, x, y, fw, h, 4);
    ctx.fill();
  }
  // A dark shadow keeps the text legible over the bright fill and the dark track.
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = 3;
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 12px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 6, y + h / 2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(valueText, x + w - 6, y + h / 2 + 0.5);
  ctx.shadowBlur = 0;
}

function fmtClock(seconds) {
  const t = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

function drawTopBar(ctx, state) {
  const ship = state.ship;
  panel(ctx, 12, 10, 400, 74);
  bar(ctx, 24, 20, 376, 18, ship.fuel / 100, PALETTE.fuel, 'FUEL', `${Math.round(ship.fuel)}`);
  bar(ctx, 24, 44, 376, 18, ship.hull / 100, PALETTE.hull, 'HULL', `${Math.round(ship.hull)}`);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`◈ ${Math.floor(state.credits)} cr    ⬡ ${state.ore} ore    ▤ ${state.data} data`, 24, 74);

  // Centre: objective and the mission clock.
  panel(ctx, 424, 10, 432, 74);
  ctx.fillStyle = state.charted >= MISSION.sitesToChart ? PALETTE.gold : PALETTE.text;
  ctx.font = `700 15px ${FONT}`;
  ctx.textAlign = 'center';
  const objective = state.outcome === 'win'
    ? 'SURVEY COMPLETE — THE REACH IS CHARTED'
    : state.charted >= MISSION.sitesToChart
      ? 'SURVEY COMPLETE — RETURN TO KESTREL STATION'
      : `OBJECTIVE — CHART THE REACH  ${state.charted} / ${MISSION.sitesToChart}`;
  ctx.fillText(objective, 640, 30);
  ctx.fillStyle = state.clock < 90 ? PALETTE.red : PALETTE.muted;
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText(`MISSION CLOCK  ${fmtClock(state.clock)}     SECTOR — VERMILION REACH`, 640, 54);
  ctx.fillStyle = state.upgrades.longRange ? PALETTE.cyan : PALETTE.muted;
  ctx.font = `600 12px ${FONT}`;
  ctx.fillText(
    state.upgrades.longRange && state.upgrades.scoop ? 'LONG-RANGE SCANNER · FUEL SCOOP' :
    state.upgrades.longRange ? 'LONG-RANGE SCANNER' :
    state.upgrades.scoop ? 'FUEL SCOOP' : 'SURVEY SUITE Mk I',
    640, 72,
  );

  // Right: storm / fuel warnings.
  const warnings = [];
  if (state.inStorm) warnings.push('IN SOLAR STORM');
  if (state.ship.fuel <= MISSION.lowFuelAt) warnings.push('FUEL LOW');
  if (state.ship.hull <= 30) warnings.push('HULL CRITICAL');
  if (warnings.length > 0) {
    panel(ctx, 868, 10, 160, 74);
    ctx.fillStyle = PALETTE.red;
    ctx.font = `700 14px ${FONT}`;
    ctx.textAlign = 'center';
    warnings.forEach((w, i) => ctx.fillText(`⚠ ${w}`, 948, 30 + i * 20));
  }
}

/** The discovery log, newest first, on the right edge. */
function drawLogPanel(ctx, state) {
  panel(ctx, 1040, 10, 228, 196);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('DISCOVERY LOG', 1052, 26);
  ctx.font = `12px ${FONT}`;
  const entries = state.log.slice(0, 6);
  entries.forEach((entry, i) => {
    const y = 48 + i * 24;
    ctx.fillStyle = LOG_COLORS[entry.kind] || PALETTE.text;
    ctx.fillText(wrapLine(entry.text, 34), 1052, y);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `10px ${FONT}`;
    ctx.fillText(fmtClock(entry.time), 1052, y + 11);
    ctx.font = `12px ${FONT}`;
  });
  if (entries.length === 0) {
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('No discoveries yet.', 1052, 48);
  }
}

/** Keep log lines short enough for the panel; cut mid-word, never overflow. */
function wrapLine(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Bottom-left: what the scanner sees, and how fast the ship is moving. */
function drawScanReadout(ctx, state) {
  const ship = state.ship;
  const { site, dist } = nearestSite(state.sites, ship.x, ship.y);
  panel(ctx, 12, 596, 330, 112);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `700 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (site) {
    const range = scanRangeFor(site, state.upgrades);
    const inRange = dist - site.radius < range;
    ctx.fillText(
      site.charted ? `✓ ${site.name.toUpperCase()} — CHARTED` : `◉ ${site.name.toUpperCase()} — ${Math.round(dist)}u`,
      24, 612,
    );
    ctx.fillStyle = state.scan.site === site ? PALETTE.cyan : inRange ? PALETTE.cyan : PALETTE.muted;
    ctx.font = `12px ${FONT}`;
    ctx.fillText(
      site.charted ? 'Already charted — fly to the next site'
        : state.scan.site === site ? 'SCANNING — hold position in the ring'
        : inRange ? 'IN SCAN RANGE — hold E to scan'
        : `SCAN RANGE ${Math.round(range)}u — close in to scan`,
      24, 632,
    );
  } else {
    ctx.fillText('SURVEY COMPLETE', 24, 612);
  }
  if (state.scan.site) {
    const pct = Math.round(state.scan.progress * 100);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, 24, 646, 306, 14, 4);
    ctx.fill();
    ctx.fillStyle = PALETTE.cyan;
    roundRect(ctx, 24, 646, (306 * state.scan.progress), 14, 4);
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `600 11px ${FONT}`;
    ctx.fillText(`SCANNING ${state.scan.site.name.toUpperCase()} — ${pct}%`, 30, 653);
  } else {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `12px ${FONT}`;
    ctx.fillText('No active scan.', 24, 653);
  }
  const speed = Math.round(shipSpeed(ship));
  const heading = Math.round(((Math.atan2(ship.vy, ship.vx) * 180) / Math.PI + 360) % 360);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 12px ${FONT}`;
  ctx.fillText(`VEL ${speed} u/s   HDG ${String(heading).padStart(3, '0')}°   ${ship.thrusting ? 'THRUST' : ship.braking ? 'BRAKE' : ship.docked ? 'DOCKED' : 'DRIFT'}`, 24, 678);
  if (state.navTarget) {
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`NAV → ${Math.round(state.navTarget.x)}, ${Math.round(state.navTarget.y)}`, 24, 696);
  }
}

/** Bottom-right: the sector minimap — sites, storms, station and the ship. */
function drawMinimap(ctx, state) {
  const w = 230;
  const h = 162;
  const x = FIELD.width - w - 12;
  const y = FIELD.height - h - 12;
  panel(ctx, x, y, w, h);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 11px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SECTOR MAP', x + 10, y + 12);
  const sx = (wx) => x + 10 + (wx / WORLD.width) * (w - 20);
  const sy = (wy) => y + 26 + (wy / WORLD.height) * (h - 36);
  // Storms first, so sites draw over them.
  for (const storm of state.storms) {
    ctx.strokeStyle = 'rgba(255, 93, 93, 0.7)';
    ctx.beginPath();
    ctx.arc(sx(storm.x), sy(storm.y), Math.max(4, (storm.radius / WORLD.width) * (w - 20)), 0, Math.PI * 2);
    ctx.stroke();
  }
  // The star.
  ctx.fillStyle = PALETTE.sunset;
  ctx.beginPath();
  ctx.arc(sx(WORLD.starX), sy(WORLD.starY), 4, 0, Math.PI * 2);
  ctx.fill();
  // Sites: gold when charted, cyan when not.
  for (const site of state.sites) {
    ctx.fillStyle = site.charted ? PALETTE.gold : PALETTE.cyan;
    ctx.beginPath();
    ctx.arc(sx(site.x), sy(site.y), site.charted ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Home station.
  ctx.fillStyle = PALETTE.green;
  ctx.fillRect(sx(STATION.x) - 3, sy(STATION.y) - 3, 6, 6);
  // The ship, as a white triangle pointing along its heading.
  const px = sx(state.ship.x);
  const py = sy(state.ship.y);
  ctx.fillStyle = '#ffffff';
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.ship.angle);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -4);
  ctx.lineTo(-4, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // View rectangle: roughly what the camera shows.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.strokeRect(px - 26, py - 15, 52, 30);
}

/** The big centre banner, raised by discoveries and warnings. */
function drawBanner(ctx, state) {
  if (!state.banner) return;
  const remaining = state.banner.until - state.time;
  const alpha = Math.min(1, remaining / 1.5);
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  const w = 640;
  const x = (FIELD.width - w) / 2;
  panel(ctx, x, 100, w, 64);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 19px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.banner.title, FIELD.width / 2, 120);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `13px ${FONT}`;
  ctx.fillText(wrapLine(state.banner.sub, 72), FIELD.width / 2, 144);
  ctx.restore();
}

function drawHints(ctx, state) {
  if (state.time > 25) return;
  ctx.fillStyle = 'rgba(232, 238, 252, 0.75)';
  ctx.font = `12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WASD / arrows thrust · Space brake · E scan · M sector map · P pause · R restart · click to set a nav target', FIELD.width / 2, FIELD.height - 8);
}

function drawDockedPanel(ctx, state) {
  const w = 420;
  const x = (FIELD.width - w) / 2;
  panel(ctx, x, 560, w, 44);
  ctx.fillStyle = PALETTE.green;
  ctx.font = `700 14px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DOCKED AT KESTREL STATION — refuelling · repairing · selling cargo', FIELD.width / 2, 574);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `12px ${FONT}`;
  ctx.fillText('Thrust to undock', FIELD.width / 2, 592);
}

function drawStormVignette(ctx) {
  const g = ctx.createRadialGradient(640, 360, 260, 640, 360, 720);
  g.addColorStop(0, 'rgba(255, 60, 60, 0)');
  g.addColorStop(1, 'rgba(255, 60, 60, 0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
}

/**
 * The full sector map (M): the whole Reach on one screen — every site by name,
 * charted gold and uncharted cyan, routes from the station, storms, the ship,
 * and the legend. The simulation pauses while it is open.
 */
export function drawSectorMap(ctx, state) {
  ctx.fillStyle = 'rgba(3, 5, 12, 0.86)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  const mapX = 60;
  const mapY = 70;
  const mapW = 880;
  const mapH = 580;
  panel(ctx, mapX - 10, mapY - 10, mapW + 20, mapH + 20);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `700 18px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SECTOR MAP — VERMILION REACH', mapX, mapY - 32);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `12px ${FONT}`;
  ctx.fillText(`Charted ${state.charted} / ${MISSION.sitesToChart}   ·   M or Esc to close`, mapX, mapY + mapH + 28);

  const sx = (wx) => mapX + (wx / WORLD.width) * mapW;
  const sy = (wy) => mapY + (wy / WORLD.height) * mapH;

  // Routes: dotted lines from the station to every uncharted site.
  ctx.strokeStyle = 'rgba(120, 170, 255, 0.3)';
  ctx.setLineDash([4, 6]);
  for (const site of state.sites) {
    if (site.charted) continue;
    ctx.beginPath();
    ctx.moveTo(sx(STATION.x), sy(STATION.y));
    ctx.lineTo(sx(site.x), sy(site.y));
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Storms: the label sits below the circle so it never covers a site name.
  for (const storm of state.storms) {
    ctx.strokeStyle = 'rgba(255, 93, 93, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx(storm.x), sy(storm.y), (storm.radius / WORLD.width) * mapW, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.red;
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('STORM', sx(storm.x), sy(storm.y) + (storm.radius / WORLD.width) * mapW + 16);
  }

  // The star.
  ctx.fillStyle = PALETTE.sunset;
  ctx.beginPath();
  ctx.arc(sx(WORLD.starX), sy(WORLD.starY), 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 11px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('VERMILION STAR', sx(WORLD.starX) + 14, sy(WORLD.starY));

  // Sites with names.
  for (const site of state.sites) {
    const px = sx(site.x);
    const py = sy(site.y);
    ctx.fillStyle = site.charted ? PALETTE.gold : PALETTE.cyan;
    ctx.beginPath();
    ctx.arc(px, py, site.charted ? 8 : 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = site.charted ? PALETTE.gold : PALETTE.cyan;
    ctx.beginPath();
    ctx.arc(px, py, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = site.charted ? PALETTE.gold : PALETTE.text;
    ctx.font = `${site.charted ? '700' : '600'} 13px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${site.charted ? '✓ ' : ''}${site.name}`, px + 16, py - 2);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `11px ${FONT}`;
    ctx.fillText(site.kind.toUpperCase(), px + 16, py + 13);
  }

  // Home station: the label runs left from the marker, clear of Verdant.
  ctx.fillStyle = PALETTE.green;
  ctx.fillRect(sx(STATION.x) - 6, sy(STATION.y) - 6, 12, 12);
  ctx.font = `700 13px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText('KESTREL STATION (HOME)', sx(STATION.x) - 16, sy(STATION.y));

  // The ship.
  const px = sx(state.ship.x);
  const py = sy(state.ship.y);
  ctx.fillStyle = '#ffffff';
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.ship.angle);
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-7, -7);
  ctx.lineTo(-7, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = PALETTE.text;
  ctx.font = `700 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('KESTREL', px, py + 20);

  // Legend, bottom-right of the map.
  const lx = mapX + mapW - 210;
  const ly = mapY + mapH - 86;
  panel(ctx, lx, ly, 200, 76);
  ctx.font = `12px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.gold;
  ctx.fillText('●  charted', lx + 12, ly + 16);
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText('●  uncharted', lx + 12, ly + 38);
  ctx.fillStyle = PALETTE.green;
  ctx.fillText('■  home station', lx + 12, ly + 60);

  // The log, beside the map.
  panel(ctx, 970, 60, 250, 590);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 13px ${FONT}`;
  ctx.fillText('DISCOVERY LOG', 982, 80);
  ctx.font = `12px ${FONT}`;
  state.log.slice(0, 18).forEach((entry, i) => {
    ctx.fillStyle = LOG_COLORS[entry.kind] || PALETTE.text;
    ctx.fillText(wrapLine(entry.text, 36), 982, 104 + i * 28);
  });
}
