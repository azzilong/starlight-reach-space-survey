// Starlight Reach — the hand-in script (Node 22+, standard library only).
//
// The game is the static files in this directory's game/ folder: game/index.html
// and its ES modules, no library and no network request. This script hands it
// in. It copies game/ and screenshots/ from beside this file into the output
// directory and writes output/dossier.json, the summary the judge reads, using
// the vendored make.fun library.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Serve it locally while building with `node serve.ts`, then open
// http://localhost:8080. Nothing here ever deletes the output directory —
// on a bind mount that fails and kills the run, so copies just overwrite.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps: only text_max_bytes shapes the bytes; the rest refuse
// an entry the scorer would refuse (more than 4 screenshots or one over
// 256 KiB; more than 993 files in game/ or 48 MiB of game files in all).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`dossier.json written to ${join(out, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; the checks below name every one
  // this entry has, so a local run shows the whole list before submitting.
  console.error(`main.ts: no dossier.json written: ${refusalLines(out).join('\n  ')}\n(buildDossier stopped at: ${err.message})`);
  process.exitCode = 1;
}

/**
 * Every refusal this entry would hit, one line each: a missing index.html, a
 * screenshots/ problem (count, size, or a file that is neither PNG nor JPEG),
 * or a game/ tree over the file or byte caps. Reads only listings, sizes and
 * the first 8 bytes of each screenshot.
 */
function refusalLines(dir: string): string[] {
  const found: string[] = [];
  const gameDir = join(dir, 'game');
  const indexPath = join(gameDir, 'index.html');
  if (!existsSync(indexPath)) found.push('dossier: game/index.html is missing');
  else if (lstatSync(indexPath).size > 1024 * 1024) found.push('dossier cap: game/index.html is over 1 MiB');

  let gameFiles = 0;
  let gameBytes = 0;
  const walk = (path: string): void => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        gameFiles += 1;
        gameBytes += lstatSync(full).size;
      } else found.push(`dossier: game/${full.slice(gameDir.length + 1)} is not a plain file`);
    }
  };
  if (existsSync(gameDir)) walk(gameDir);
  if (gameFiles > 993) found.push(`dossier cap: game/ has ${gameFiles} files (max 993)`);
  if (gameBytes > 50331648) found.push(`dossier cap: game/ is ${gameBytes} bytes (max 50331648)`);

  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    found.push('dossier: screenshots/ is missing');
    return found;
  }
  const shots = readdirSync(shotsDir)
    .filter((name) => !name.startsWith('.'))
    .sort();
  if (shots.length === 0) found.push('dossier: screenshots/ holds no image');
  if (shots.length > 4) found.push(`dossier cap: screenshots/ has ${shots.length} files (max 4)`);
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    const path = join(shotsDir, name);
    if (lstatSync(path).size > 262144) found.push(`dossier cap: screenshots/${name} is over 256 KiB`);
    const head = readFileSync(path).subarray(0, 8);
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
  }
  return found;
}
