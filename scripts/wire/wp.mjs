// Wikipedia calls for the morning job. Wikimedia asks scripts to name themselves.
const UA = 'DailyBrief/2.0 (https://github.com/updownupdown/daily; personal news reader)';
const API = 'https://en.wikipedia.org/w/api.php';
const REST = 'https://en.wikipedia.org/api/rest_v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One request at a time, a short gap between them, and a proper wait when Wikipedia says to slow down.
let last = 0;
export async function getJSON(url, tries = 5) {
  for (let i = 1; ; i++) {
    const gap = 250 - (Date.now() - last);
    if (gap > 0) await sleep(gap);
    last = Date.now();
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status === 503) {
        const wait = Math.min(60, Number(res.headers.get('retry-after')) || 5 * i);
        if (i >= tries) throw new Error(`${res.status} ${url}`);
        await sleep(wait * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.json();
    } catch (e) {
      if (i >= tries) throw e;
      await sleep(1500 * i);
    }
  }
}
export async function api(params) {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params });
  return getJSON(`${API}?${q}`);
}

/** Wikipedia's own daily feed: featured article, most read, In the news, On this day. */
export async function featured(date) {
  const [y, m, d] = date.split('-');
  return (await getJSON(`${REST}/feed/featured/${y}/${m}/${d}`)) || {};
}

/** Intro text, short description and canonical title for up to 20 titles at a time. */
export async function intros(titles, { sentences = 0 } = {}) {
  const out = new Map();
  const uniq = [...new Set(titles.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 20) {
    const batch = uniq.slice(i, i + 20);
    const r = await api({
      action: 'query',
      prop: 'extracts|description|pageprops',
      ppprop: 'disambiguation',
      exintro: '1',
      explaintext: '1',
      ...(sentences ? { exsentences: String(sentences) } : {}),
      exlimit: 'max',
      redirects: '1',
      titles: batch.join('|'),
    });
    const alias = new Map();
    for (const n of r?.query?.normalized || []) alias.set(n.to, n.from);
    for (const n of r?.query?.redirects || []) alias.set(n.to, alias.get(n.from) || n.from);
    for (const p of r?.query?.pages || []) {
      if (p.missing || p.invalid) continue;
      const info = { title: p.title, extract: (p.extract || '').trim(), desc: p.description || '', disambig: p.pageprops?.disambiguation !== undefined || /^Topics referred to by the same term/i.test(p.description || '') };
      out.set(p.title, info);
      if (alias.has(p.title)) out.set(alias.get(p.title), info);
    }
  }
  return out;
}

/** Article titles found by Wikipedia's own search. */
export async function search(q, limit = 3) {
  const r = await api({ action: 'query', list: 'search', srsearch: q, srlimit: String(limit), srnamespace: '0', srprop: '' });
  return (r?.query?.search || []).map((x) => x.title);
}

/** Outgoing article links of a few pages: Map(pageTitle -> Set(linkTitle)). */
export async function links(titles) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += 10) {
    const batch = titles.slice(i, i + 10);
    let cont = {};
    for (let round = 0; round < 6; round++) {
      const r = await api({ action: 'query', prop: 'links', plnamespace: '0', pllimit: 'max', redirects: '1', titles: batch.join('|'), ...cont });
      for (const p of r?.query?.pages || []) {
        const set = out.get(p.title) || new Set();
        for (const l of p.links || []) set.add(l.title);
        out.set(p.title, set);
      }
      if (!r?.continue) break;
      cont = r.continue;
    }
  }
  return out;
}

export const articleUrl = (t) => `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`;
