// What Daily reads aloud, in order. Shared by the app (for the phone's own voice and the
// player's chapter list) and by scripts/speech.mjs, which feeds the same script to the
// voice model that makes each day's audio. No DOM here, so Node can import it.

export const SPEECH_VERSION = 3; // bump when the script's shape or wording rules change (audio is remade from AUDIO_REMAKE_FROM on)
export const TAB_ORDER = ['today', 'deep', 'mind', 'words', 'tech', 'ideas'];
const TAB_NAME = { today: 'Today', deep: 'Deep dive', mind: 'Mind', words: 'Words', tech: 'Tech', ideas: 'Ideas' };
export const tabName = (t) => TAB_NAME[t] || t;

/** Text made easier for a voice to read: units, symbols and abbreviations spelled out. */
/**
 * Words the voice gets wrong, spelled the way they should sound. Used by the recording and the
 * phone's voice. Matched as whole words, case-sensitive, so "WHO" changes and "who" doesn't.
 * Add to this when a new one turns up; the next recording picks it up.
 */
export const SAY = {
  WHO: 'W H O', // the World Health Organization, said as letters
  FOMC: 'F O M C',
  IEEE: 'I triple E',
  PNAS: 'P N A S',
  'CBT-I': 'C B T I',
  TNT: 'T N T',
  ANFO: 'AN foe',
  'Kamoʻoalewa': 'Kah mo oh ah lay vah',
};

/**
 * For the recording only: exact sounds (IPA, the voice model's own notation) for words whose
 * spelling can't fix them. Keys are matched as whole words, case-sensitive.
 */
export const SOUNDS = {
  Canada: 'kˈænɐdɐ',
  "Canada's": 'kˈænɐdɐz',
  Ontario: 'ɑːntˈɛɹioʊ',
  Alpöge: 'ˈɑːlpəɡeɪ',
  ENSO: 'ˈɛnsoʊ',
};

const SAY_RE = new RegExp(`(?<![\\w-])(${Object.keys(SAY).map((k) => k.replace(/[-]/g, '\\-')).join('|')})(?![\\w-])`, 'g');

