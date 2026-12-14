/* Wikipedia links: the day file names terms, the app finds them in the text,
   marks the first use of each with a dotted underline, and reads the article from Wikipedia's
   free public API when tapped. No AI runs for this after the 5 AM brief. */

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SKIP = 'a, button, .wk, .srcs, footer, script, style, .kind, .sheet-head';
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Normalise the day file's list: [{t, w}] where t is the text and w the article title. */
export function terms(day) {
  const list = Array.isArray(day?.wiki) ? day.wiki : [];
  const seen = new Set();
  return list
    .map((x) => (typeof x === 'string' ? { t: x, w: x } : { t: x?.t, w: x?.w || x?.t }))
    .filter((x) => typeof x.t === 'string' && x.t.trim().length > 1 && typeof x.w === 'string')
    .filter((x) => !seen.has(x.t.toLowerCase()) && seen.add(x.t.toLowerCase()))
    .sort((a, b) => b.t.length - a.t.length);
}

/** Mark the first use of each term inside root. */
export function linkTerms(root, list) {
  if (!root || !list.length) return 0;
  const norm = (t) => t.replace(/’/g, "'").toLowerCase();
  const pending = new Map(list.map((x) => [norm(x.t), x]));
  const pattern = new RegExp(
    `(^|[^\\p{L}\\p{N}])(${list.map((x) => reEsc(x.t).replace(/'/g, "['’]")).join('|')})(e?s)?(?=$|[^\\p{L}\\p{N}])`,
    'iu'
  );
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  let made = 0;
  for (let node of nodes) {
    while (pending.size && node) {
      const m = pattern.exec(node.nodeValue);
      if (!m) break;
      const key = norm(m[2]);
      const item = pending.get(key);
      const start = m.index + m[1].length;
      const end = start + m[2].length + (m[3] || '').length;
      const caseOk = !item || !/[A-Z]/.test(item.t) || m[2].replace(/’/g, "'") === item.t;
      if (!item || !caseOk) {
        // already linked earlier, or a capitalised name in lower case: step past it
        node = node.splitText(end);
        continue;
      }
      pending.delete(key);
      const rest = node.splitText(start);
      const after = rest.splitText(end - start);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wk';
      b.dataset.wiki = item.w;
      b.setAttribute('aria-label', `${rest.nodeValue}, open the Wikipedia article`);
      b.textContent = rest.nodeValue;
      rest.replaceWith(b);
      made++;
      node = after;
    }
    if (!pending.size) break;
  }
  return made;
}

/* ---------- reading the article ---------- */
const API = 'https://en.wikipedia.org';
const cache = new Map();
const DROP = /^(see also|references|external links|notes|further reading|bibliography|sources|citations|footnotes|works cited|explanatory notes|notes and references)$/i;

async function getJson(url) {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`Wikipedia ${r.status}`);
  return r.json();
}

/** Lead summary and the article's text, split into sections. */
export async function article(title) {
  if (cache.has(title)) return cache.get(title);
  const key = encodeURIComponent(title.replace(/ /g, '_'));
  const job = (async () => {
    const [sum, full] = await Promise.allSettled([
      getJson(`${API}/api/rest_v1/page/summary/${key}?redirect=true`),
      getJson(
        `${API}/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&format=json&formatversion=2&origin=*&titles=${encodeURIComponent(title)}`
      ),
    ]);
    const s = sum.status === 'fulfilled' ? sum.value : null;
    const page = full.status === 'fulfilled' ? full.value?.query?.pages?.[0] : null;
    if (!s && (!page || page.missing)) throw new Error('not found');
    const sections = [];
    let cur = { h: '', level: 1, p: [] };
    for (const raw of String(page?.extract || '').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const h = /^(={2,6})\s*(.+?)\s*\1$/.exec(line);
      if (h) {
        if (cur.p.length || cur.h) sections.push(cur);
        cur = { h: h[2], level: h[1].length, p: [] };
      } else cur.p.push(line);
    }
    if (cur.p.length || cur.h) sections.push(cur);
    // drop reference-style sections and their subsections, and empty headings
    const kept = [];
    let dropLevel = 0;
    for (const sec of sections) {
      if (dropLevel && sec.level > dropLevel) continue;
      dropLevel = 0;
      if (DROP.test(sec.h)) {
        dropLevel = sec.level;
        continue;
      }
      kept.push(sec);
    }
    const url =
      s?.content_urls?.mobile?.page || s?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${key}`;
    return {
      title: s?.title || page?.title || title,
      desc: s?.description || '',
      lead: s?.extract || '',
      thumb: /^https:\/\/upload\.wikimedia\.org\//.test(s?.thumbnail?.source || '') ? s.thumbnail.source : '',
      sections: kept,
      url: /^https:\/\/[a-z.]*wikipedia\.org\//.test(url) ? url : `https://en.wikipedia.org/wiki/${key}`,
    };
  })();
  cache.set(title, job);
  job.catch(() => cache.delete(title));
  return job;
}

/** The panel body: Wikipedia's own summary set apart at the top, then each section as an accordion. */
export function articleHtml(a) {
  const P = (arr) => arr.map((p) => `<p>${esc(p)}</p>`).join('');
  const leadSec = a.sections[0] && !a.sections[0].h ? a.sections[0] : null;
  const leadParas = leadSec ? leadSec.p : [];
  const summary = a.lead ? [a.lead] : leadParas.slice(0, 1);
  // Wikipedia's summary is its first paragraph(s) with brackets and pronunciations taken out,
  // so a plain text match misses it. Treat an intro paragraph as already shown when most of
  // its words are in the summary.
  const words = (t) => (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
  const sumWords = new Set(words(summary.join(' ')));
  const shown = (p) => {
    const w = words(p);
    if (!w.length) return true;
    return w.filter((x) => sumWords.has(x)).length / w.length >= 0.7;
  };
  const moreLead = leadParas.filter((p) => !shown(p));

  // group the rest by top-level section, keeping subsections inside
  const groups = [];
  if (moreLead.length) groups.push({ h: 'Introduction', body: P(moreLead) });
  let g = null;
  for (const sec of leadSec ? a.sections.slice(1) : a.sections) {
    if (sec.level <= 2 || !g) {
      g = { h: sec.h, body: P(sec.p) };
      groups.push(g);
    } else {
      g.body += `<h4 class="wk-sub">${esc(sec.h)}</h4>${P(sec.p)}`;
    }
  }
  const acc = groups
    .filter((x) => x.body)
    .map((x) => `<details class="wk-acc"><summary>${esc(x.h)}</summary><div class="prose">${x.body}</div></details>`)
    .join('');
  return `
    <article class="wk-art">
      <section class="wk-sum prose" aria-label="Summary">
        ${a.thumb ? `<img class="wk-thumb" src="${esc(a.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
        <span class="wk-k">Summary</span>
        ${a.desc ? `<p class="wk-desc">${esc(a.desc)}</p>` : ''}
        ${P(summary)}
      </section>
      ${acc}
      <p class="wk-credit">From Wikipedia, the free encyclopedia, under CC BY-SA 4.0. <a href="${esc(a.url)}" target="_blank" rel="noopener">Open on Wikipedia</a></p>
    </article>`;
}
