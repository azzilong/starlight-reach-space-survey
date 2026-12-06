// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between six screens: title,
// play, sector map, paused, win and game over.
//
// ?seed=N fixes the sector. ?shot=cover|map|scan|survey (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { BEST_KEY, EVENT_CHARTED, EVENT_DOCKED, EVENT_HIT, EVENT_OVER, EVENT_PICKUP, EVENT_STORM, EVENT_UPGRADE, EVENT_WIN, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_MAP, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, computeScore, SCREEN_MAP, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { createAudio } from './audio.js';
import { steerToward } from './ship.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

/** A read-only handle for play-testing: the live state, the screen, the seed. */
window.__starlight = {
  get state() { return world.state; },
  get screen() { return currentScreen; },
  seed,
  version: '1.0.0',
};

let currentScreen = SCREEN_TITLE;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (clientX, clientY) => {
    // A click sets a nav target in world space; thrust keys cancel it.
    const worldPoint = renderer.clientToWorld(clientX, clientY);
    world.state.navTarget = worldPoint;
  });
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    currentScreen = screen;
    announce('Survey launched. Chart all 12 sites, then return to Kestrel Station.');
  }

  function endGame(won) {
    screen = won ? SCREEN_WIN : SCREEN_OVER;
    currentScreen = screen;
    const score = computeScore(world.state, won);
    if (score > best) {
      best = score;
      saveBest(best);
    }
    announce(won
      ? `Survey complete. Score ${score}. Best ${best}.`
      : `Survey lost. ${world.state.outcomeText} Score ${score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN)) {
      audio.ensure();
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      currentScreen = screen;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      currentScreen = screen;
      announce('Playing.');
    } else if (actions & ACTION_MAP && screen === SCREEN_PLAY) {
      screen = SCREEN_MAP;
      currentScreen = screen;
      announce('Sector map open.');
    } else if (actions & (ACTION_MAP | ACTION_CONFIRM) && screen === SCREEN_MAP) {
      screen = SCREEN_PLAY;
      currentScreen = screen;
      announce('Playing.');
    }
    if (input.takeNavClick() && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN)) {
      audio.ensure();
      startGame();
    }
  }

  function buildStepInput() {
    const state = world.state;
    let thrust = input.thrustVector();
    if (input.anyThrust()) state.navTarget = null;
    // A nav target flies the ship itself there until a thrust key takes over.
    if (thrust.x === 0 && thrust.y === 0 && state.navTarget && !state.docked) {
      const steer = steerToward(state.ship, state.navTarget.x, state.navTarget.y, 320);
      if (steer.x !== 0 || steer.y !== 0) thrust = { x: steer.x, y: steer.y };
      else state.navTarget = null;
    }
    return {
      thrust,
      brake: input.brakeHeld() && !input.anyThrust(),
      scan: input.scanHeld(),
    };
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // Attract mode: time passes for the drifting camera, the clock does not run.
      world.state.time += STEP;
      return;
    }
    const events = world.step(STEP, buildStepInput());
    audio.setThrust(world.state.ship.thrusting && screen === SCREEN_PLAY);
    if (events & EVENT_CHARTED) audio.chime();
    if (events & EVENT_PICKUP) audio.tick();
    if (events & EVENT_DOCKED) audio.dock();
    if (events & EVENT_UPGRADE) audio.chime();
    if (events & (EVENT_HIT | EVENT_STORM)) audio.warn();
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_OVER) endGame(false);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      currentScreen = screen;
      announce('Paused.');
    }
  });

  announce('Starlight Reach. Press Enter or click to launch the survey.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
