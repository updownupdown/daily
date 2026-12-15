#!/usr/bin/env node
// The 6 AM job: builds days/<today>.json from public news feeds, Wikipedia and Etymon.
// No AI and no paid service. Run by .github/workflows/morning.yml on GitHub's free runners.
//   node scripts/wire/make-day.mjs            build today's day (Toronto date) unless it exists or it's before 6 AM
//   node scripts/wire/make-day.mjs --force    build it now, replacing today's file
//   node scripts/wire/make-day.mjs --redo 2026-12-08
//                                             rebuild an earlier day in this format, keeping that day's
//                                             stories (old feeds no longer hold them) and adding that
//                                             day's Wikipedia feed, concept cards and words
import { readFileSync, writeFileSync, existsSync, readdirSync, appendFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFeed, group, words, names, phrases, clip, plain } from './text.mjs';
import { featured, intros, search, links, getJSON, articleUrl } from './wp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const daysDir = join(root, 'days');
const force = process.argv.includes('--force');
const redo = (() => { const i = process.argv.indexOf('--redo'); return i > 0 ? process.argv[i + 1] : null; })();
if (redo && !/^\d{4}-\d{2}-\d{2}$/.test(redo)) { console.error(`--redo needs a date like 2026-12-08, not ${redo}`); process.exit(1); }
const TZ = 'America/Toronto';
const ETYMON = 'https://updownupdown.github.io/etymon/';
const DECK_START = '2026-12-15';

const nowTO = (() => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
})();
const date = redo || nowTO.date;
const outFile = join(daysDir, `${date}.json`);
const setOutput = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
if (redo && !existsSync(outFile)) { console.error(`There's no days/${redo}.json to rebuild.`); process.exit(1); }

