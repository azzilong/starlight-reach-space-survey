// A small seeded random source (mulberry32) so the same seed always builds the
// same sector, the same starfield and the same screenshot frames. Nothing in the
// simulation or the renderer ever calls Math.random; every die roll goes through
// one of these helpers, which keeps the game deterministic from its seed.

export function createRandom(seed) {
  let a = seed >>> 0;
  if (a === 0) a = 0x9e3779b9;
  function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    /** A float in [min, max). */
    range(min, max) {
      return min + next() * (max - min);
    },
    /** An integer in [min, max] inclusive. */
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    /** One element of an array. */
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    /** A unit-ish angle in radians. */
    angle() {
      return next() * Math.PI * 2;
    },
  };
}
