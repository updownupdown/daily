import { BUILD_ID, BUILD_TIME } from './build.js';

/* ---------------- helpers ---------------- */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https:\/\//.test(u || '') ? esc(u) : '#');
const link = (u, text) => `<a href="${safeUrl(u)}" target="_blank" rel="noopener">${esc(text)}</a>`;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const TABS = [
  { id: 'today', label: 'Today' },
  { id: 'deep', label: 'Deep dive' },
  { id: 'mind', label: 'Mind' },
  { id: 'words', label: 'Words' },
  { id: 'tech', label: 'Tech' },
  { id: 'ideas', label: 'Ideas' },
];
const LEARN_LABEL = { mind: 'Mind', tech: 'Tech', ideas: 'Ideas', words: 'Words' };

function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
const fmt = (iso, opts) => parseDate(iso).toLocaleDateString('en-CA', opts);
const longDate = (iso) => fmt(iso, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const shortDate = (iso) => fmt(iso, { weekday: 'short', month: 'short', day: 'numeric' });

async function getJSON(path) {
  const res = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

/* ---------------- state ---------------- */
let INDEX = null; // { latest, days: [{date, top, deep, mind, tech, ideas, words}] }
const dayCache = new Map();

async function loadIndex() {
  try {
    INDEX = await getJSON('./days/index.json');
  } catch {
    INDEX = INDEX || { latest: null, days: [] };
  }
  return INDEX;
}
async function loadDay(date) {
  if (dayCache.has(date)) return dayCache.get(date);
  const day = await getJSON(`./days/${date}.json`);
  dayCache.set(date, day);
  return day;
}

function tabsFor(day) {
  return TABS.filter((t) => {
    if (t.id === 'today') return true;
    if (t.id === 'deep') return !!day.deep;
    if (t.id === 'words') return Array.isArray(day.words) && day.words.length > 0;
    return !!day.learn?.[t.id];
  });
}

/* ---------------- routing ---------------- */
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'archive') return { view: 'archive' };
  if (parts[0] === 'settings') return { view: 'settings' };
  const date = DATE_RE.test(parts[0] || '') ? parts[0] : null;
  const tab = date ? parts[1] || 'today' : 'today';
  return { view: 'day', date, tab };
}
const dayHref = (date, tab = 'today') => `#/${date}${tab === 'today' ? '' : '/' + tab}`;

async function render() {
  const r = route();
  $('archive-link').classList.toggle('on', r.view === 'archive');
  $('settings-link').classList.toggle('on', r.view === 'settings');
  if (r.view === 'archive') return renderArchive();
  if (r.view === 'settings') return renderSettings();
  return renderDay(r.date || INDEX.latest, r.tab);
}

function setDayNav(date) {
  const days = INDEX.days.map((d) => d.date);
  const i = days.indexOf(date);
  const newer = i > 0 ? days[i - 1] : null;
  const older = i >= 0 && i < days.length - 1 ? days[i + 1] : null;
  const tab = route().tab || 'today';
  const prev = $('prev');
  const next = $('next');
  prev.disabled = !older;
  next.disabled = !newer;
  prev.onclick = () => older && (location.hash = dayHref(older, tab));
  next.onclick = () => newer && (location.hash = dayHref(newer, tab));
  $('daylabel').textContent = date ? (date === INDEX.latest ? 'Today' : shortDate(date)) : '';
}

function setTabs(day, date, current) {
  const el = $('tabs');
  if (!day) {
    el.innerHTML = '';
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.innerHTML = tabsFor(day)
    .map((t) => `<button class="tab" role="tab" type="button" data-tab="${t.id}" aria-selected="${t.id === current}">${esc(t.label)}</button>`)
    .join('');
  el.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => (location.hash = dayHref(date, b.dataset.tab))));
  el.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function show(html) {
  const main = $('main');
  main.innerHTML = `<div class="view">${html}</div>`;
  window.scrollTo(0, 0);
}

