// Small text helpers shared by the morning job: feed parsing, words and story grouping.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
export function decode(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
}
export function plain(s) {
  // Feeds escape their HTML, so decode first, then strip tags, then decode what's left.
  return decode(decode(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}
export function clip(s, n) {
  s = String(s || '').trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '));
  return end > n * 0.5 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…';
}

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
};

/** Items from an RSS or Atom feed: { title, url, line, t }. */
export function parseFeed(xml) {
  const out = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const b of blocks) {
    const title = plain(tag(b, 'title'));
    let url = plain(tag(b, 'link'));
    if (!url) url = (b.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || '';
    url = decode(url).trim();
    const line = plain(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content'));
    const when = plain(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date'));
    const t = when ? new Date(when) : null;
    if (!title || !/^https:\/\//.test(url)) continue;
    out.push({ title, url, line: clip(line, 240), t: t && !Number.isNaN(t.getTime()) ? t.toISOString() : null });
  }
  return out;
}

export const STOP = new Set(
  `a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my no nor not now of off on once only or other our ours out over own same she should so some such than that the their theirs them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours new says say said after amid over live update updates latest report reports watch video photos how why what who year years day days week weeks first last one two three four five six could may might will still back get gets make makes take takes us man woman people`.split(/\s+/)
);

/** Lower-case content words of a headline, with a crude plural fold. */
export function words(s) {
  return (String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().match(/[a-z][a-z'-]+/g) || [])
    .map((w) => w.replace(/'s$/, '').replace(/^'+|'+$/g, ''))
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}
/** Capitalised words that aren't the first word: names, places, organisations. */
export function names(s) {
  const toks = String(s).split(/\s+/);
  const out = [];
  toks.forEach((tk, i) => {
    const w = tk.replace(/[^\p{L}\p{N}'’-]/gu, '').replace(/['’]s$/, '');
    if (w.length > 1 && /^\p{Lu}/u.test(w) && (i > 0 || !STOP.has(w.toLowerCase()))) out.push(w);
  });
  return out;
}

/** Runs of capitalised words in a headline, as names to look up: "Warren Buffett", "G20". */
export function phrases(s) {
  const toks = String(s).replace(/[:;,.!?“”"‘()]/g, ' | ').split(/\s+/);
  const out = [];
  let cur = [];
  toks.forEach((tk, i) => {
    const w = tk.replace(/[^\p{L}\p{N}'’-]/gu, '').replace(/['’]s$/, '');
    const cap = w.length > 1 && /^\p{Lu}/u.test(w) && !(i === 0 && STOP.has(w.toLowerCase()));
    if (cap && tk !== '|') cur.push(w);
    else if (cur.length) { out.push(cur.join(' ')); cur = []; }
  });
  if (cur.length) out.push(cur.join(' '));
  return [...new Set(out)].sort((a, b) => b.split(' ').length - a.split(' ').length);
}

/** Groups items that tell the same story. Items need .title; returns arrays of items. */
export function group(items) {
  const keys = items.map((it) => {
    const w = new Set(words(it.title + ' ' + it.line.split('. ')[0]));
    const nm = new Set(names(it.title).map((x) => words(x)[0]).filter(Boolean));
    return { w, nm };
  });
  const clusters = [];
  items.forEach((it, i) => {
    let best = null;
    let bestScore = 0;
    for (const c of clusters) {
      let s = 0;
      for (const j of c.idx) {
        const a = keys[i];
        const b = keys[j];
        let shared = 0;
        let sharedNames = 0;
        for (const w of a.w) if (b.w.has(w)) shared++;
        for (const w of a.nm) if (b.nm.has(w)) sharedNames++;
        const sim = shared / Math.max(1, Math.min(a.w.size, b.w.size));
        if (shared >= 3 && sim >= 0.34 && sharedNames >= 1) s = Math.max(s, sim + sharedNames * 0.1);
        else if (sharedNames >= 2 && shared >= 3) s = Math.max(s, 0.4 + sharedNames * 0.1);
      }
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    if (best) best.idx.push(i);
    else clusters.push({ idx: [i] });
  });
  return clusters.map((c) => c.idx.map((i) => items[i]));
}
