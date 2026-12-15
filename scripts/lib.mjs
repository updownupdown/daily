// Shared checks for day files. A day file is days/YYYY-MM-DD.json; see docs/FORMAT.md.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const KEEP_DAYS = 365;
const MAX_BYTES = 250_000;

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isHttps = (v) => typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/.test(v);

/** Returns a list of problems with one day file (empty when it's fine). */
export function checkDay(path) {
  const errs = [];
  const name = path.split('/').pop();
  const date = name.replace(/\.json$/, '');
  if (!DATE_RE.test(date)) return [`${name}: file name must be YYYY-MM-DD.json`];
  if (statSync(path).size > MAX_BYTES) errs.push(`${name}: larger than ${MAX_BYTES} bytes`);
  let d;
  try {
    d = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    return [`${name}: not valid JSON (${e.message})`];
  }
  const need = (cond, msg) => cond || errs.push(`${name}: ${msg}`);
  need(d.date === date, `"date" must be "${date}"`);
  need(isStr(d.refreshed), '"refreshed" is missing');
  if (d.v === 2) return errs.concat(checkWire(d, name, need));
  need(Array.isArray(d.stories) && d.stories.length >= 3 && d.stories.length <= 9, '"stories" needs 3 to 9 items');
  (d.stories || []).forEach((s, i) => {
    for (const k of ['kind', 'title', 'why', 'src']) need(isStr(s[k]), `stories[${i}].${k} is missing`);
    need(isHttps(s.url), `stories[${i}].url must be an https link`);
  });
  if (d.deep !== undefined) {
    const x = d.deep;
    for (const k of ['title', 'lede']) need(isStr(x[k]), `deep.${k} is missing`);
    need(Array.isArray(x.sections) && x.sections.length > 0, 'deep.sections needs at least one section');
    (x.sections || []).forEach((s, i) => need(isStr(s.h) && Array.isArray(s.p) && s.p.every(isStr), `deep.sections[${i}] needs h and p[]`));
    (x.timeline || []).forEach((t, i) => need(isStr(t.y) && isStr(t.t), `deep.timeline[${i}] needs y and t`));
    (x.sources || []).forEach((s, i) => need(isStr(s.n) && isHttps(s.u), `deep.sources[${i}] needs n and an https u`));
  }
  if (d.learn !== undefined) {
    for (const [k, l] of Object.entries(d.learn)) {
      need(['mind', 'tech', 'ideas'].includes(k), `learn.${k}: only mind, tech and ideas are allowed`);
      for (const f of ['concept', 'oneline']) need(isStr(l[f]), `learn.${k}.${f} is missing`);
      need(Array.isArray(l.sections) && l.sections.length > 0, `learn.${k}.sections needs at least one section`);
      (l.sections || []).forEach((s, i) => need(isStr(s.h) && Array.isArray(s.p) && s.p.every(isStr), `learn.${k}.sections[${i}] needs h and p[]`));
      (l.facts || []).forEach((f, i) => need(isStr(f.k) && isStr(f.v), `learn.${k}.facts[${i}] needs k and v`));
      (l.terms || []).forEach((t, i) => need(isStr(t.t) && isStr(t.d), `learn.${k}.terms[${i}] needs t and d`));
      (l.sources || []).forEach((s, i) => need(isStr(s.n) && isHttps(s.u), `learn.${k}.sources[${i}] needs n and an https u`));
      if (l.further) need(isStr(l.further.n) && (!l.further.u || isHttps(l.further.u)), `learn.${k}.further needs n (and an https u if any)`);
    }
  }
  if (d.wiki !== undefined) {
    need(Array.isArray(d.wiki) && d.wiki.length <= 25, 'wiki must be a list of at most 25 terms');
    for (const [i, x] of (Array.isArray(d.wiki) ? d.wiki : []).entries()) {
      need(isStr(x?.t) && x.t.length <= 60, `wiki[${i}].t (the words as they appear) is missing`);
      need(isStr(x?.w) && x.w.length <= 120 && !/[#<>[\]{}|]/.test(x.w), `wiki[${i}].w (the Wikipedia article title) is missing or has odd characters`);
    }
  }
  if (d.weather !== undefined) {
    const w = d.weather;
    need(isStr(w.place), 'weather.place is missing');
    need(isStr(w.title), 'weather.title is missing');
    need(Array.isArray(w.text) && w.text.length >= 1 && w.text.length <= 4 && w.text.every(isStr), 'weather.text needs 1 to 4 paragraphs');
    if (w.basis !== undefined) need(isStr(w.basis), 'weather.basis must be text');
    if (w.source !== undefined) need(isStr(w.source.n) && isHttps(w.source.u), 'weather.source needs n and an https u');
  }
  if (d.words !== undefined) {
    need(Array.isArray(d.words), '"words" must be a list');
    (d.words || []).forEach((w, i) => {
      for (const k of ['w', 'pos', 'sense', 'ety']) need(isStr(w[k]), `words[${i}].${k} is missing`);
    });
  }
  return errs;
}

/** Checks for a day built by the morning job (v: 2): news wire, Wikipedia background, decks, Etymon words. */
function checkWire(d, name, need) {
  need(Array.isArray(d.stories) && d.stories.length >= 5 && d.stories.length <= 60, '"stories" needs 5 to 60 items');
  (d.stories || []).forEach((s, i) => {
    need(isStr(s.id) && isStr(s.title) && isStr(s.sec), `stories[${i}] needs id, title and sec`);
    need(Array.isArray(s.sources) && s.sources.length > 0, `stories[${i}].sources is empty`);
    (s.sources || []).forEach((x, j) => need(isStr(x.n) && isHttps(x.u) && isStr(x.h), `stories[${i}].sources[${j}] needs n, an https u and h`));
    (s.bg || []).forEach((b, j) => need(isStr(b.t) && isStr(b.x), `stories[${i}].bg[${j}] needs t and x`));
  });
  for (const [k, l] of Object.entries(d.learn || {})) {
    need(['mind', 'tech', 'ideas'].includes(k), `learn.${k}: only mind, tech and ideas are allowed`);
    need(isStr(l.concept) && isStr(l.oneline) && Array.isArray(l.p) && l.p.every(isStr), `learn.${k} needs concept, oneline and p[]`);
  }
  (d.words || []).forEach((w, i) => need(isStr(w.w) && isStr(w.sense) && (!w.etymon || isHttps(w.etymon)), `words[${i}] needs w and sense`));
  (d.wiki || []).forEach((x, i) => need(isStr(x?.t) && isStr(x?.w), `wiki[${i}] needs t and w`));
  return [];
}

/** Day files in a folder, newest first. */
export function listDays(dir) {
  return readdirSync(dir)
    .filter((f) => DATE_RE.test(f.replace(/\.json$/, '')) && f.endsWith('.json'))
    .map((f) => f.replace(/\.json$/, ''))
    .sort()
    .reverse();
}

/** Dates older than a year before the newest day. */
export function expired(dates) {
  if (!dates.length) return [];
  const newest = new Date(dates[0] + 'T12:00:00Z');
  const cutoff = new Date(newest.getTime() - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  return dates.filter((d) => d <= cutoff);
}

/** One line per day for the archive and the day-to-day arrows. */
export function summarize(dir, date) {
  const d = JSON.parse(readFileSync(join(dir, `${date}.json`), 'utf8'));
  const top = (d.stories || []).find((s) => s.top) || (d.stories || [])[0];
  const out = { date, top: d.deep?.title || top?.title || '' };
  for (const k of ['mind', 'tech', 'ideas']) if (d.learn?.[k]) out[k] = d.learn[k].concept;
  if (d.words?.length) out.words = d.words.map((w) => w.w);
  return out;
}