/* ---------------- day views ---------------- */
async function renderDay(date, tab) {
  if (!date) {
    setTabs(null);
    setDayNav(null);
    return show(`<div class="wrap empty">No days published yet.</div>`);
  }
  setDayNav(date);
  let day;
  try {
    day = await loadDay(date);
  } catch {
    setTabs(null);
    return show(`<div class="wrap empty">That day isn't available${navigator.onLine ? '' : ' offline'}. <a href="#/archive">Open the archive</a>.</div>`);
  }
  const avail = tabsFor(day).map((t) => t.id);
  if (!avail.includes(tab)) tab = 'today';
  setTabs(day, date, tab);
  document.title = tab === 'today' ? `Daily · ${shortDate(date)}` : `${TABS.find((t) => t.id === tab).label} · Daily`;
  if (tab === 'deep') return show(viewDeep(day));
  if (tab === 'words') return show(viewWords(day, date));
  if (tab === 'mind' || tab === 'tech' || tab === 'ideas') return show(viewLearn(day, date, tab));
  show(viewToday(day, date));
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => (location.hash = dayHref(date, b.dataset.go))));
}

function footer(day) {
  return `<footer class="site"><p>${esc(day.refreshed || '')}</p><p>Written each morning by Claude from the linked sources. Each claim is as its source reported it that day.</p></footer>`;
}
function sources(list, note) {
  if (!list?.length && !note) return '';
  const links = (list || []).map((s) => link(s.u, s.n)).join(' · ');
  return `<p class="srcs">${links ? 'Sources: ' + links + '.' : ''}${note ? ' ' + esc(note) : ''}</p>`;
}
const paras = (arr) => (arr || []).map((p) => `<p>${esc(p)}</p>`).join('');
const sectionsHtml = (secs) => (secs || []).map((s) => `<h2>${esc(s.h)}</h2>${paras(s.p)}`).join('');

