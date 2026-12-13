// What Daily reads aloud, in order. Shared by the app (for the phone's own voice and the
// player's chapter list) and by scripts/speech.mjs, which feeds the same script to the
// voice model that makes each day's audio. No DOM here, so Node can import it.

export const SPEECH_VERSION = 1; // bump when the script's shape or wording rules change, so audio is remade
export const TAB_ORDER = ['today', 'deep', 'mind', 'words', 'tech', 'ideas'];
const TAB_NAME = { today: 'Today', deep: 'Deep dive', mind: 'Mind', words: 'Words', tech: 'Tech', ideas: 'Ideas' };
export const tabName = (t) => TAB_NAME[t] || t;

/** Text made easier for a voice to read: units, symbols and abbreviations spelled out. */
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
 * The day as a list of parts, each a place the player can jump to.
 * part = { tab, label, segs: [text, ...] } ; segs are read with short pauses between them.
 */
export function buildScript(day) {
  const parts = [];
  const add = (tab, label, segs) => {
    const clean = segs.map(speakable).filter(Boolean);
    if (clean.length) parts.push({ tab, label: String(label || tabName(tab)), segs: clean });
  };
  const has = { deep: !!day.deep, mind: !!day.learn?.mind, tech: !!day.learn?.tech, ideas: !!day.learn?.ideas, words: day.words?.length > 0 };

  // Today
  add('today', 'Daily', [`Daily, for ${spokenDate(day.date)}.`, day.intro || '']);
  for (const s of day.stories || []) {
    const src = sourceName(s.src);
    add('today', s.title, [s.title, src ? `From ${src}.` : '', s.why]);
  }

  // Deep dive
  if (has.deep) {
    const d = day.deep;
    add('deep', d.title, ['The deep dive.', d.title, d.lede]);
    for (const sec of d.sections || []) add('deep', sec.h, [sec.h, ...(sec.p || [])]);
    if (d.watch?.length) add('deep', 'What to watch', ['What to watch.', ...d.watch]);
    if (d.read) add('deep', 'How to read it', [d.read]);
  }

  // Concept drills and words, in the tabs' order
  for (const tab of TAB_ORDER.slice(2)) {
    if (!has[tab]) continue;
    if (tab === 'words') {
      day.words.forEach((w, i) => {
        add('words', w.w, [i === 0 ? 'Words from the news.' : '', `${w.w}, ${w.pos}.`, w.sense, w.ety ? `Origin. ${w.ety}` : '', w.hist ? `History. ${w.hist}` : '']);
      });
      continue;
    }
    const l = day.learn[tab];
    add(tab, l.concept, [`${tabName(tab)}.`, l.concept, l.oneline || '']);
    if (l.facts?.length) add(tab, l.factsTitle || 'Key facts', [l.factsTitle || 'Key facts.', ...l.facts.map((f) => `${f.k}: ${f.v}`)]);
    for (const sec of l.sections || []) add(tab, sec.h, [sec.h, ...(sec.p || [])]);
    if (l.terms?.length) add(tab, 'Terms', ['Terms.', ...l.terms.map((t) => `${t.t}. ${t.d}`)]);
    if (l.think) add(tab, 'A question to sit with', ['A question to sit with.', l.think]);
  }

  add(parts.at(-1)?.tab || 'today', 'The end', ["That's Daily for today."]);
  return parts;
}

/** Pauses, in seconds, used when the audio is made (the phone's voice uses its own). */
export const PAUSE = { seg: 0.4, part: 0.9, tab: 1.4 };