export function speakable(s) {
  let t = String(s ?? '').trim();
  if (!t) return '';
  t = t
    .replace(/\bC\$\s?([\d.,]+)\s*(trillion|billion|million|bn|m)?\b/g, (_, n, u) => `${n}${u ? ' ' + unit(u) : ''} Canadian dollars`)
    .replace(/(?:US)?\$\s?([\d.,]+)\s*(trillion|billion|million|bn|m)\b/g, (_, n, u) => `${n} ${unit(u)} dollars`)
    .replace(/(\d)\s?bn\b/g, '$1 billion')
    .replace(/\s?°\s?C\b/g, ' degrees Celsius')
    .replace(/\s?°\s?F\b/g, ' degrees Fahrenheit')
    .replace(/(\d)\s?°/g, '$1 degrees')
    .replace(/\bkm\/h\b/g, 'kilometres an hour')
    .replace(/\bmph\b/g, 'miles an hour')
    .replace(/(\d)\s?km\b/g, '$1 kilometres')
    .replace(/\be\.g\.,?/gi, 'for example,')
    .replace(/\bi\.e\.,?/gi, 'that is,')
    .replace(/\bvs\.?(?=\s)/g, 'versus')
    .replace(/\betc\./g, 'and so on.')
    .replace(/(\d)\s?[–-]\s?(\d)/g, '$1 to $2')
    .replace(/\s+[—–]\s+|—/g, ', ')
    .replace(/\s&\s/g, ' and ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(SAY_RE, (w) => SAY[w])
    .replace(/\s+/g, ' ')
    .trim();
  if (!/[.!?:"')]$/.test(t)) t += '.';
  return t;
}
function unit(u) {
  return { bn: 'billion', m: 'million' }[u] || u;
}

/** "Reuters, Dec 9" -> "Reuters" */
export function sourceName(src) {
  return String(src || '')
    .replace(/,\s*(?:[A-Z][a-z]{2,8}\.? \d{1,2}|\d{1,2} [A-Z][a-z]{2,8})$/, '')
    .trim();
}

export function spokenDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  return dt.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

/**
 * Splits text at its parentheses and brackets so they can be read as an aside: a touch quieter
 * and quicker, with short breaths around them. Short ones (one or two words, like "(WHO)") just
 * become commas. Returns [{ t, s, tight }] where s is the style and tight means "no full pause before".
 */
function withAsides(text, style) {
  const out = [];
  const re = /\s*[(\[]([^()\[\]]{1,240})[)\]]\s*/g;
  let last = 0;
  let m;
  const push = (t, s, tight) => {
    t = t.trim().replace(/^[,;:]\s*/, '');
    if (t) out.push({ t, s, tight });
  };
  while ((m = re.exec(text))) {
    const inner = m[1].trim();
    const before = text.slice(last, m.index);
    const words = /[a-z]/.test(inner) ? inner.split(/\s+/).length : 1; // letters like (W H O) stay short
    if (words <= 2) {
      // Keep it in the flow, set off by commas.
      const after = text.slice(m.index + m[0].length);
      const tail = /^[.,;:!?]/.test(after) ? '' : ',';
      text = `${before}, ${inner}${tail} ${after}`;
      re.lastIndex = before.length + inner.length + 3;
      continue;
    }
    push(/[.,;:!?]$/.test(before.trim()) || !before.trim() ? before : `${before},`, style, out.length > 0);
    const rest = text.slice(m.index + m[0].length);
    push(/[.!?]$/.test(inner) ? inner : `${inner}${/^\s*[.!?]/.test(rest) ? '' : ','}`, 'aside', out.length > 0);
    last = m.index + m[0].length;
  }
  push(text.slice(last), style, out.length > 0);
  return out.map((x) => ({ ...x, t: x.t.replace(/\s+([,.;:!?])/g, '$1').replace(/,,+/g, ',').replace(/^[,.]\s*/, '') })).filter((x) => /\w/.test(x.t));
}

/**
 * The day as a list of parts, each a place the player can jump to.
 * part = { tab, label, cue, segs: [{ t, s, tight }] }
 *   cue: 'section' before the first part of a section, 'item' before each news story
 *   s:   '' plain, 'head' a heading (a little slower, more room after), 'src' where a story is
 *        from (a little quieter), 'aside' words in brackets (quieter and quicker)
 */
export function buildScript(day) {
  const parts = [];
  const H = (t) => ({ t, s: 'head' });
  const SRC = (t) => ({ t, s: 'src' });
  const add = (tab, label, segs, cue = '') => {
    const clean = [];
    for (const seg of segs) {
      const o = typeof seg === 'string' ? { t: seg, s: '' } : seg;
      const text = speakable(o.t);
      if (!text) continue;
      const pieces = o.s === 'src' ? [{ t: text, s: 'src' }] : withAsides(text, o.s);
      pieces.forEach((p, i) => clean.push({ t: p.t, s: p.s, ...(i && p.tight ? { tight: true } : {}) }));
    }
    if (clean.length) parts.push({ tab, label: String(label || tabName(tab)), cue, segs: clean });
  };
  if (day.v === 2) return wireScript(day, add, H, SRC, parts);
  const has = { deep: !!day.deep, mind: !!day.learn?.mind, tech: !!day.learn?.tech, ideas: !!day.learn?.ideas, words: day.words?.length > 0 };

  // Today
  add('today', 'Daily', [H(`Daily, for ${spokenDate(day.date)}.`), day.intro || '']);
  for (const s of day.stories || []) {
    const src = sourceName(s.src);
    add('today', s.title, [H(s.title), src ? SRC(`From ${src}.`) : '', s.why], 'item');
  }

  // Deep dive
  if (has.deep) {
    const d = day.deep;
    add('deep', d.title, [H('Deep dive section.'), H(d.title), d.lede], 'section');
    for (const sec of d.sections || []) add('deep', sec.h, [H(sec.h), ...(sec.p || [])]);
    if (d.watch?.length) add('deep', 'What to watch', [H('What to watch.'), ...d.watch]);
    if (d.read) add('deep', 'How to read it', [d.read]);
  }

  // Concept drills and words, in the tabs' order
  for (const tab of TAB_ORDER.slice(2)) {
    if (!has[tab]) continue;
    if (tab === 'words') {
      day.words.forEach((w, i) => {
        add('words', w.w, [i === 0 ? H('Words section.') : '', H(`${w.w}, ${w.pos}.`), w.sense, w.ety ? `Origin. ${w.ety}` : '', w.hist ? `History. ${w.hist}` : ''], i === 0 ? 'section' : 'item');
      });
      continue;
    }
    const l = day.learn[tab];
    add(tab, l.concept, [H(`${tabName(tab)} section.`), H(l.concept), l.oneline || ''], 'section');
    if (l.facts?.length) add(tab, l.factsTitle || 'Key facts', [H(l.factsTitle || 'Key facts.'), ...l.facts.map((f) => `${f.k}: ${f.v}`)]);
    for (const sec of l.sections || []) add(tab, sec.h, [H(sec.h), ...(sec.p || [])]);
    if (l.terms?.length) add(tab, 'Terms', [H('Terms.'), ...l.terms.map((t) => `${t.t}. ${t.d}`)]);
    if (l.think) add(tab, 'A question to sit with', [H('A question to sit with.'), l.think]);
  }

  add(parts.at(-1)?.tab || 'today', 'The end', ["That's Daily for today."], 'section');
  return parts;
}

/** The reading for news-wire days (from Dec 15, 2026), read by the phone's own voice. */
function wireScript(day, add, H, SRC, parts) {
  const join = (names) => (names.length < 2 ? names[0] || '' : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  add('today', 'Daily', [H(`Daily, for ${spokenDate(day.date)}. The top stories.`)]);
  for (const s of (day.stories || []).slice(0, 12)) {
    const names = [...new Set((s.sources || []).map((x) => x.n))].slice(0, 3);
    const line = (s.sources || []).find((x) => x.l)?.l || '';
    add('today', s.title, [H(s.title), names.length ? SRC(`From ${join(names)}.`) : '', line], 'item');
  }
  for (const tab of ['mind', 'words', 'tech', 'ideas']) {
    if (tab === 'words') {
      (day.words || []).forEach((w, i) => {
        add('words', w.w, [i === 0 ? H('Words section.') : '', H(`${w.w}${w.pos ? `, ${w.pos}` : ''}.`), w.sense || '', w.ety ? `Origin. ${w.ety}` : ''], i === 0 ? 'section' : 'item');
      });
      continue;
    }
    const l = day.learn?.[tab];
    if (!l) continue;
    add(tab, l.concept, [H(`${tabName(tab)} section.`), H(l.concept), ...(l.p || [l.oneline || ''])], 'section');
  }
  add(parts.at(-1)?.tab || 'today', 'The end', ["That's Daily for today."], 'section');
  return parts;
}

/** Recorded audio made before this date keeps its old reading; from this date on it's remade when the script changes. */
export const AUDIO_REMAKE_FROM = '2026-12-13';

/** Pauses, in seconds, used when the audio is made (the phone's voice uses its own). */
export const PAUSE = { seg: 0.4, tight: 0.14, head: 0.55, part: 0.9, tab: 1.4 };