function viewToday(day, date) {
  const stories = (day.stories || [])
    .map(
      (s) => `<li class="story">
      <span class="kind">${esc(s.kind)}${s.top && day.deep ? '<span class="more">Deep dive</span>' : ''}</span>
      <h2>${s.top && day.deep ? `<button type="button" data-go="deep">${esc(s.title)}</button>` : esc(s.title)}</h2>
      <p>${esc(s.why)}</p>
      <span class="src">${link(s.url, s.src)}</span>
    </li>`
    )
    .join('');
  const cards = [];
  if (day.deep) cards.push({ go: 'deep', k: 'Deep dive', c: 'var(--t-deep)', t: day.deep.title, d: day.deep.kind?.replace(/^Today's deep dive · /, '') });
  for (const k of ['mind', 'tech', 'ideas']) {
    const l = day.learn?.[k];
    if (l) cards.push({ go: k, k: LEARN_LABEL[k], c: `var(--t-${k})`, t: l.concept, d: l.oneline });
  }
  if (day.words?.length) cards.push({ go: 'words', k: 'Words', c: 'var(--t-words)', t: day.words.map((w) => w.w).join(', '), d: 'Meaning, origin and history.' });
  // Keep the order of the tabs: deep, mind, words, tech, ideas.
  const order = ['deep', 'mind', 'words', 'tech', 'ideas'];
  cards.sort((a, b) => order.indexOf(a.go) - order.indexOf(b.go));
  const deeper = cards.length
    ? `<section class="deeper" aria-labelledby="deeper-h"><h2 id="deeper-h">Go deeper</h2><p class="sub">One story in depth, and a concept or two to learn.</p><div class="cards">${cards
        .map((c) => `<button class="card" type="button" data-go="${c.go}" style="--c:${c.c}"><span class="k">${esc(c.k)}</span><span class="t">${esc(c.t)}</span>${c.d ? `<span class="d">${esc(trim(c.d, 110))}</span>` : ''}</button>`)
        .join('')}</div></section>`
    : '';
  return `<div class="wrap">
    <p class="dateline">${esc(longDate(date))}</p>
    <h1 class="headline">${date === INDEX.latest ? "Today's brief" : 'The brief'}</h1>
    ${day.intro ? `<p class="intro">${esc(day.intro)}</p>` : ''}
    <ol class="stories">${stories}</ol>
    ${deeper}
    ${footer(day)}
  </div>`;
}
function trim(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, s.lastIndexOf(' ', n)) + '…' : s;
}

function viewDeep(day) {
  const d = day.deep;
  const tl = (d.timeline || [])
    .map((x) => `<li class="${x.now ? 'now' : ''}"><span class="yr">${esc(x.y)}</span><p>${esc(x.t)}${x.s ? ` <span>${esc(x.s)}</span>` : ''}</p></li>`)
    .join('');
  return `<div class="band"><div class="wrap">
    <span class="kind">${esc(d.kind || 'Deep dive')}</span>
    <h1>${esc(d.title)}</h1>
    <p class="lede">${esc(d.lede)}</p>
    ${tl ? `<ol class="tl">${tl}</ol>` : ''}
    <div class="prose">${sectionsHtml(d.sections)}</div>
    ${d.watch?.length ? `<h3 class="h-small">What to watch</h3><ul class="watch">${d.watch.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${d.read ? `<div class="readit">${esc(d.read)}</div>` : ''}
    ${sources(d.sources, d.note)}
  </div></div>
  <div class="wrap">${footer(day)}</div>`;
}

function viewLearn(day, date, tab) {
  const l = day.learn[tab];
  const story = l.story ? ` · from the story on ${esc(l.story)}` : '';
  const facts = l.facts?.length
    ? `<section class="facts"><h3>${esc(l.factsTitle || 'Key facts')}</h3><dl>${l.facts.map((f) => `<dt>${esc(f.k)}</dt><dd>${esc(f.v)}</dd>`).join('')}</dl></section>`
    : '';
  const terms = l.terms?.length
    ? `<h3 class="h-small" style="color:var(--c)">Terms</h3><ul class="terms">${l.terms.map((t) => `<li><b>${esc(t.t)}.</b> ${esc(t.d)}</li>`).join('')}</ul>`
    : '';
  return `<div class="wrap learn" data-tab="${tab}">
    <span class="kind">${esc(LEARN_LABEL[tab])}${story}</span>
    <h1 class="concept">${esc(l.concept)}</h1>
    ${l.oneline ? `<p class="oneline"><b>In one line.</b> ${esc(l.oneline)}</p>` : ''}
    ${facts}
    <div class="prose">${sectionsHtml(l.sections)}</div>
    ${terms}
    ${l.think ? `<div class="think"><span class="kind">A question to sit with</span><p>${esc(l.think)}</p></div>` : ''}
    ${l.further ? `<p class="further"><b>To go further:</b> ${l.further.u ? link(l.further.u, l.further.n) : esc(l.further.n)}${l.further.why ? `. ${esc(l.further.why)}` : ''}</p>` : ''}
    ${sources(l.sources, l.note)}
    ${footer(day)}
  </div>`;
}

function viewWords(day) {
  const words = day.words
    .map(
      (x) => `<div class="word"><h2>${esc(x.w)}</h2><p class="pos">${esc(x.pos)}${x.story ? ` · from the story on ${esc(x.story)}` : ''}</p><p>${esc(x.sense)}</p><p><b>Origin.</b> ${esc(x.ety)}</p>${x.hist ? `<p><b>History.</b> ${esc(x.hist)}</p>` : ''}</div>`
    )
    .join('');
  return `<div class="wrap learn" data-tab="words">
    <span class="kind">Words</span>
    <h1 class="concept">Three words from the news</h1>
    <div style="margin-top:22px">${words}</div>
    ${footer(day)}
  </div>`;
}

/* ---------------- archive ---------------- */
function renderArchive() {
  setTabs(null);
  setDayNav(null);
  document.title = 'Archive · Daily';
  const items = INDEX.days;
  const html = `<div class="wrap">
    <h1 class="headline">Archive</h1>
    <input class="search" id="q" type="search" placeholder="Search headlines, concepts and words" aria-label="Search the archive" autocomplete="off">
    <div id="list"></div>
    <p class="note">Days stay here for one year. ${items.length} ${items.length === 1 ? 'day' : 'days'} so far.</p>
  </div>`;
  show(html);
  const draw = (q) => {
    q = q.trim().toLowerCase();
    const hits = items.filter((d) => !q || JSON.stringify(d).toLowerCase().includes(q));
    let out = '';
    let month = '';
    for (const d of hits) {
      const m = fmt(d.date, { month: 'long', year: 'numeric' });
      if (m !== month) {
        if (month) out += '</ul>';
        out += `<h2 class="month">${esc(m)}</h2><ul class="days">`;
        month = m;
      }
      const chips = [
        d.mind && `<span class="chip" data-k="mind">${esc(d.mind)}</span>`,
        d.tech && `<span class="chip" data-k="tech">${esc(d.tech)}</span>`,
        d.ideas && `<span class="chip" data-k="ideas">${esc(d.ideas)}</span>`,
        ...(d.words || []).map((w) => `<span class="chip" data-k="words">${esc(w)}</span>`),
      ].filter(Boolean);
      out += `<li><a href="${dayHref(d.date)}"><span class="d"><b>${esc(fmt(d.date, { day: 'numeric' }))}</b>${esc(fmt(d.date, { weekday: 'short' }))}</span><span><span class="t">${esc(d.top || 'The brief')}</span>${chips.length ? `<span class="chips">${chips.join('')}</span>` : ''}</span></a></li>`;
    }
    if (month) out += '</ul>';
    $('list').innerHTML = out || `<p class="empty">Nothing matches.</p>`;
  };
  draw('');
  $('q').addEventListener('input', (e) => draw(e.target.value));
}

/* ---------------- settings and updates ---------------- */
function buildLabel() {
  const d = new Date(BUILD_TIME);
  if (!BUILD_TIME || Number.isNaN(d.getTime())) return 'Development build';
  return d.toLocaleString('en-CA', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

async function checkForUpdate() {
  if (BUILD_ID === 'dev') return 'current';
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    reg?.update().catch(() => {});
  } catch {
    /* ignore */
  }
  try {
    const live = await getJSON('./version.json');
    return typeof live.id === 'string' && live.id !== BUILD_ID ? 'available' : 'current';
  } catch {
    return 'offline';
  }
}
async function reloadToUpdate() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
  } catch {
    /* ignore */
  }
  location.reload();
}
async function checkOnLaunch() {
  if ((await checkForUpdate()) !== 'available' || document.querySelector('.toast')) return;
  toast('A new version of Daily is ready.', 'Reload', reloadToUpdate);
}
function toast(text, action, fn) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(text)}</span><button type="button">${esc(action)}</button>`;
  t.querySelector('button').addEventListener('click', () => {
    t.querySelector('button').disabled = true;
    fn();
    if (action !== 'Reload') t.remove();
  });
  document.body.append(t);
  return t;
}

function renderSettings() {
  setTabs(null);
  setDayNav(null);
  document.title = 'Settings · Daily';
  const size = document.documentElement.dataset.size || 'medium';
  show(`<div class="wrap">
    <h1 class="headline">Settings</h1>
    <div class="setting">
      <div class="txt"><strong>Text size</strong><span>For the stories and the long reads.</span></div>
      <div class="seg" id="size">${['small', 'medium', 'large'].map((s) => `<button type="button" data-s="${s}" aria-pressed="${s === size}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>
    </div>
    <div class="setting">
      <div class="txt"><strong>Updates</strong><span id="upd">Version from ${esc(buildLabel())}.</span></div>
      <button class="btn" id="check" type="button">Check for updates</button>
    </div>
    <div class="setting">
      <div class="txt"><strong>New days</strong><span>A new brief is published every morning at 6 AM Toronto time. Opening the app shows it.</span></div>
    </div>
    <div class="setting">
      <div class="txt"><strong>Archive</strong><span>Days stay for one year, then drop off.</span></div>
      <a class="btn" href="#/archive" style="text-decoration:none">Open</a>
    </div>
  </div>`);
  $('size').querySelectorAll('button').forEach((b) =>
    b.addEventListener('click', () => {
      document.documentElement.dataset.size = b.dataset.s;
      try {
        localStorage.setItem('daily.size', b.dataset.s);
      } catch {
        /* ignore */
      }
      $('size').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    })
  );
  const btn = $('check');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = 'Checking…';
    const state = await checkForUpdate();
    if (state === 'available') {
      $('upd').textContent = 'A new version is ready. Reloading…';
      btn.textContent = 'Reloading…';
      await reloadToUpdate();
      return;
    }
    $('upd').textContent = state === 'offline' ? "Couldn't reach the site. Check your connection." : `You're up to date. Version from ${buildLabel()}.`;
    btn.textContent = 'Check for updates';
    btn.disabled = false;
  });
}

/* ---------------- start ---------------- */
async function start() {
  await loadIndex();
  addEventListener('hashchange', render);
  await render();
  if ('serviceWorker' in navigator && BUILD_ID !== 'dev') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  checkOnLaunch();
  // When the app comes back to the front (it may have sat open overnight), look for a new day.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    const before = INDEX.latest;
    await loadIndex();
    if (INDEX.latest && INDEX.latest !== before) {
      const r = route();
      if (r.view === 'day' && (!r.date || r.date === before)) {
        if (!r.date) render();
        else if (!document.querySelector('.toast')) {
          const t = toast("Today's brief is here.", 'Open', () => (location.hash = '#/'));
          setTimeout(() => t.remove(), 12000);
        }
      }
    }
    checkOnLaunch();
  });
}
start();
