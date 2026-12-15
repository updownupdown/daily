#!/usr/bin/env node
// Builds the published site into _site/ (run by .github/workflows/deploy.yml, or locally).
// It copies the app, checks every day file, leaves out days older than a year, writes
// days/index.json for the archive, and stamps a build id so the app can tell when it is out of date.
// The build id depends only on the app's own files, so a new day doesn't count as an app update.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDay, listDays, expired, summarize } from './lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '_site');
const SHELL = ['index.html', 'manifest.webmanifest', 'sw.js', 'app', 'icons', 'fonts'];

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'days'), { recursive: true });
for (const p of SHELL) cpSync(join(root, p), join(out, p), { recursive: true });
writeFileSync(join(out, '.nojekyll'), '');

// Days: check them all; a broken file fails the build so the live site keeps yesterday's good version.
const dayDir = join(root, 'days');
const all = listDays(dayDir);
const errs = all.flatMap((d) => checkDay(join(dayDir, `${d}.json`)));
if (errs.length) {
  console.error(errs.join('\n'));
  process.exit(1);
}
const old = new Set(expired(all));
const keep = all.filter((d) => !old.has(d));
for (const d of keep) cpSync(join(dayDir, `${d}.json`), join(out, 'days', `${d}.json`));
// When each day went up: the time of the last commit that touched its file (the app shows it in Settings).
const published = (d) => {
  try {
    const t = execSync(`git -C "${root}" log -1 --format=%cI -- days/${d}.json`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return t ? new Date(t).toISOString() : undefined;
  } catch {
    return undefined;
  }
};
// Read-aloud audio, if the audio workflow has made it (it lives on the "audio" branch; the deploy
// workflow unpacks it into audio/ before this runs). The index notes each day's length in seconds.
const audioDir = join(root, 'audio');
const audioFor = (d) => {
  try {
    // A day in the current format is read by the phone's own voice; old recordings no longer match it.
    if (JSON.parse(readFileSync(join(dayDir, `${d}.json`), 'utf8')).v === 2) return undefined;
    const m = JSON.parse(readFileSync(join(audioDir, `${d}.json`), 'utf8'));
    if (!existsSync(join(audioDir, `${d}.ogg`)) || !m.duration) return undefined;
    mkdirSync(join(out, 'audio'), { recursive: true });
    cpSync(join(audioDir, `${d}.ogg`), join(out, 'audio', `${d}.ogg`));
    cpSync(join(audioDir, `${d}.json`), join(out, 'audio', `${d}.json`));
    return Math.round(m.duration);
  } catch {
    return undefined;
  }
};
const index = { latest: keep[0] || null, days: keep.map((d) => ({ ...summarize(dayDir, d), published: published(d), audio: audioFor(d) })) };
writeFileSync(join(out, 'days', 'index.json'), JSON.stringify(index));

// Build id: a hash of the app's own files.
const hash = createHash('sha256');
const walk = (p) => {
  const full = join(root, p);
  if (!existsSync(full)) return;
  const st = execSync(`find "${full}" -type f | sort`).toString().trim().split('\n');
  for (const f of st) hash.update(f.slice(root.length)).update(readFileSync(f));
};
SHELL.forEach(walk);
const id = hash.digest('hex').slice(0, 12);
let time = new Date().toISOString();
try {
  const t = execSync(`git -C "${root}" log -1 --format=%cI -- ${SHELL.join(' ')}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  if (t) time = new Date(t).toISOString();
} catch {
  /* not a git checkout */
}
writeFileSync(join(out, 'app', 'build.js'), `export const BUILD_ID = ${JSON.stringify(id)};\nexport const BUILD_TIME = ${JSON.stringify(time)};\n`);
writeFileSync(join(out, 'sw.js'), readFileSync(join(root, 'sw.js'), 'utf8').replace('__BUILD_ID__', id));
writeFileSync(join(out, 'version.json'), JSON.stringify({ id, time }));
console.log(`Built _site: app ${id}, ${keep.length} day(s), ${index.days.filter((d) => d.audio).length} with audio${old.size ? `, ${old.size} older than a year left out` : ''}, newest ${index.latest}.`);
