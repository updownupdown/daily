#!/usr/bin/env node
// Builds the year-long concept decks once, from lists Wikipedia's editors already keep.
// Run by hand (the "Build concept decks" workflow). Writes decks/<tab>.json.
// Each deck is a shuffled list of article titles; the morning job shows one a day.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { api, intros } from './wp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCES = {
  mind: ['List of cognitive biases', 'List of psychological effects', 'List of memory biases', 'Outline of psychology'],
  tech: ['List of emerging technologies', 'Outline of computer science', 'List of unsolved problems in physics', 'Outline of technology'],
  ideas: ['Glossary of philosophy', 'List of fallacies', 'List of paradoxes', 'List of thought experiments'],
};
// Short descriptions that mark a person, a work, a place or an organisation rather than a concept.
const NOT_CONCEPT = /\b(born|died|\d{3,4}s?\b|philosopher|psychologist|psychiatrist|scientist|physicist|economist|mathematician|writer|author|novelist|poet|politician|company|corporation|journal|magazine|university|college|institute|organi[sz]ation|society|association|book|novel|film|album|song|band|television|series|city|town|country|village|river|state of|programming language|software|website|video game|list of|wikimedia)\b/i;
const NOT_TITLE = /^(List of|Outline of|Index of|Glossary of|Timeline of|History of|Category:|Portal:|Template:|Wikipedia:|Help:|File:)|\(disambiguation\)|\d{4}/;

async function linksOf(title) {
  const out = [];
  let cont = {};
  for (let i = 0; i < 20; i++) {
    const r = await api({ action: 'query', prop: 'links', plnamespace: '0', pllimit: 'max', redirects: '1', titles: title, ...cont });
    for (const p of r?.query?.pages || []) for (const l of p.links || []) out.push(l.title);
    if (!r?.continue) break;
    cont = r.continue;
  }
  return out;
}

// A seeded shuffle, so the order is fixed and the same on every rebuild.
function shuffle(arr, seed) {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

mkdirSync(join(root, 'decks'), { recursive: true });
for (const [tab, lists] of Object.entries(SOURCES)) {
  const bySource = [];
  const seen = new Set();
  for (const list of lists) {
    const titles = (await linksOf(list)).filter((t) => !NOT_TITLE.test(t));
    const info = await intros(titles, { sentences: 1 });
    const keep = [];
    for (const t of titles) {
      const x = info.get(t);
      if (!x || x.disambig || seen.has(x.title)) continue;
      if (NOT_TITLE.test(x.title) || NOT_CONCEPT.test(x.desc)) continue;
      if (x.extract.length < 120) continue;
      seen.add(x.title);
      keep.push(x.title);
    }
    console.log(`${tab}: ${list}: ${titles.length} links, ${keep.length} kept`);
    bySource.push(shuffle(keep, tab.length * 7919 + list.length));
  }
  // Interleave the lists so the deck mixes them, then fix the order.
  const cards = [];
  for (let i = 0; bySource.some((s) => i < s.length); i++) for (const s of bySource) if (i < s.length) cards.push(s[i]);
  writeFileSync(join(root, 'decks', `${tab}.json`), JSON.stringify({ tab, built: new Date().toISOString().slice(0, 10), sources: lists, cards }, null, 1) + '\n');
  console.log(`${tab}: ${cards.length} cards`);
}
