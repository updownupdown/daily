import { BUILD_ID, BUILD_TIME } from './build.js';
import * as WXM from './weather.js';
import * as WK from './wiki.js';
import { Player, savedSpot } from './player.js';
import { tabName } from './speech.js';

/* ---------------- helpers ---------------- */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https:\/\//.test(u || '') ? esc(u) : '#');
const link = (u, text) => `<a href="${safeUrl(u)}" target="_blank" rel="noopener">${esc(text)}</a>`;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TZ = 'America/Toronto';
const PUBLISH_HOUR = 7; // the morning job runs at 6 AM Toronto time; GitHub can start it a little late
const RECHECK_MS = 5 * 60 * 1000;

const svg = (body, w = 1.9) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  today: '<path d="M4 5h12v14H6a2 2 0 0 1-2-2z"/><path d="M16 9h4v8a2 2 0 0 1-2 2h-2"/><path d="M7 9h6M7 12h6M7 15h4"/>',
  deep: '<path d="M12 3 3 8l9 5 9-5z"/><path d="m3 12.5 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  mind: '<path d="M9 21v-3H7a2 2 0 0 1-2-2v-3l-2-1 2-3.2A7 7 0 0 1 19 10c0 2.4-.9 4-2 5.2V21"/>',
  words: '<path d="M5 20 12 4l7 16M8 14.5h8"/>',
  tech: '<circle cx="12" cy="12" r="1.8"/><ellipse cx="12" cy="12" rx="9" ry="3.8"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(120 12 12)"/>',
  ideas: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.4c.8.8 1 1.6 1 2.6h6c0-1 .2-1.8 1-2.6A6 6 0 0 0 12 3z"/>',
  archive: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  prev: '<path d="m15 6-6 6 6 6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  listen: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="5" height="7" rx="2"/><rect x="16" y="14" width="5" height="7" rx="2"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke-linejoin="round"/>',
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none"/>',
  back: '<path d="M18 6v12M15 6 6 12l9 6z" fill="currentColor" stroke-linejoin="round"/>',
  fwd: '<path d="M6 6v12M9 6l9 6-9 6z" fill="currentColor" stroke-linejoin="round"/>',
  rew: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 3.5v4h4"/>',
  ffw: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 3.5v4h-4"/>',
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.5" cy="6.5" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="17.5" r="1" fill="currentColor"/>',
};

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
const fmt = (iso, opts) => parseDate(iso).toLocaleDateString('en-US', opts);
const longDate = (iso) => fmt(iso, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const shortDate = (iso) => fmt(iso, { weekday: 'short', month: 'short', day: 'numeric' });
const headDate = (iso) => fmt(iso, { weekday: 'long', month: 'short', day: 'numeric' });
const midDate = (iso) => fmt(iso, { weekday: 'long', month: 'long', day: 'numeric' });

/** The date and hour right now in Toronto, whatever the device's own time zone. */
function torontoNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}
const todayTO = () => torontoNow().date;
const clock = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
};

