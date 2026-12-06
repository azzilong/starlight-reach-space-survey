// Keyboard and mouse input. Keys are read as a held set every frame (thrust,
// brake, scan), while one-shot actions (confirm, pause, map, restart) are
// collected into a bitmask the main loop drains once per frame. A mouse click
// sets a navigation target in world space — the main loop converts the click
// through the camera — and any thrust key cancels it.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MAP = 4;
export const ACTION_RESTART = 8;
export const ACTION_MUTE = 16;

const THRUST_KEYS = {
  KeyW: { x: 0, y: -1 }, ArrowUp: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 }, ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 }, ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};

/** Wire up listeners on `canvas`; `onNavClick(clientX, clientY)` gets clicks. */
export function createInput(canvas, onNavClick) {
  const held = new Set();
  let actions = 0;
  let navRequested = false;

  function keyDown(event) {
    if (event.repeat) {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
      return;
    }
    held.add(event.code);
    if (event.code === 'Enter' || event.code === 'Space') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP') actions |= ACTION_PAUSE;
    if (event.code === 'KeyM') actions |= ACTION_MAP;
    if (event.code === 'KeyR') actions |= ACTION_RESTART;
    if (event.code === 'KeyN') actions |= ACTION_MUTE;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  }

  function keyUp(event) {
    held.delete(event.code);
  }

  function click(event) {
    navRequested = true;
    if (onNavClick) onNavClick(event.clientX, event.clientY);
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('pointerdown', click);

  return {
    /** The thrust vector from held keys, normalised; {x:0, y:0} when none. */
    thrustVector() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        const dir = THRUST_KEYS[code];
        if (dir) {
          x += dir.x;
          y += dir.y;
        }
      }
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    },
    /** True while Space is held (brake), unless it is being used to confirm. */
    brakeHeld() {
      return held.has('Space');
    },
    /** True while E is held (scan). */
    scanHeld() {
      return held.has('KeyE');
    },
    /** True if any thrust key is held right now. */
    anyThrust() {
      for (const code of held) if (THRUST_KEYS[code]) return true;
      return false;
    },
    /** Drain the one-shot actions collected since the last call. */
    takeActions() {
      const out = actions;
      actions = 0;
      return out;
    },
    /** True once after a click, until drained. */
    takeNavClick() {
      const out = navRequested;
      navRequested = false;
      return out;
    },
  };
}
