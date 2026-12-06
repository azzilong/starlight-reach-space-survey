// Synthesised sound only: every effect is an oscillator built in code, so the
// game makes no audio files and no network requests. The AudioContext is created
// lazily on the first user gesture (browsers forbid sound before one), and every
// call is guarded — a game that cannot make sound still plays.

/** Create the sound board. Nothing sounds until `ensure()` runs on a gesture. */
export function createAudio() {
  let ctx = null;
  let master = null;
  let thrustOsc = null;
  let thrustGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
      // The thrust hum: a low sawtooth through a low-pass, gain follows thrust.
      thrustOsc = ctx.createOscillator();
      thrustOsc.type = 'sawtooth';
      thrustOsc.frequency.value = 52;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      thrustGain = ctx.createGain();
      thrustGain.gain.value = 0;
      thrustOsc.connect(filter);
      filter.connect(thrustGain);
      thrustGain.connect(master);
      thrustOsc.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  /** A short tone that slides from `from` to `to` over `seconds`. */
  function blip(from, to, seconds, type, volume, when) {
    if (!ctx || muted) return;
    try {
      const t0 = ctx.currentTime + (when || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(from, t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + seconds);
      gain.gain.setValueAtTime(volume || 0.5, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t0);
      osc.stop(t0 + seconds + 0.02);
    } catch {
      // Sound is garnish; never let it break the game.
    }
  }

  return {
    ensure,
    /** Thrust hum on/off; called every frame with the ship's thrust state. */
    setThrust(on) {
      if (!ctx || muted || !thrustGain) return;
      try {
        thrustGain.gain.setTargetAtTime(on ? 0.05 : 0, ctx.currentTime, 0.08);
      } catch { /* ignore */ }
    },
    /** The scan pulse's rising ping. */
    ping() {
      blip(760, 1420, 0.28, 'sine', 0.4);
    },
    /** The discovery chime: four rising notes. */
    chime() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => blip(n, n, 0.35, 'sine', 0.35, i * 0.09));
    },
    /** A low warning double-beep (storm, low fuel, hull hit). */
    warn() {
      blip(220, 180, 0.16, 'square', 0.22);
      blip(220, 180, 0.16, 'square', 0.22, 0.2);
    },
    /** Docking clunk-and-chime. */
    dock() {
      blip(330, 330, 0.18, 'sine', 0.35);
      blip(495, 495, 0.3, 'sine', 0.3, 0.14);
    },
    /** A soft pickup tick. */
    tick() {
      blip(980, 1240, 0.1, 'sine', 0.25);
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.16;
      return muted;
    },
  };
}
