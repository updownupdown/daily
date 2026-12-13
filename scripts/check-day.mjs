#!/usr/bin/env node
// Checks day files before they're committed, and removes days older than a year.
//   node scripts/check-day.mjs                 check every file in days/ and prune
//   node scripts/check-day.mjs days/2026-12-14.json   check one file (and prune)
// Exits with code 1 and prints the problems if anything is wrong.
import { unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDay, listDays, expired, summarize } from './lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'days');
const args = process.argv.slice(2);
const files = args.length ? args : listDays(dir).map((d) => join(dir, `${d}.json`));

const errs = files.flatMap((f) => checkDay(f));
if (errs.length) {
  console.error(errs.join('\n'));
  console.error(`\n${errs.length} problem(s). Nothing was removed.`);
  process.exit(1);
}

const old = expired(listDays(dir));
for (const d of old) unlinkSync(join(dir, `${d}.json`));
if (old.length) console.log(`Removed ${old.length} day(s) older than a year: ${old.join(', ')}`);

const days = listDays(dir);
console.log(`OK: ${files.length} file(s) checked. ${days.length} day(s) in the archive, newest ${days[0]}.`);
for (const f of args) {
  const s = summarize(dir, f.split('/').pop().replace(/\.json$/, ''));
  console.log(`  ${s.date}: ${s.top}${s.mind ? ` | mind: ${s.mind}` : ''}${s.tech ? ` | tech: ${s.tech}` : ''}${s.ideas ? ` | ideas: ${s.ideas}` : ''}`);
}
