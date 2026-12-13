#!/usr/bin/env node
// Plans the read-aloud audio (run by .github/workflows/audio.yml).
// Usage: node scripts/audio-plan.mjs <audio dir> <script out dir>
// Keeps audio for the newest KEEP_DAYS days. For each of those days whose audio is missing,
// or was made from different text, it writes the reading script to <script out dir>/DATE.json
// for scripts/tts.py. It deletes audio for days outside that window, and prints what it did.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScript, SPEECH_VERSION, AUDIO_REMAKE_FROM, SOUNDS } from '../app/speech.js';
import { listDays } from './lib.mjs';

export const KEEP_DAYS = 14;
export const VOICE = { model: 'kokoro-v1.0', voice: 'af_heart', speed: 1.0, lang: 'en-us' };

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [audioDir, outDir] = process.argv.slice(2);
if (!audioDir || !outDir) {
  console.error('Usage: node scripts/audio-plan.mjs <audio dir> <script out dir>');
  process.exit(2);
}
mkdirSync(audioDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

const days = listDays(join(root, 'days')); // newest first
const keep = new Set(days.slice(0, KEEP_DAYS));
const todo = [];
for (const date of keep) {
  const day = JSON.parse(readFileSync(join(root, 'days', `${date}.json`), 'utf8'));
  const parts = buildScript(day);
  const hash = createHash('sha256').update(JSON.stringify({ v: SPEECH_VERSION, voice: VOICE, sounds: SOUNDS, parts })).digest('hex').slice(0, 16);
  let have = null;
  try {
    have = JSON.parse(readFileSync(join(audioDir, `${date}.json`), 'utf8'));
  } catch {}
  const exists = have && existsSync(join(audioDir, `${date}.ogg`));
  if (exists && have.hash === hash) continue;
  // When the reading rules change, keep recordings made before AUDIO_REMAKE_FROM as they are.
  if (exists && date < AUDIO_REMAKE_FROM && have.speech !== SPEECH_VERSION) continue;
  writeFileSync(join(outDir, `${date}.json`), JSON.stringify({ date, hash, speech: SPEECH_VERSION, ...VOICE, sounds: SOUNDS, parts }));
  todo.push(date);
}
const removed = [];
for (const f of readdirSync(audioDir)) {
  const m = /^(\d{4}-\d{2}-\d{2})\.(ogg|json)$/.exec(f);
  if (m && !keep.has(m[1])) {
    rmSync(join(audioDir, f));
    removed.push(f);
  }
}
console.log(`To make: ${todo.join(', ') || 'none'}. Removed: ${removed.join(', ') || 'none'}.`);