async function getJSON(path) {
  const res = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

/* ---------------- state ---------------- */
let INDEX = { latest: null, days: [] }; // { latest, days: [{date, top, mind, tech, ideas, words, published}] }
let ONLINE_INDEX = false; // did the last index load come from the network?
let CHECKING = false;
let LAST_CHECK = 0;
let rendered = null; // key of the day view on screen, "date/tab"
let lastDayHash = '';
let dayTitle = 'Daily';
const dayCache = new Map();

async function loadIndex() {
  try {
    const fresh = await getJSON('./days/index.json');
    if (fresh?.latest && fresh.latest !== INDEX.latest) dayCache.delete(fresh.latest);
    INDEX = fresh;
    ONLINE_INDEX = true;
  } catch {
    ONLINE_INDEX = false;
    if (!INDEX.days.length) {
      // Offline first launch: the service worker may still hold the last copy.
      try {
        const res = await fetch('./days/index.json');
        if (res.ok) INDEX = await res.json();
      } catch {
        /* nothing saved yet */
      }
    }
  }
  LAST_CHECK = Date.now();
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

/* ---------------- freshness ---------------- */
/** Where the newest brief stands against Toronto's clock. */
function freshness() {
  const now = torontoNow();
  const latest = INDEX.latest;
  if (latest && latest >= now.date) return { state: 'current', now };
  if (now.hour < PUBLISH_HOUR) return { state: 'early', now }; // yesterday's brief is still the newest one due
  return { state: 'late', now };
}

function setStatus(date) {
  const el = $('status');
  if (!date) return;
  const latest = INDEX.latest;
  let text;
  let tone;
  if (CHECKING) {
    text = 'Checking for news';
    tone = 'busy';
  } else if (date !== latest) {
    text = date > latest ? 'Not published' : 'From the archive';
    tone = 'none';
  } else if (!ONLINE_INDEX) {
    text = 'Offline · saved copy';
    tone = 'warn';
  } else {
    const f = freshness().state;
    if (f === 'current') {
      text = "Today's brief · up to date";
      tone = 'ok';
    } else if (f === 'early') {
      text = 'Up to date · next at 6 AM';
      tone = 'ok';
    } else {
      text = "Today's news isn't in yet";
      tone = 'warn';
    }
  }
  el.textContent = text;
  el.dataset.tone = tone;
}

/* ---------------- theme ---------------- */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
/** Colour the phone's status bar. A fresh tag is swapped in, which Android picks up more reliably than an edit. */
function setThemeColor(color) {
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  const m = document.createElement('meta');
  m.name = 'theme-color';
  m.id = 'theme-color';
  m.content = color;
  document.head.appendChild(m);
}
function applyTheme(pref) {
  const d = document.documentElement;
  pref = pref === 'light' || pref === 'dark' ? pref : 'system';
  d.dataset.theme = pref;
  const dark = pref === 'dark' || (pref === 'system' && darkQuery.matches);
  d.dataset.mode = dark ? 'dark' : 'light';
  setThemeColor(dark ? '#121417' : '#f2f3f5');
  redrawWeather();
}
darkQuery.addEventListener?.('change', () => applyTheme(document.documentElement.dataset.theme));
function store(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

/* ---------------- routing ---------------- */
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'archive') return { view: 'archive' };
  if (parts[0] === 'settings') return { view: 'settings' };
  if (parts[0] === 'weather') return { view: 'weather' };
  if (parts[0] === 'wiki' && parts[1]) return { view: 'wiki', arg: safeDecode(parts.slice(1).join('/')) };
  if (parts[0] === 'story' && DATE_RE.test(parts[1] || '') && parts[2]) return { view: 'story', arg: `${parts[1]}/${parts[2]}` };
  const date = DATE_RE.test(parts[0] || '') ? parts[0] : null;
  const tab = date ? parts[1] || 'today' : 'today';
  return { view: 'day', date, tab };
}
function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
const dayHref = (date, tab = 'today') => `#/${date}${tab === 'today' ? '' : '/' + tab}`;

async function render() {
  const r = route();
  if (r.view === 'archive' || r.view === 'settings' || r.view === 'weather' || r.view === 'wiki' || r.view === 'story') {
    if (!rendered) await renderDay(r.view === 'story' ? r.arg.split('/')[0] : INDEX.latest, 'today');
    return openSheet(r.view, r.arg);
  }
  closeSheet();
  lastDayHash = location.hash || '#/';
  const date = r.date || INDEX.latest;
  if (rendered === `${date}/${r.tab}`) {
    document.title = dayTitle; // back from a panel: keep the reading position
    return;
  }
  return renderDay(date, r.tab);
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
  prev.setAttribute('aria-label', older ? `Previous day, ${midDate(older)}` : 'No earlier day');
  next.setAttribute('aria-label', newer ? `Next day, ${midDate(newer)}` : 'No later day');
  $('when').innerHTML = date ? `<span class="short">${esc(headDate(date))}</span><span class="long">${esc(midDate(date))}</span>` : 'Daily';
  setStatus(date);
}

function setTabs(day, date, current) {
  const bar = $('tabbar');
  if (!day) {
    bar.hidden = true;
    return;
  }
  const avail = new Set(tabsFor(day).map((t) => t.id));
  bar.hidden = false;
  $('tabs').innerHTML = TABS.map(
    (t) =>
      `<button class="tb" type="button" data-tab="${t.id}" style="--c:var(--t-${t.id})" aria-label="${esc(t.label)}"${t.id === current ? ' aria-current="page"' : ''}${
        avail.has(t.id) ? '' : ' disabled'
      }>${svg(ICON[t.id], 1.9)}<span class="lbl">${esc(t.label)}</span></button>`
  ).join('');
  $('tabs')
    .querySelectorAll('.tb:not(:disabled)')
    .forEach((b) => b.addEventListener('click', () => (location.hash = dayHref(date, b.dataset.tab))));
}

let CUR_DAY = null;
let CUR_DATE = null;
let SLIDE = '';
function show(html) {
  $('main').innerHTML = `<div class="view${SLIDE ? ' slide-' + SLIDE : ''}">${html}</div>`;
  SLIDE = '';
  if (CUR_DAY) WK.linkTerms($('main').querySelector('.view'), WK.terms(CUR_DAY));
  window.scrollTo(0, 0);
  wireListen();
  markReading();
}

/* ---------------- day views ---------------- */
async function renderDay(date, tab) {
  if (!date) {
    rendered = null;
    setTabs(null);
    setDayNav(null);
    $('status').textContent = ONLINE_INDEX ? 'No days yet' : 'Offline';
    $('status').dataset.tone = 'none';
    return show(`<div class="wrap empty">No days published yet.</div>`);
  }
  setDayNav(date);
  CUR_DAY = null;
  let day;
  try {
    day = await loadDay(date);
  } catch {
    rendered = null;
    setTabs(null);
    return show(`<div class="wrap empty">That day isn't available${navigator.onLine ? '' : ' offline'}. <a href="#/archive">Open the archive</a>.</div>`);
  }
  const avail = tabsFor(day).map((t) => t.id);
  if (!avail.includes(tab)) tab = 'today';
  setTabs(day, date, tab);
  CUR_DAY = day;
  CUR_DATE = date;
  rendered = `${date}/${tab}`;
  dayTitle = tab === 'today' ? `Daily · ${shortDate(date)}` : `${TABS.find((t) => t.id === tab).label} · Daily`;
  document.title = dayTitle;
  if (isWire(day)) {
    if (tab === 'words') return show(viewWords2(day, date));
    if (tab === 'mind' || tab === 'tech' || tab === 'ideas') {
      const html = await viewConcept(day, date, tab);
      if (rendered !== `${date}/${tab}`) return;
      return show(html);
    }
    show(viewWire(day, date));
    wireWire(day, date);
  } else {
    if (tab === 'deep') return show(viewDeep(day));
    if (tab === 'words') return show(viewWords(day, date));
    if (tab === 'mind' || tab === 'tech' || tab === 'ideas') return show(viewLearn(day, date, tab));
    show(viewToday(day, date));
  }
  if (date === INDEX.latest) mountWeather();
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
const sectionsHtml = (secs) => (secs || []).map((s) => `<h2 data-part="${esc(s.h)}">${esc(s.h)}</h2>${paras(s.p)}`).join('');

function viewToday(day, date) {
  const stories = (day.stories || [])
    .map(
      (s) => `<li class="story" data-part="${esc(s.title)}">
      <span class="kind">${esc(s.kind)}${s.top && day.deep ? '<span class="more">Deep dive</span>' : ''}</span>
      <h2>${s.top && day.deep ? `<button type="button" data-go="deep">${esc(s.title)}</button>` : esc(s.title)}</h2>
      <span class="src">${link(s.url, s.src)}</span>
      <p>${esc(s.why)}</p>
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
    ${date === INDEX.latest ? '<div class="wx-slot" id="wx-slot"></div>' : ''}
    <p class="dateline">${esc(longDate(date))}</p>
    <h1 class="headline">${date === todayTO() ? "Today's brief" : 'The brief'}</h1>
    ${listenBtn(date, 'today')}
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
    <h1 data-part="${esc(d.title)}">${esc(d.title)}</h1>
    ${listenBtn(CUR_DATE, 'deep')}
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
    <h1 class="concept" data-part="${esc(l.concept)}">${esc(l.concept)}</h1>
    ${listenBtn(date, tab)}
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
      (x) => `<div class="word" data-part="${esc(x.w)}"><h2>${esc(x.w)}</h2><p class="pos">${esc(x.pos)}${x.story ? ` · from the story on ${esc(x.story)}` : ''}</p><p>${esc(x.sense)}</p><p><b>Origin.</b> ${esc(x.ety)}</p>${x.hist ? `<p><b>History.</b> ${esc(x.hist)}</p>` : ''}</div>`
    )
    .join('');
  return `<div class="wrap learn" data-tab="words">
    <span class="kind">Words</span>
    <h1 class="concept">Three words from the news</h1>
    ${listenBtn(CUR_DATE, 'words')}
    <div style="margin-top:22px">${words}</div>
    ${footer(day)}
  </div>`;
}

/* ---------------- v2 days: the news wire (from Dec 15, 2026) ---------------- */
const isWire = (day) => day?.v === 2;
const SEC_LABEL = { top: 'Top', world: 'World', canada: 'Canada', tech: 'Tech', science: 'Science' };
let WIRE_SEC = 'top';
const storyHref = (date, id) => `#/story/${date}/${id}`;
const outletList = (s) => {
  const names = [...new Set((s.sources || []).map((x) => x.n))];
  const more = (s.count || names.length) - names.length;
  return names.join(' · ') + (more > 0 ? ` · ${more} more` : '');
};

function wireList(day, date, sec) {
  const list = (day.stories || []).filter((s) => sec === 'top' || s.sec === sec);
  const shown = sec === 'top' ? list.slice(0, 12) : list;
  if (!shown.length) return `<p class="w-none">No ${esc(SEC_LABEL[sec] || sec)} stories came in this morning.</p>`;
  return `<ol class="wire">${shown
    .map(
      (s) => `<li class="w-story" data-part="${esc(s.title)}">
      <a href="${storyHref(date, esc(s.id))}">
        <span class="w-meta"><span class="w-sec" data-sec="${esc(s.sec)}">${esc(SEC_LABEL[s.sec] || s.sec)}</span>${
          (s.count || 1) > 1 ? `<span class="w-count">${esc(s.count)} outlets</span>` : ''
        }</span>
        <span class="w-title">${esc(s.title)}</span>
        <span class="w-outlets">${esc(outletList(s))}</span>
        ${s.bg?.length ? `<span class="w-bg">Background: ${esc(s.bg.map((b) => b.t).join(', '))}</span>` : ''}
      </a>
    </li>`
    )
    .join('')}</ol>`;
}

function viewWire(day, date) {
  const secs = (day.sections || ['top', 'world', 'canada', 'tech', 'science']).filter((k) => k === 'top' || (day.stories || []).some((s) => s.sec === k));
  if (!secs.includes(WIRE_SEC)) WIRE_SEC = 'top';
  const chips = `<div class="w-chips" role="tablist" aria-label="Sections" data-noswipe>${secs
    .map((k) => `<button type="button" role="tab" class="w-chip" data-sec="${k}" aria-selected="${k === WIRE_SEC}">${esc(SEC_LABEL[k] || k)}</button>`)
    .join('')}</div>`;
  const cards = [];
  for (const k of ['mind', 'tech', 'ideas']) {
    const l = day.learn?.[k];
    if (l) cards.push({ go: k, k: LEARN_LABEL[k], t: l.concept, d: l.oneline });
  }
  if (day.words?.length) cards.push({ go: 'words', k: 'Words', t: day.words.map((w) => w.w).join(', '), d: 'Where they come from, from Etymon.' });
  const order = ['mind', 'words', 'tech', 'ideas'];
  cards.sort((a, b) => order.indexOf(a.go) - order.indexOf(b.go));
  const deeper = cards.length
    ? `<section class="deeper" aria-labelledby="deeper-h"><h2 id="deeper-h">Learn something</h2><p class="sub">Today's concepts from Wikipedia, and words from the headlines.</p><div class="cards">${cards
        .map((c) => `<button class="card" type="button" data-go="${c.go}" style="--c:var(--t-${c.go})"><span class="k">${esc(c.k)}</span><span class="t">${esc(c.t)}</span>${c.d ? `<span class="d">${esc(trim(c.d, 110))}</span>` : ''}</button>`)
        .join('')}</div></section>`
    : '';
  const otd = day.onthisday?.length
    ? `<section class="otd" aria-labelledby="otd-h"><h2 id="otd-h">On this day</h2><ul>${day.onthisday
        .map((e) => `<li><span class="yr">${esc(e.y)}</span><p>${e.w ? `<a class="wk-link" href="#/wiki/${encodeURIComponent(e.w)}">${esc(e.t)}</a>` : esc(e.t)}</p></li>`)
        .join('')}</ul></section>`
    : '';
  return `<div class="wrap">
    ${date === INDEX.latest ? '<div class="wx-slot" id="wx-slot"></div>' : ''}
    <p class="dateline">${esc(longDate(date))}</p>
    <h1 class="headline">${date === todayTO() ? "Today's news" : 'The news'}</h1>
    ${listenBtn(date, 'today')}
    ${chips}
    <div id="wire-list">${wireList(day, date, WIRE_SEC)}</div>
    ${deeper}
    ${otd}
    ${footerWire(day)}
  </div>`;
}
function wireWire(day, date) {
  document.querySelectorAll('.w-chip').forEach((b) =>
    b.addEventListener('click', () => {
      WIRE_SEC = b.dataset.sec;
      document.querySelectorAll('.w-chip').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      $('wire-list').innerHTML = wireList(day, date, WIRE_SEC);
      WK.linkTerms($('wire-list'), WK.terms(day));
    })
  );
}
function footerWire(day) {
  return `<footer class="site"><p>${esc(day.refreshed || '')}</p><p>Headlines are each outlet's own. Background and concepts are from Wikipedia, and word histories from Etymon.</p></footer>`;
}

async function fillStory(arg) {
  const body = $('sheet-body');
  const [date, id] = arg.split('/');
  let day;
  try {
    day = await loadDay(date);
  } catch {
    body.innerHTML = `<div class="wk-wait">That story isn't available${navigator.onLine ? '' : ' offline'}.</div>`;
    return;
  }
  if (sheetOpen !== 'story' || sheetArg !== arg) return;
  const s = (day.stories || []).find((x) => x.id === id);
  if (!s) {
    body.innerHTML = `<div class="wk-wait">That story isn't in this day's news.</div>`;
    return;
  }
  $('sheet-title').textContent = s.title;
  const outlets = (s.sources || [])
    .map(
      (o) => `<li class="st-src"><span class="st-n">${esc(o.n)}</span><a href="${safeUrl(o.u)}" target="_blank" rel="noopener" class="st-h">${esc(o.h)}</a>${o.l ? `<p class="st-l">${esc(o.l)}</p>` : ''}</li>`
    )
    .join('');
  const bg = (s.bg || [])
    .map(
      (b) => `<a class="st-bg" href="#/wiki/${encodeURIComponent(b.t)}"><span class="t">${esc(b.t)}</span>${b.d ? `<span class="d">${esc(b.d)}</span>` : ''}<span class="x">${esc(b.x)}</span><span class="more">Read on Wikipedia</span></a>`
    )
    .join('');
  body.innerHTML = `<div class="st">
    <p class="st-meta">${esc(SEC_LABEL[s.sec] || s.sec)} · ${esc(midDate(date))}${(s.count || 1) > 1 ? ` · covered by ${esc(s.count)} outlets` : ''}</p>
    <h2 class="st-title">${esc(s.title)}</h2>
    <h3 class="h-small">How each outlet tells it</h3>
    <ul class="st-srcs">${outlets}</ul>
    ${bg ? `<h3 class="h-small">Background</h3><div class="st-bgs">${bg}</div>` : ''}
  </div>`;
  body.scrollTop = 0;
}

async function viewConcept(day, date, tab) {
  const l = day.learn[tab];
  let recall = '';
  const ago = addDays(date, -7);
  if (INDEX.days.some((d) => d.date === ago)) {
    try {
      const old = await loadDay(ago);
      const o = old.learn?.[tab];
      if (o?.concept) recall = `<a class="recall" href="${dayHref(ago, tab)}"><span class="k">A week ago</span><span class="t">${esc(o.concept)}</span>${o.oneline ? `<span class="d">${esc(trim(o.oneline, 120))}</span>` : ''}</a>`;
    } catch {
      /* offline: skip the recall */
    }
  }
  const deck = l.n && l.of ? `${LEARN_LABEL[tab]} deck · card ${l.n} of ${l.of}` : `${LEARN_LABEL[tab]} deck`;
  return `<div class="wrap learn" data-tab="${tab}">
    <span class="kind">${esc(deck)}</span>
    <h1 class="concept" data-part="${esc(l.concept)}">${esc(l.concept)}</h1>
    ${l.desc ? `<p class="c-desc">${esc(l.desc)}</p>` : ''}
    ${listenBtn(date, tab)}
    ${l.why ? `<p class="c-why"><b>From today's news.</b> ${esc(l.why)}</p>` : ''}
    <div class="prose">${paras(l.p)}</div>
    <p class="further"><a class="wk-link" href="#/wiki/${encodeURIComponent(l.wiki || l.concept)}">Read the full article</a></p>
    ${recall}
    ${footerWire(day)}
  </div>`;
}

function viewWords2(day, date) {
  const words = day.words
    .map(
      (x) => `<div class="word" data-part="${esc(x.w)}">
      <h2>${esc(x.w)}</h2>
      <p class="pos">${[x.pos, x.ipa ? `/${x.ipa.replace(/^\/|\/$/g, '')}/` : '', x.origin].filter(Boolean).map(esc).join(' · ')}</p>
      ${x.sense ? `<p>${esc(x.sense)}</p>` : ''}
      ${x.ety ? `<p><b>Origin.</b> ${esc(x.ety)}</p>` : ''}
      ${x.story ? `<p class="w-from">From the headline “${esc(x.story)}”.</p>` : ''}
      <p class="further">${link(x.etymon, 'Open in Etymon')}</p>
    </div>`
    )
    .join('');
  return `<div class="wrap learn" data-tab="words">
    <span class="kind">Words</span>
    <h1 class="concept">${day.words.length === 1 ? 'A word' : day.words.length === 2 ? 'Two words' : 'Three words'} from the headlines</h1>
    ${listenBtn(date, 'words')}
    <div style="margin-top:22px">${words}</div>
    ${footerWire(day)}
  </div>`;
}


/* ---------------- read aloud ---------------- */
const fmtMin = (sec) => (sec < 90 ? '1 min' : `${Math.round(sec / 60)} min`);
function audioSecs(date) {
  return INDEX?.days?.find((d) => d.date === date)?.audio || 0;
}
function listenBtn(date, tab) {
  if (!date) return '';
  const secs = audioSecs(date);
  const label = tab === 'today' ? 'Listen' : 'Listen from here';
  const meta = tab === 'today' && secs ? ` · ${fmtMin(secs)}` : '';
  return `<button type="button" class="listen" data-listen="${tab}">${svg(ICON.listen, 2)}<span>${label}${meta}</span></button>`;
}
function wireListen() {
  document.querySelectorAll('[data-listen]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!CUR_DAY || !CUR_DATE) return;
      PL.start(CUR_DATE, CUR_DAY, b.dataset.listen, !!audioSecs(CUR_DATE));
    })
  );
}
function markReading() {
  document.querySelectorAll('.reading').forEach((el) => el.classList.remove('reading'));
  const p = PL.part;
  if (!PL.active || !p || PL.date !== CUR_DATE) return;
  const r = route();
  if (r.view !== 'day' || (r.tab || 'today') !== p.tab) return;
  const el = [...document.querySelectorAll('#main [data-part]')].find((x) => x.dataset.part === p.label);
  if (el) el.classList.add('reading');
}
const mmss = (sec) => {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
/** The day's sections in reading order, each with where it starts and its share of the whole. */
function plSections() {
  const out = [];
  PL.parts.forEach((p, i) => {
    if (!out.length || out[out.length - 1].tab !== p.tab) out.push({ tab: p.tab, first: i, last: i, t: p.t });
    else out[out.length - 1].last = i;
  });
  const pr = PL.progress();
  const total = PL.mode === 'audio' && pr?.d ? pr.d : PL.parts.length;
  out.forEach((g, k) => {
    const next = out[k + 1];
    if (PL.mode === 'audio' && pr?.d) {
      g.start = g.t || 0;
      g.end = next ? next.t : pr.d;
    } else {
      g.start = g.first;
      g.end = g.last + 1;
    }
    g.share = total ? (g.end - g.start) / total : 0;
  });
  return out;
}
/** Where reading is now, on the same scale as plSections(): seconds, or parts done. */
function plPos() {
  const pr = PL.progress();
  if (PL.mode === 'audio' && pr?.d) return { at: pr.t, total: pr.d };
  return { at: PL.idx + (PL.voiceSegs?.[PL.idx]?.segs?.length ? PL.segIdx / PL.voiceSegs[PL.idx].segs.length : 0), total: PL.parts.length };
}
let PL_DRAG = null; // fraction while the finger is on the bar
let PL_SEGKEY = '';
function drawPlayer() {
  const el = $('player');
  document.body.classList.toggle('listening', PL.active);
  if (!PL.active) {
    el.hidden = true;
    $('pl-list').hidden = true;
    PL_SEGKEY = '';
    markReading();
    return;
  }
  el.hidden = false;
  const p = PL.part;
  const n = PL.parts.filter((x) => x.tab === p?.tab).length;
  const k = PL.parts.slice(0, PL.idx + 1).filter((x) => x.tab === p?.tab).length;
  el.style.setProperty('--c', p ? `var(--t-${p.tab})` : 'var(--accent)');
  $('pl-where').innerHTML = PL.error
    ? esc(PL.error)
    : PL.finished
      ? `${svg(ICON.today, 2)}<span>Finished · play to start again</span>`
    : PL.loading && !PL.playing
      ? 'Loading…'
      : p
        ? `${svg(ICON[p.tab] || ICON.today, 2)}<span>${esc(tabName(p.tab))} · ${k} of ${n}${PL.mode === 'voice' ? ' · phone voice' : ''}</span>`
        : '';
  $('pl-title').textContent = p?.label || '';
  $('pl-play').innerHTML = svg(PL.playing ? ICON.pause : ICON.play, 1.5);
  $('pl-play').setAttribute('aria-label', PL.playing ? 'Pause' : 'Play');
  $('pl-play').classList.toggle('busy', PL.loading && !PL.playing);
  $('pl-rate').textContent = `${String(PL.rate).replace(/^0/, '')}×`;
  $('pl-prev').disabled = PL.idx <= 0 && PL.mode !== 'audio';
  $('pl-next').disabled = PL.idx >= PL.parts.length - 1;
  const audio = PL.mode === 'audio';
  $('pl-rew').hidden = $('pl-ffw').hidden = !audio;

  // The bar: one segment per section, in that section's colour.
  const secs = plSections();
  const segs = $('pl-segs');
  const key = `${PL.date}|${PL.mode}|${secs.map((g) => `${g.tab}:${g.share.toFixed(4)}`).join(',')}`;
  if (key !== PL_SEGKEY) {
    PL_SEGKEY = key;
    segs.innerHTML = secs
      .map((g) => `<span class="pl-seg" style="flex-grow:${Math.max(g.share, 0.004).toFixed(4)};--c:var(--t-${g.tab})" title="${esc(tabName(g.tab))}"><i></i></span>`)
      .join('');
  }
  const pos = plPos();
  const at = PL_DRAG != null ? PL_DRAG * pos.total : pos.at;
  [...segs.children].forEach((node, i) => {
    const g = secs[i];
    const f = g ? Math.max(0, Math.min(1, (at - g.start) / Math.max(1e-6, g.end - g.start))) : 0;
    node.firstChild.style.transform = `scaleX(${f.toFixed(4)})`;
  });
  const frac = pos.total ? Math.min(1, at / pos.total) : 0;
  $('pl-knob').style.left = `${(frac * 100).toFixed(3)}%`;
  const scrub = $('pl-scrub');
  scrub.classList.toggle('dragging', PL_DRAG != null);
  if (audio) {
    $('pl-el').textContent = mmss(at);
    $('pl-left').textContent = `−${mmss((pos.total - at) / (PL.rate || 1))}`;
    scrub.setAttribute('aria-valuetext', `${mmss(at)} of ${mmss(pos.total)}`);
  } else {
    $('pl-el').textContent = `Part ${Math.min(PL.parts.length, PL.idx + 1)}`;
    $('pl-left').textContent = `of ${PL.parts.length}`;
    scrub.setAttribute('aria-valuetext', `Part ${PL.idx + 1} of ${PL.parts.length}`);
  }
  scrub.setAttribute('aria-valuenow', String(Math.round(frac * 100)));
  if (!$('pl-list').hidden) drawPlList();
  markReading();
}
function drawPlList() {
  const cur = PL.part?.tab;
  const audio = PL.mode === 'audio';
  $('pl-list').innerHTML = plSections()
    .map(
      (g) => `<button type="button" class="pl-row${g.tab === cur ? ' on' : ''}" data-first="${g.first}" style="--c:var(--t-${g.tab})">
        ${svg(ICON[g.tab] || ICON.today, 2)}<span>${esc(tabName(g.tab))}</span>
        <small>${audio ? `${mmss(g.start)} · ${fmtMin((g.end - g.start) / (PL.rate || 1))}` : `${g.last - g.first + 1} parts`}</small></button>`
    )
    .join('');
  $('pl-list')
    .querySelectorAll('[data-first]')
    .forEach((b) =>
      b.addEventListener('click', () => {
        $('pl-list').hidden = true;
        $('pl-sec').classList.remove('on');
        PL.jump(Number(b.dataset.first));
      })
    );
}
const PL = new Player(() => drawPlayer());
/** Bring back the reader where it stopped, paused, if that was earlier today. */
async function restoreSpot() {
  const spot = savedSpot();
  if (!spot || PL.active || !INDEX?.days?.some((d) => d.date === spot.date)) return;
  let day = null;
  try {
    day = await loadDay(spot.date);
  } catch {
    return;
  }
  if (!day || PL.active) return;
  PL.start(spot.date, day, 'today', !!audioSecs(spot.date), { resume: spot });
}
/** On a new day the old spot is gone: close a paused reader so today's brief takes over. */
function dropStaleSpot() {
  if (PL.active && !PL.playing && !savedSpot()) PL.stop();
}
function mountPlayer() {
  const el = document.createElement('div');
  el.className = 'player';
  el.id = 'player';
  el.hidden = true;
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', 'Read aloud');
  el.innerHTML = `<div class="pl-list" id="pl-list" hidden></div>
    <div class="pl-head">
      <button type="button" class="pl-text" id="pl-go" aria-label="Show what's being read"><span class="pl-where" id="pl-where"></span><b id="pl-title"></b></button>
      <button type="button" class="pl-x" id="pl-close" aria-label="Stop reading">${svg(ICON.close, 2.2)}</button>
    </div>
    <div class="pl-scrub" id="pl-scrub" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax="100">
      <div class="pl-segs" id="pl-segs"></div><span class="pl-knob" id="pl-knob"></span>
    </div>
    <div class="pl-times"><span id="pl-el"></span><span id="pl-left"></span></div>
    <div class="pl-ctrls">
      <button type="button" class="pl-rate" id="pl-rate" aria-label="Reading speed"></button>
      <button type="button" class="pl-btn pl-skip" id="pl-rew" aria-label="Back 15 seconds">${svg(ICON.rew, 1.9)}<em>15</em></button>
      <button type="button" class="pl-btn" id="pl-prev" aria-label="Previous part">${svg(ICON.back, 1.5)}</button>
      <button type="button" class="pl-main" id="pl-play" aria-label="Play"></button>
      <button type="button" class="pl-btn" id="pl-next" aria-label="Next part">${svg(ICON.fwd, 1.5)}</button>
      <button type="button" class="pl-btn pl-skip" id="pl-ffw" aria-label="Forward 15 seconds">${svg(ICON.ffw, 1.9)}<em>15</em></button>
      <button type="button" class="pl-btn" id="pl-sec" aria-label="Sections" aria-expanded="false">${svg(ICON.list, 2)}</button>
    </div>`;
  document.body.appendChild(el);
  $('pl-play').addEventListener('click', () => PL.toggle());
  $('pl-prev').addEventListener('click', () => PL.prev());
  $('pl-next').addEventListener('click', () => PL.next());
  $('pl-rew').addEventListener('click', () => PL.seekBy(-15));
  $('pl-ffw').addEventListener('click', () => PL.seekBy(15));
  $('pl-rate').addEventListener('click', () => PL.cycleRate());
  $('pl-close').addEventListener('click', () => PL.stop());
  $('pl-sec').addEventListener('click', () => {
    const list = $('pl-list');
    list.hidden = !list.hidden;
    $('pl-sec').classList.toggle('on', !list.hidden);
    $('pl-sec').setAttribute('aria-expanded', String(!list.hidden));
    if (!list.hidden) drawPlList();
  });
  $('pl-go').addEventListener('click', () => {
    const p = PL.part;
    if (!p) return;
    const target = dayHref(PL.date, p.tab);
    if (location.hash !== target) location.hash = target;
    setTimeout(() => document.querySelector('#main .reading')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
  });
  // Drag or tap the bar to move through the reading.
  const scrub = $('pl-scrub');
  const fracAt = (e) => {
    const r = scrub.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
  };
  const commit = (f) => {
    const pos = plPos();
    if (PL.mode === 'audio') PL.seekTo(f * pos.total);
    else PL.jump(Math.min(PL.parts.length - 1, Math.floor(f * PL.parts.length)));
  };
  scrub.addEventListener('pointerdown', (e) => {
    if (!PL.active) return;
    e.preventDefault();
    scrub.setPointerCapture?.(e.pointerId);
    PL_DRAG = fracAt(e);
    drawPlayer();
  });
  scrub.addEventListener('pointermove', (e) => {
    if (PL_DRAG == null) return;
    PL_DRAG = fracAt(e);
    drawPlayer();
  });
  const end = (e, keep) => {
    if (PL_DRAG == null) return;
    const f = keep ? fracAt(e) : null;
    PL_DRAG = null;
    if (f != null) commit(f);
    drawPlayer();
  };
  scrub.addEventListener('pointerup', (e) => end(e, true));
  scrub.addEventListener('pointercancel', (e) => end(e, false));
  scrub.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') PL.seekBy(15);
    else if (e.key === 'ArrowLeft') PL.seekBy(-15);
    else return;
    e.preventDefault();
  });
}

/* ---------------- panels (Archive, Settings) ---------------- */
let sheetOpen = null;
let sheetArg = '';
let sheetReturnFocus = null;
function openSheet(kind, arg = '') {
  const title = kind === 'wiki' ? arg : { archive: 'Archive', settings: 'Settings', weather: 'Weather', story: 'Story' }[kind];
  document.title = `${title} · Daily`;
  const root = $('sheet-root');
  if (sheetOpen !== kind || ((kind === 'wiki' || kind === 'story') && sheetArg !== arg)) {
    if (!sheetOpen) sheetReturnFocus = document.activeElement;
    root.innerHTML = `<div class="scrim" data-close></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <header class="sheet-head">
        <span class="ico" id="sheet-ico">${
          kind === 'weather' ? WXM.wxIcon(WX_LAST?.cur.k || 'cloud', 26, 1.9) : kind === 'wiki' ? '<svg class="wk-logo" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M12.09 13.119c-.936 1.932-2.217 4.548-2.853 5.728-.616 1.074-1.127.931-1.532.029-1.406-3.321-4.293-9.144-5.651-12.409-.251-.601-.441-.987-.619-1.139-.181-.15-.554-.24-1.122-.271C.103 5.033 0 4.982 0 4.898v-.455l.052-.045c.924-.005 5.401 0 5.401 0l.051.045v.434c0 .119-.075.176-.225.176l-.564.031c-.485.029-.727.164-.727.436 0 .135.053.33.166.601 1.082 2.646 4.818 10.521 4.818 10.521l.136.046 2.411-4.81-.482-1.067-1.658-3.264s-.318-.654-.428-.872c-.728-1.443-.712-1.518-1.447-1.617-.207-.023-.313-.05-.313-.149v-.468l.06-.045h4.292l.113.037v.451c0 .105-.076.15-.227.15l-.308.047c-.792.061-.661.381-.136 1.422l1.582 3.252 1.758-3.504c.293-.64.233-.801.111-.947-.07-.084-.305-.22-.812-.24l-.201-.021c-.052 0-.098-.015-.145-.051-.045-.031-.067-.076-.067-.129v-.427l.061-.045c1.247-.008 4.043 0 4.043 0l.059.045v.436c0 .121-.059.178-.193.178-.646.03-.782.095-1.023.439-.12.186-.375.589-.646 1.039l-2.301 4.273-.065.135 2.792 5.712.17.048 4.396-10.438c.154-.422.129-.722-.064-.895-.197-.172-.346-.273-.857-.295l-.42-.016c-.061 0-.105-.014-.152-.045-.043-.029-.072-.075-.072-.119v-.436l.059-.045h4.961l.041.045v.437c0 .119-.074.18-.209.18-.648.03-1.127.18-1.443.421-.314.255-.557.616-.736 1.067 0 0-4.043 9.258-5.426 12.339-.525 1.007-1.053.917-1.503-.031-.571-1.171-1.773-3.786-2.646-5.71l.053-.036z"/></svg>' : svg(ICON[kind === 'story' ? 'today' : kind], 1.9)
        }</span>
        <span class="sheet-titles"><h1 id="sheet-title">${esc(title)}</h1>${kind === 'wiki' ? '<span class="sheet-sub">Wikipedia</span>' : ''}${kind === 'story' ? '<span class="sheet-sub">Headlines and background</span>' : ''}${kind === 'weather' ? `<span class="sheet-sub" id="sheet-sub">${esc(WXM.getLoc().name)} · ${esc(fmt(todayTO(), { weekday: 'long' }))}</span>` : ''}</span>
        <button class="icon-btn" type="button" data-close aria-label="Close">${svg(ICON.close, 2)}</button>
      </header>
      <div class="sheet-body" id="sheet-body"></div>
    </section>`;
    root.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeSheetNav));
    sheetOpen = kind;
    sheetArg = arg;
    document.body.classList.add('modal-open');
    if (kind === 'archive') {
      ARCH_WEEK = '';
      fillArchive();
    }
    else if (kind === 'weather') fillWeather();
    else if (kind === 'wiki') fillWiki(arg);
    else if (kind === 'story') fillStory(arg);
    else fillSettings();
    root.querySelector('.sheet-head .icon-btn').focus({ preventScroll: true });
  }
  $('archive-link').setAttribute('aria-expanded', String(kind === 'archive'));
  $('settings-link').setAttribute('aria-expanded', String(kind === 'settings'));
}
function closeSheet() {
  if (!sheetOpen) return;
  $('sheet-root').innerHTML = '';
  sheetOpen = null;
  sheetArg = '';
  document.body.classList.remove('modal-open');
  $('archive-link').setAttribute('aria-expanded', 'false');
  $('settings-link').setAttribute('aria-expanded', 'false');
  sheetReturnFocus?.focus?.({ preventScroll: true });
  sheetReturnFocus = null;
}
/* Swipe left or right to move between a day's sections. */
(() => {
  let start = null;
  const main = $('main');
  main.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0];
      start =
        e.touches.length === 1 && !sheetOpen && t.clientX > 24 && t.clientX < innerWidth - 24 && !e.target.closest('input, textarea, [data-noswipe]')
          ? { x: t.clientX, y: t.clientY, at: Date.now() }
          : null;
    },
    { passive: true }
  );
  main.addEventListener('touchcancel', () => (start = null), { passive: true });
  main.addEventListener(
    'touchend',
    (e) => {
      if (!start || !CUR_DAY) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const quick = Date.now() - start.at < 700;
      start = null;
      if (!quick || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (String(getSelection?.() || '').length) return;
      const r = route();
      if (r.view !== 'day') return;
      const ids = tabsFor(CUR_DAY).map((x) => x.id);
      const i = ids.indexOf(r.tab || 'today');
      const j = i + (dx < 0 ? 1 : -1);
      if (i < 0 || j < 0 || j >= ids.length) return;
      SLIDE = dx < 0 ? 'next' : 'prev';
      location.hash = dayHref(r.date || INDEX.latest, ids[j]);
    },
    { passive: true }
  );
})();

document.addEventListener('click', (e) => {
  const w = e.target.closest?.('.wk');
  if (!w) return;
  e.preventDefault();
  location.hash = `#/wiki/${encodeURIComponent(w.dataset.wiki)}`;
});
async function fillWiki(title) {
  const body = $('sheet-body');
  body.innerHTML = `<div class="wk-wait" aria-live="polite">Opening the Wikipedia article…</div>`;
  try {
    const a = await WK.article(title);
    if (sheetOpen !== 'wiki' || sheetArg !== title) return;
    $('sheet-title').textContent = a.title;
    body.innerHTML = WK.articleHtml(a);
    body.scrollTop = 0;
  } catch {
    if (sheetOpen !== 'wiki' || sheetArg !== title) return;
    const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
    body.innerHTML = `<div class="wk-wait">${
      navigator.onLine ? "Wikipedia didn't answer just now." : "You're offline, so the article can't load."
    } <a href="${esc(url)}" target="_blank" rel="noopener">Open it on Wikipedia</a></div>`;
  }
}
function closeSheetNav() {
  location.hash = lastDayHash || '#/';
}
document.addEventListener('keydown', (e) => {
  if (!sheetOpen) return;
  if (e.key === 'Escape') return closeSheetNav();
  if (e.key === 'Tab') {
    // keep focus inside the panel
    const f = [...document.querySelectorAll('.sheet button:not([disabled]), .sheet a[href], .sheet input')];
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});

/** Monday of the week that holds `iso`, as YYYY-MM-DD. */
function weekOf(iso) {
  const d = parseDate(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(iso, n) {
  const d = parseDate(iso);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function weekLabel(mon) {
  const sun = addDays(mon, 6);
  const sameMonth = mon.slice(0, 7) === sun.slice(0, 7);
  const a = fmt(mon, { month: 'short', day: 'numeric' });
  const b = fmt(sun, sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' });
  const yr = sun.slice(0, 4) !== todayTO().slice(0, 4) ? `, ${sun.slice(0, 4)}` : '';
  return `${a} to ${b}${yr}`;
}
let ARCH_WEEK = '';
function fillArchive() {
  const keepQ = document.getElementById('q')?.value || '';
  const items = INDEX.days;
  const current = (rendered || '').split('/')[0];
  const weeks = [...new Set(items.map((d) => weekOf(d.date)))]; // newest first
  if (!ARCH_WEEK || !weeks.includes(ARCH_WEEK)) ARCH_WEEK = weekOf(current || INDEX.latest || todayTO());
  if (!weeks.includes(ARCH_WEEK)) ARCH_WEEK = weeks[0] || '';
  $('sheet-body').innerHTML = `
    <div class="weekbar" id="weekbar">
      <button class="icon-btn" id="wk-prev" type="button" aria-label="Earlier week">${svg(ICON.prev, 2.2)}</button>
      <div class="wk-mid"><b id="wk-label"></b><span id="wk-sub"></span></div>
      <button class="icon-btn" id="wk-next" type="button" aria-label="Later week">${svg(ICON.next, 2.2)}</button>
    </div>
    <label class="search-box">${svg(ICON.search, 2)}<input class="search" id="q" type="search" placeholder="Search every week" aria-label="Search the archive" autocomplete="off"></label>
    <div id="list"></div>
    <p class="note">Days stay here for one year. ${items.length} ${items.length === 1 ? 'day' : 'days'} so far.</p>`;
  const row = (d) => {
    const chips = [
      d.mind && `<span class="chip" data-k="mind">${esc(d.mind)}</span>`,
      d.tech && `<span class="chip" data-k="tech">${esc(d.tech)}</span>`,
      d.ideas && `<span class="chip" data-k="ideas">${esc(d.ideas)}</span>`,
      ...(d.words || []).map((w) => `<span class="chip" data-k="words">${esc(w)}</span>`),
    ].filter(Boolean);
    return `<li><a href="${dayHref(d.date)}"${d.date === current ? ' aria-current="page"' : ''}><span class="d"><b>${esc(fmt(d.date, { day: 'numeric' }))}</b>${esc(
      fmt(d.date, { weekday: 'short' })
    )}</span><span><span class="t">${esc(d.top || 'The brief')}</span>${chips.length ? `<span class="chips">${chips.join('')}</span>` : ''}</span></a></li>`;
  };
  const draw = () => {
    const q = $('q').value.trim().toLowerCase();
    const bar = $('weekbar');
    bar.classList.toggle('off', !!q);
    if (q) {
      // A search looks through every week and groups what it finds by week.
      const hits = items.filter((d) => JSON.stringify(d).toLowerCase().includes(q));
      let out = '';
      let wk = '';
      for (const d of hits) {
        const w = weekOf(d.date);
        if (w !== wk) {
          if (wk) out += '</ul>';
          out += `<h2 class="month">${esc(weekLabel(w))}</h2><ul class="days">`;
          wk = w;
        }
        out += row(d);
      }
      if (wk) out += '</ul>';
      $('list').innerHTML = out || `<p class="empty">Nothing matches.</p>`;
      $('wk-sub').textContent = `${hits.length} ${hits.length === 1 ? 'day matches' : 'days match'}`;
      return;
    }
    const i = weeks.indexOf(ARCH_WEEK);
    const thisWeek = weekOf(todayTO());
    $('wk-label').textContent = weekLabel(ARCH_WEEK);
    const n = items.filter((d) => weekOf(d.date) === ARCH_WEEK).length;
    $('wk-sub').textContent = `${ARCH_WEEK === thisWeek ? 'This week' : ARCH_WEEK === addDays(thisWeek, -7) ? 'Last week' : 'Week'} · ${n} ${n === 1 ? 'day' : 'days'}`;
    $('wk-prev').disabled = i < 0 || i >= weeks.length - 1;
    $('wk-next').disabled = i <= 0;
    const days = items.filter((d) => weekOf(d.date) === ARCH_WEEK);
    $('list').innerHTML = days.length ? `<ul class="days">${days.map(row).join('')}</ul>` : `<p class="empty">No briefs this week.</p>`;
  };
  const go = (step) => {
    const i = weeks.indexOf(ARCH_WEEK);
    const j = i + step;
    if (j < 0 || j >= weeks.length) return;
    ARCH_WEEK = weeks[j];
    draw();
    $('sheet-body').scrollTop = 0;
  };
  $('wk-prev').addEventListener('click', () => go(1));
  $('wk-next').addEventListener('click', () => go(-1));
  $('q').value = keepQ;
  $('q').addEventListener('input', draw);
  draw();
}

function buildLabel() {
  const d = new Date(BUILD_TIME);
  if (!BUILD_TIME || Number.isNaN(d.getTime())) return 'a development build';
  return d.toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function seg(id, value, options) {
  return `<div class="seg" id="${id}" role="group">${options
    .map(([v, label]) => `<button type="button" data-v="${v}" aria-pressed="${v === value}">${label}</button>`)
    .join('')}</div>`;
}
function wireSeg(id, onPick) {
  $(id)
    .querySelectorAll('button')
    .forEach((b) =>
      b.addEventListener('click', () => {
        onPick(b.dataset.v);
        $(id)
          .querySelectorAll('button')
          .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      })
    );
}

/** Two lines for Settings: is the newest brief in, and is the app itself current? */
function briefLine() {
  const latest = INDEX.latest;
  const entry = INDEX.days.find((d) => d.date === latest);
  const at = entry?.published ? clock(entry.published) : '';
  const f = freshness();
  if (!ONLINE_INDEX) return { tone: 'warn', text: "Couldn't reach the site", small: latest ? `Showing the saved brief from ${midDate(latest)}.` : '' };
  if (f.state === 'current') return { tone: 'ok', text: "Today's brief is in", small: `${midDate(latest)}${at ? `, published at ${at}` : ''}.` };
  if (f.state === 'early') return { tone: 'ok', text: 'Up to date', small: `The newest day is ${midDate(latest)}. The next one lands around 6 AM.` };
  return { tone: 'warn', text: "Today's news isn't in yet", small: `It usually lands around 6 AM. The newest is ${latest ? midDate(latest) : 'none yet'}.` };
}
function appLine(state) {
  if (state === 'available') return { tone: 'busy', text: 'Updating the app', small: 'A newer version is ready. Reloading.' };
  if (state === 'offline') return { tone: 'warn', text: 'App version unknown', small: `Couldn't check. This is the version from ${buildLabel()}.` };
  return { tone: 'ok', text: 'App is up to date', small: `Version from ${buildLabel()}.` };
}
const checkRow = (l) => `<div class="check"><span class="status" data-tone="${l.tone}"><span>${esc(l.text)}<small>${esc(l.small)}</small></span></span></div>`;

function fillSettings() {
  const d = document.documentElement;
  $('sheet-body').innerHTML = `
    <div class="setting">
      <strong>Appearance</strong>
      ${seg('theme', d.dataset.theme || 'system', [
        ['light', 'Light'],
        ['dark', 'Dark'],
        ['system', 'System'],
      ])}
    </div>
    <div class="setting">
      <strong>Text size</strong>
      <span class="sub">For the stories and the long reads.</span>
      ${seg('size', d.dataset.size || 'medium', [
        ['small', 'Small'],
        ['medium', 'Medium'],
        ['large', 'Large'],
      ])}
    </div>
    <div class="setting">
      <strong>Weather location</strong>
      <span class="sub" id="loc-sub">${esc(locLine())}</span>
      ${seg('loc', WXM.getLoc().auto ? 'mine' : 'kitchener', [
        ['kitchener', 'Kitchener'],
        ['mine', 'My location'],
      ])}
    </div>
    <div class="setting">
      <strong>Updates</strong>
      <span class="sub">The news is gathered every morning at 6 AM Toronto time. The app checks each time you open it.</span>
      <div class="checks" id="checks">${checkRow(briefLine())}${checkRow(appLine('current'))}</div>
      <button class="btn" id="check" type="button">Check now</button>
    </div>
    <div class="setting">
      <strong>Archive</strong>
      <span class="sub">Days stay for one year, then drop off. ${INDEX.days.length} ${INDEX.days.length === 1 ? 'day' : 'days'} so far.</span>
      <a class="btn" href="#/archive">Open the archive</a>
    </div>`;
  wireSeg('theme', (v) => {
    applyTheme(v);
    store('daily.theme', v);
  });
  wireSeg('size', (v) => {
    d.dataset.size = v;
    store('daily.size', v);
  });
  wireSeg('loc', (v) => pickLocation(v, $('loc-sub')));
  const btn = $('check');
  const run = async () => {
    btn.disabled = true;
    btn.textContent = 'Checking…';
    const { app, reloading } = await fullCheck({ fromSettings: true });
    if (!$('checks')) return;
    $('checks').innerHTML = checkRow(briefLine()) + checkRow(appLine(reloading ? 'available' : app === 'available' ? 'offline' : app));
    if (reloading) return;
    btn.textContent = 'Check now';
    btn.disabled = false;
  };
  btn.addEventListener('click', run);
  run();
}

/* ---------------- weather ---------------- */
let WX_LAST = null; // the last forecast model drawn
let wxObserver = null;
function locLine() {
  const l = WXM.getLoc();
  return l.auto ? `Forecast for ${l.name}, from this device's location.` : 'Forecast for Kitchener, Ontario. Pick My location to use where you are.';
}
async function pickLocation(v, subEl) {
  if (v === 'kitchener') {
    WXM.keepKitchener();
    if (subEl) subEl.textContent = locLine();
    await refreshWeather({ force: true });
    return true;
  }
  if (subEl) subEl.textContent = 'Asking for your location…';
  try {
    await WXM.useMyLocation();
    if (subEl) subEl.textContent = locLine();
    await refreshWeather({ force: true });
    return true;
  } catch (e) {
    if (subEl) subEl.textContent = `${e.message} Still using ${WXM.getLoc().name}.`;
    const segEl = $('loc');
    segEl?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.v === 'mine') === !!WXM.getLoc().auto)));
    return false;
  }
}
function slotWidth(el) {
  return Math.max(260, Math.floor(el.clientWidth - 28)); // the bar's padding and border
}
function drawBar() {
  const slot = $('wx-slot');
  if (!slot || !WX_LAST) return;
  const was = slot.querySelector('.wx-scroll')?.scrollLeft || 0;
  slot.innerHTML = WXM.barHtml(WX_LAST, slotWidth(slot)) + askLine();
  const sc = slot.querySelector('.wx-scroll');
  if (sc) {
    const hint = () => sc.classList.toggle('more', sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 4);
    sc.scrollLeft = was;
    sc.addEventListener('scroll', hint, { passive: true });
    hint();
  }
  wireAsk(slot);
}
function askLine() {
  if (WXM.askedLoc()) return '';
  return `<div class="wx-ask"><span>Showing Kitchener. Use where you are instead?</span><span class="wx-ask-b"><button type="button" data-ask="mine">Use my location</button><button type="button" data-ask="kitchener">Keep Kitchener</button></span></div>`;
}
function wireAsk(slot) {
  slot.querySelectorAll('[data-ask]').forEach((b) =>
    b.addEventListener('click', async () => {
      const line = slot.querySelector('.wx-ask span');
      if (b.dataset.ask === 'mine' && line) line.textContent = 'Asking for your location…';
      const ok = await pickLocation(b.dataset.ask, null);
      if (!ok) {
        WXM.keepKitchener();
        drawBar();
        toast("Couldn't get your location, so it's Kitchener for now. You can change it in Settings.", null, null, 6000);
      }
    })
  );
}
async function mountWeather() {
  const slot = $('wx-slot');
  if (!slot) return;
  if (WX_LAST) drawBar();
  else slot.innerHTML = '<div class="wxbar wx-wait" aria-hidden="true"></div>';
  wxObserver?.disconnect();
  let lastW = slot.clientWidth;
  wxObserver = new ResizeObserver(() => {
    if (Math.abs(slot.clientWidth - lastW) < 4) return;
    lastW = slot.clientWidth;
    drawBar();
  });
  wxObserver.observe(slot);
  await refreshWeather();
}
async function refreshWeather({ force = false } = {}) {
  try {
    const fc = await WXM.getForecast({ force });
    WX_LAST = WXM.model(fc);
  } catch {
    const slot = $('wx-slot');
    if (slot && !WX_LAST) slot.innerHTML = `<p class="wx-off">The forecast isn't available right now${navigator.onLine ? '' : ' offline'}.</p>`;
    return;
  }
  redrawWeather();
}
function redrawWeather() {
  if (!WX_LAST) return;
  drawBar();
  if (sheetOpen === 'weather') fillWeather();
}
async function fillWeather() {
  const body = $('sheet-body');
  if (!WX_LAST) {
    body.innerHTML = '<p class="empty">Loading the forecast…</p>';
    await refreshWeather();
    if (!WX_LAST) {
      body.innerHTML = `<p class="empty">The forecast isn't available right now${navigator.onLine ? '' : ' offline'}.</p>`;
      return;
    }
  }
  let expl = null;
  const today = todayTO();
  if (INDEX.days.some((d) => d.date === today)) {
    try {
      expl = (await loadDay(today)).weather || null;
    } catch {
      /* no explainer */
    }
  }
  if (sheetOpen !== 'weather') return;
  const keepScroll = body.scrollTop;
  const open = !!body.querySelector('.wx-more:not([hidden])');
  body.innerHTML = WXM.panelHtml(WX_LAST, Math.max(260, body.clientWidth - 68), expl);
  body.scrollTop = keepScroll;
  $('sheet-ico').innerHTML = WXM.wxIcon(WX_LAST.cur.k, 26, 1.9);
  $('sheet-sub').textContent = `${WX_LAST.loc.name} · ${fmt(today, { weekday: 'long' })}`;
  const more = body.querySelector('.wx-more');
  const read = body.querySelector('.wx-read');
  const setOpen = (o) => {
    if (!more) return;
    more.hidden = !o;
    read.setAttribute('aria-expanded', String(o));
    read.textContent = o ? 'Show less' : 'Read more';
  };
  setOpen(open);
  read?.addEventListener('click', () => setOpen(more.hidden));
  body.querySelector('[data-wx-loc]')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = b.dataset.wxLoc === 'mine' ? 'Asking…' : 'Switching…';
    const ok = await pickLocation(b.dataset.wxLoc, null);
    if (!ok) {
      b.disabled = false;
      b.textContent = 'Use my location';
      toast("Couldn't get your location. Check that this site may use it.", null, null, 6000);
    }
  });
}

/* ---------------- update checks ---------------- */
async function appState() {
  if (BUILD_ID === 'dev') return { state: 'current' };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    reg?.update().catch(() => {});
  } catch {
    /* ignore */
  }
  try {
    const live = await getJSON('./version.json');
    return typeof live.id === 'string' && live.id !== BUILD_ID ? { state: 'available', id: live.id } : { state: 'current' };
  } catch {
    return { state: 'offline' };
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

/**
 * Check the app version and the newest brief together.
 * On launch a new app version reloads at once (once per version, so it can never loop).
 * Later, while reading, it asks first with a small notice.
 */
// Changes whenever a day is added, removed or republished, not only when the newest day changes.
function indexSig() {
  return INDEX.days.map((d) => d.date + (d.published || '')).join('|');
}

async function fullCheck({ launch = false, fromSettings = false } = {}) {
  CHECKING = true;
  const r = route();
  if (r.view === 'day' || rendered) setStatus((rendered || '').split('/')[0] || INDEX.latest);
  const before = INDEX.latest;
  const sigBefore = indexSig();
  const [app] = await Promise.all([appState(), loadIndex()]);
  CHECKING = false;

  if (app.state === 'available') {
    let tried = '';
    try {
      tried = sessionStorage.getItem('daily.reloadedFor') || '';
    } catch {
      /* ignore */
    }
    if (tried !== app.id && (launch || fromSettings)) {
      try {
        sessionStorage.setItem('daily.reloadedFor', app.id);
      } catch {
        /* ignore */
      }
      reloadToUpdate();
      return { app: 'available', reloading: true };
    }
    if (!launch && !fromSettings && !document.querySelector('.toast')) toast('A new version of Daily is ready.', 'Reload', reloadToUpdate);
  }

  // A new day arrived while the app was open or asleep.
  const now = route();
  const viewing = (rendered || '').split('/')[0];
  if (INDEX.latest && INDEX.latest !== before && before) {
    if (now.view === 'day' && !now.date) {
      rendered = null;
      await renderDay(INDEX.latest, 'today');
      toast("Today's brief is here.", null, null, 5000);
    } else if (!document.querySelector('.toast')) {
      toast("Today's brief is here.", 'Open', () => (location.hash = '#/'), 15000);
    }
  } else if (viewing) {
    setDayNav(viewing);
  }
  // The recording lands a little after the brief, so show its length once it's there.
  if (viewing && indexSig() !== sigBefore) {
    document.querySelectorAll('[data-listen]').forEach((b) => {
      const tmp = document.createElement('div');
      tmp.innerHTML = listenBtn(viewing, b.dataset.listen);
      const span = tmp.querySelector('span');
      if (span && b.querySelector('span')) b.querySelector('span').textContent = span.textContent;
    });
  }
  if (sheetOpen === 'archive' && indexSig() !== sigBefore) fillArchive();
  refreshWeather();
  return { app: app.state };
}

function toast(text, action, fn, ttl) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  t.querySelector('button')?.addEventListener('click', () => {
    t.querySelector('button').disabled = true;
    fn();
    if (action !== 'Reload') t.remove();
  });
  document.body.append(t);
  if (ttl) setTimeout(() => t.remove(), ttl);
  return t;
}

/* ---------------- start ---------------- */
async function start() {
  mountPlayer();
  $('prev').innerHTML = svg(ICON.prev, 2.2);
  $('next').innerHTML = svg(ICON.next, 2.2);
  $('archive-link').innerHTML = svg(ICON.archive, 1.9);
  $('settings-link').innerHTML = svg(ICON.settings, 1.9);
  $('archive-link').setAttribute('aria-haspopup', 'dialog');
  $('settings-link').setAttribute('aria-haspopup', 'dialog');

  CHECKING = true;
  await loadIndex();
  CHECKING = false;
  addEventListener('hashchange', render);
  await render();
  if ('serviceWorker' in navigator && BUILD_ID !== 'dev') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  fullCheck({ launch: true });
  restoreSpot();

  // Phones keep the app asleep in memory overnight, so look again whenever it comes back,
  // and every few minutes while it stays open.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    dropStaleSpot();
    if (Date.now() - LAST_CHECK > 20 * 1000) fullCheck();
  });
  addEventListener('online', () => fullCheck());
  setInterval(() => {
    dropStaleSpot();
    if (document.visibilityState === 'visible') fullCheck();
  }, RECHECK_MS);
}
start();