if (!force && !redo && (nowTO.hour < 6 || existsSync(outFile))) {
  console.log(`Nothing to do: ${existsSync(outFile) ? `${date} is already built` : `it's ${nowTO.hour}:00 in Toronto, before 6 AM`}.`);
  setOutput('made', 'false');
  process.exit(0);
}

const log = (...a) => console.log(...a);
// Days whose cards and words aren't shown again: the year before, or for a rebuilt day every other day.
const recent = readdirSync(daysDir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && (redo ? f !== `${date}.json` : f < `${date}.json`)).sort().reverse().slice(0, 365)
  .map((f) => { try { return JSON.parse(readFileSync(join(daysDir, f), 'utf8')); } catch { return null; } }).filter(Boolean);

/* ---------------- 1. news feeds ---------------- */
const FEEDS = JSON.parse(readFileSync(join(here, 'feeds.json'), 'utf8'));
// The 6,000 most common English words: kept out of the Words tab and out of name lookups.
const COMMON = new Set(readFileSync(join(here, 'common-words.txt'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.trim().toLowerCase()));
const SECTIONS = ['world', 'canada', 'tech', 'science'];
let stories;
let pool = [];
let outletCount = 0;
if (redo) {
  // An earlier day: its own stories, as that day's file has them.
  const old = JSON.parse(readFileSync(outFile, 'utf8'));
  const SEC = { world: 'world', canada: 'canada', technology: 'tech', 'ai and being human': 'tech', 'science and space': 'science', space: 'science', science: 'science', 'mind and society': 'science' };
  stories = (old.stories || []).map((x, i) => {
    if (old.v === 2) { const { bg, ...rest } = x; return rest; }
    const n = String(x.src || '').replace(/,\s*[A-Z][a-z]{2} \d{1,2}$/, '').replace(/\s*\(via [^)]*\)/, '').trim() || 'Source';
    const line = String(x.why || '').match(/^.*?[.!?](\s|$)/)?.[0]?.trim() || clip(String(x.why || ''), 200);
    return { id: `s${i + 1}`, title: x.title, sec: SEC[String(x.kind || '').toLowerCase()] || 'world', score: 0, sources: [{ n, u: x.url, h: x.title, l: line }], count: 1 };
  });
  outletCount = new Set(stories.flatMap((x) => x.sources.map((o) => o.n))).size;
  log(`Rebuilding ${date} from its ${stories.length} stories`);
} else {
  const since = Date.now() - 30 * 3600 * 1000;
  const items = [];
  const feedLog = [];
  await Promise.all(
    FEEDS.map(async (f, order) => {
      try {
        const res = await fetch(f.u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DailyBrief/2.0; +https://github.com/updownupdown/daily)', Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5' }, signal: AbortSignal.timeout(30000) });
        if (!res.ok) throw new Error(String(res.status));
        const got = parseFeed(await res.text());
        // Newsletters and quizzes aren't stories.
        const fresh = got.filter((x) => (!x.t || Date.parse(x.t) >= since) && !/^(morning|evening|weekend) (update|briefing)\b|\bnews quiz\b|^(watch|listen|live)\s*[:|]/i.test(x.title)).slice(0, 40);
        fresh.forEach((x, rank) => items.push({ ...x, src: f.n, sec: f.s, order, rank }));
        feedLog.push(`${f.n} ${f.s}: ${fresh.length}/${got.length}`);
      } catch (e) {
        feedLog.push(`${f.n} ${f.s}: failed (${e.message})`);
      }
    })
  );
  log('Feeds:\n  ' + feedLog.sort().join('\n  '));
  // The same link can sit in two of an outlet's feeds; keep one.
  const byUrl = new Map();
  for (const it of items) if (!byUrl.has(it.url) || it.sec !== 'top') byUrl.set(it.url, it);
  pool = [...byUrl.values()].sort((a, b) => (Date.parse(b.t || 0) || 0) - (Date.parse(a.t || 0) || 0));
  if (pool.length < 10) {
    console.error(`Only ${pool.length} headlines came in, so the day wasn't built.`);
    process.exit(1);
  }

  /* ---------------- 2. group into stories ---------------- */
  stories = group(pool).map((g) => {
    const outlets = [...new Set(g.map((x) => x.src))];
    const secCount = {};
    for (const x of g) if (x.sec !== 'top') secCount[x.sec] = (secCount[x.sec] || 0) + 1;
    // CBC's top-stories feed is mostly Canadian news when nothing else places it.
    const sec = Object.entries(secCount).sort((a, b) => b[1] - a[1])[0]?.[0] || (outlets.includes('CBC') ? 'canada' : 'world');
    const lead = g.slice().sort((a, b) => a.rank - b.rank || a.order - b.order)[0];
    const newest = g.reduce((m, x) => Math.max(m, Date.parse(x.t || 0) || 0), 0);
    const ageH = newest ? (Date.now() - newest) / 3600000 : 24;
    const topRank = Math.min(...g.map((x) => x.rank));
    const score = outlets.length * 3 + (g.some((x) => x.sec === 'top') ? 2 : 0) + Math.max(0, 2 - topRank / 5) - ageH / 12;
    const seen = new Set();
    const sources = [];
    for (const x of g.sort((a, b) => a.rank - b.rank)) {
      if (seen.has(x.src)) continue;
      seen.add(x.src);
      sources.push({ n: x.src, u: x.url, h: x.title, l: x.line, t: x.t });
    }
    return { title: lead.title, sec, score, sources: sources.slice(0, 6), count: outlets.length };
  });
  stories.sort((a, b) => b.score - a.score);
  // Keep the top 12 overall plus the best 6 of each section.
  const keep = new Set(stories.slice(0, 12));
  for (const s of SECTIONS) stories.filter((x) => x.sec === s).slice(0, 6).forEach((x) => keep.add(x));
  stories = stories.filter((x) => keep.has(x)).map((s, i) => ({ id: `s${i + 1}`, ...s, score: Math.round(s.score * 10) / 10 }));
  log(`Stories: ${stories.length} from ${pool.length} headlines`);
  outletCount = new Set(pool.map((x) => x.src)).size;
}

/* ---------------- 3. Wikipedia background ---------------- */
let feed = {};
try {
  feed = await featured(date);
} catch (e) {
  log(`Wikipedia's daily feed failed: ${e.message}`);
}
const itn = (feed.news || []).map((n) => {
  const text = plain(n.story);
  return { text, w: new Set(words(text)), titles: (n.links || []).map((l) => l.titles?.normalized || l.title).filter(Boolean) };
});
const bgTitles = new Map(); // story id -> [titles]
for (const s of stories.slice(0, 18)) {
  const sw = new Set(words(s.title + ' ' + (s.sources[0]?.l || '')));
  const nm = names(s.title).map((x) => words(x)[0]).filter(Boolean);
  // First choice: an "In the news" item on Wikipedia's front page that tells the same story.
  const match = itn.find((n) => { let k = 0; for (const w of sw) if (n.w.has(w)) k++; return k >= 3 && nm.some((x) => n.w.has(x)); });
  if (match) {
    bgTitles.set(s.id, match.titles.filter((t) => !/^(List of|Outline of|Index of)/.test(t)).slice(0, 3));
    continue;
  }
  // Otherwise Wikipedia's search, once for each name in the headline ("G20", "Warren Buffett").
  // An article counts only if every word of its title is in the headline, so a search for
  // "Trump" can't bring back a relative's biography.
  const toks = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(Boolean);
  const head = ` ${toks(s.title).join(' ')} `;
  const first = toks(s.title)[0];
  const ok = (t, q) => {
    if (!t || /^(List of|Outline of|Index of)/.test(t) || /\d{4}/.test(t)) return false;
    if (toks(t).every((w) => head.includes(` ${w} `))) return true; // "G20", "Paul Wong (artist)"
    // Or the top hit is a fuller name for the same thing: "Netanyahu" -> "Benjamin Netanyahu".
    return !/[(),]/.test(t) && toks(t).length <= 3 && ` ${toks(t).join(' ')} `.includes(` ${toks(q).join(' ')} `);
  };
  const got = [];
  for (const q of phrases(s.title).filter((q) => !(q.toLowerCase() === first && COMMON.has(first))).slice(0, 3)) {
    try {
      const top = (await search(q, 1))[0];
      if (ok(top, q) && !got.includes(top)) got.push(top);
    } catch (e) {
      log(`search "${q}" failed: ${e.message}`);
    }
    if (got.length >= 2) break;
  }
  if (got.length) bgTitles.set(s.id, got);
}
const info = await intros([...bgTitles.values()].flat(), { sentences: 3 }).catch(() => new Map());
const wiki = [];
for (const s of stories) {
  const bg = [];
  for (const t of bgTitles.get(s.id) || []) {
    const x = info.get(t);
    if (!x || x.disambig || !x.extract || bg.some((b) => b.t === x.title)) continue;
    // Everyday words, nationalities, languages and surnames make poor background ("Rescue", "Serbian").
    if (!x.title.includes(' ') && COMMON.has(x.title.toLowerCase())) continue;
    if (/^Topics referred to by the same term/i.test(x.desc) || /^\S+(\s\S+){0,3} (may|most often|commonly) refers? to\b/i.test(x.extract)) continue;
    if (/\b(language|languages|ethnic group|nationality|demonym|surname|given name|family name|people of)\b/i.test(x.desc)) continue;
    bg.push({ t: x.title, d: x.desc, x: clip(x.extract, 420) });
    // Underline the article's name where the headline uses it word for word.
    const m = s.title.match(new RegExp(`\\b${x.title.replace(/ \(.*\)$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'));
    if (m && wiki.length < 25 && !wiki.some((w) => w.t.toLowerCase() === m[0].toLowerCase())) wiki.push({ t: m[0], w: x.title });
  }
  if (bg.length) s.bg = bg;
}
log(`Background: ${stories.filter((s) => s.bg).length} stories`);

const onthisday = (feed.onthisday || []).slice(0, 4).map((e) => ({ y: String(e.year), t: e.text, w: e.pages?.[0]?.titles?.normalized || '' }));

/* ---------------- 4. concept decks ---------------- */
const dayNo = Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(DECK_START + 'T12:00:00Z')) / 86400000);
const LABEL = { mind: 'Mind', tech: 'Tech', ideas: 'Ideas' };
const learn = {};
const bgAll = [...new Set(stories.flatMap((s) => (s.bg || []).map((b) => b.t)))];
let bgLinks = new Map();
try {
  bgLinks = await links(bgAll.slice(0, 30));
} catch (e) {
  log(`links failed: ${e.message}`);
}
for (const tab of ['mind', 'tech', 'ideas']) {
  let deck;
  try {
    deck = JSON.parse(readFileSync(join(root, 'decks', `${tab}.json`), 'utf8'));
  } catch {
    log(`No ${tab} deck yet.`);
    continue;
  }
  const cards = deck.cards;
  // Not a card shown on another day or in another tab ("Artificial intelligence" sits in two decks).
  const used = new Set([...recent.flatMap((d) => Object.values(d.learn || {}).map((l) => l?.wiki || l?.concept)), ...Object.values(learn).map((l) => l.wiki)].filter(Boolean));
  let pick = null;
  let why = '';
  // A card that today's news links to comes first, if one hasn't been shown yet.
  const inDeck = new Set(cards);
  for (const s of stories) {
    for (const b of s.bg || []) {
      // Only a card the story itself names, in its headline or its background text, so the link is a real one.
      const said = `${s.title} ${b.x}`.toLowerCase();
      // A one-word title ("Inflation", "Perception") is too broad to count as the story's concept.
      const hit = [...(bgLinks.get(b.t) || [])].find((t) => inDeck.has(t) && !used.has(t) && / /.test(t.replace(/ \(.*\)$/, '')) && said.includes(t.replace(/ \(.*\)$/, '').toLowerCase()));
      if (hit) { pick = hit; why = `Linked from Wikipedia's article on ${b.t}, behind the story “${s.title}”.`; break; }
    }
    if (pick) break;
  }
  if (!pick) {
    for (let k = 0; k < cards.length; k++) {
      const t = cards[(((dayNo + k) % cards.length) + cards.length) % cards.length];
      if (!used.has(t)) { pick = t; break; }
    }
  }
  if (!pick) continue;
  const x = (await intros([pick]).catch(() => new Map())).get(pick);
  if (!x?.extract) continue;
  const p = x.extract.split(/\n+/).map((t) => t.trim()).filter(Boolean);
  const first = p[0].match(/^.*?[.!?](\s|$)/)?.[0]?.trim() || clip(p[0], 200);
  let text = [];
  let len = 0;
  for (const para of p) { if (len > 1400) break; text.push(clip(para, 1400 - len + 40)); len += para.length; }
  learn[tab] = { concept: x.title, wiki: x.title, oneline: first, desc: x.desc, p: text, deck: deck.sources[0], n: cards.indexOf(x.title) + 1 || null, of: cards.length, ...(why ? { why } : {}) };
  log(`${LABEL[tab]}: ${x.title}${why ? ' (from the news)' : ''}`);
}

/* ---------------- 5. words for Etymon ---------------- */
const wordsOut = [];
try {
  const idx = await getJSON(`${ETYMON}data/index.json`);
  const tuples = Array.isArray(idx) ? idx : idx?.words || idx?.index || [];
  const byWord = new Map();
  for (const t of tuples) if (Array.isArray(t)) byWord.set(String(t[1]).toLowerCase(), t);
  const common = COMMON;
  const usedW = new Set(recent.slice(0, 90).flatMap((d) => (d.words || []).map((w) => String(w.w).toLowerCase())));
  const cands = [];
  stories.forEach((s, si) => {
    const text = [s.title, ...s.sources.slice(0, 2).map((x) => x.l)].join(' ');
    const toks = text.split(/\s+/);
    toks.forEach((tk, i) => {
      const w = tk.replace(/[^A-Za-z-]/g, '');
      if (w.length < 5 || (i > 0 && /^[A-Z]/.test(w))) return; // leave names out
      const t = byWord.get(w.toLowerCase());
      const lw = w.toLowerCase();
      // Not an everyday word, or one with a plain prefix or ending ("incorrect", "warmer", "wholly").
      const plainForm = [lw.replace(/(es|s|ed|ing|er|est|ly|en|ness|ment)$/, ''), lw.replace(/^(in|un|re|dis|mis|non|over|under)/, ''), lw.replace(/ly$/, 'le'), lw.replace(/ily$/, 'y'), lw.replace(/ier$/, 'y'), lw.replace(/ied$/, 'y')];
      if (!t || t[5] === 1 || usedW.has(lw) || common.has(lw) || plainForm.some((x) => x !== lw && common.has(x))) return;
      cands.push({ t, story: s.title, score: t[5] * 10 - si });
    });
  });
  cands.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of cands) {
    if (picked.length >= 3) break;
    if (picked.some((p) => p.t[0] === c.t[0] || p.story === c.story)) continue;
    picked.push(c);
  }
  for (const c of picked) {
    const [id, word, pos, ipa, origin, , , gloss, shard] = c.t;
    let ety = '';
    let sense = gloss;
    try {
      const sh = await getJSON(`${ETYMON}data/shards/${shard}.json`);
      const d = sh?.[id];
      if (d) { ety = clip(d.etymologyText || '', 420); sense = d.senses?.[0]?.gloss || gloss; }
    } catch { /* the short gloss is enough */ }
    wordsOut.push({ w: word, pos, ipa, origin, sense, ety: ety || `${origin} origin.`, story: c.story, etymon: `${ETYMON}#word/${encodeURIComponent(id)}` });
  }
  log(`Words: ${wordsOut.map((w) => w.w).join(', ') || 'none'}`);
} catch (e) {
  log(`Etymon failed: ${e.message}`);
}

/* ---------------- 6. write ---------------- */
const stamp = new Date().toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const refreshed = redo
  ? `Rebuilt from this day's ${stories.length} stories, with Wikipedia and Etymon.`
  : `Gathered at ${stamp} from ${outletCount} news outlets, Wikipedia and Etymon.`;
const day = {
  v: 2,
  date,
  refreshed,
  sections: ['top', ...SECTIONS],
  stories,
  ...(onthisday.length ? { onthisday } : {}),
  ...(Object.keys(learn).length ? { learn } : {}),
  ...(wordsOut.length ? { words: wordsOut } : {}),
  ...(wiki.length ? { wiki } : {}),
};
writeFileSync(outFile, JSON.stringify(day, null, 1) + '\n');
log(`Wrote days/${date}.json (${Math.round(JSON.stringify(day).length / 1024)} KB)`);
setOutput('made', 'true');
setOutput('date', date);
