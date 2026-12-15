// Daily's weather: a forecast from Open-Meteo, fetched by the app itself (free, no key, no AI),
// drawn as "lanes": conditions, temperature, rain or snow, and wind for the next 24 hours.
// The day file only adds the "unusual one" explainer, written by the morning brief on older days.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const KITCHENER = { name: 'Kitchener', lat: 43.4516, lon: -80.4925, auto: false };
const LOC_KEY = 'daily.loc';
const ASKED_KEY = 'daily.locAsked';
const CACHE_KEY = 'daily.wx';
const FRESH_MS = 30 * 60 * 1000;

/* ---------------- icons ---------------- */
const WX = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.3 6.3 0 0 0 10 10z"/>',
  cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.4-9 6 6 0 0 1 11.4 1.6 3.7 3.7 0 0 1-.5 7.4z"/>',
  part: '<path d="M8 2.8v1.4M2.8 8h1.4M4.3 4.3l1 1M11.7 4.3l-1 1"/><path d="M5.2 10.8A3.4 3.4 0 1 1 11 6.8"/><path d="M9.5 20.5a3.9 3.9 0 0 1-.3-7.8 5.2 5.2 0 0 1 9.9 1.4 3.3 3.3 0 0 1-.6 6.4z"/>',
  partn: '<path d="M10.8 6.6A4.2 4.2 0 0 1 5 11.4a4.6 4.6 0 0 0 5.8-4.8z"/><path d="M9.5 20.5a3.9 3.9 0 0 1-.3-7.8 5.2 5.2 0 0 1 9.9 1.4 3.3 3.3 0 0 1-.6 6.4z"/>',
  rain: '<path d="M7 14.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.5 1.5 3.3 3.3 0 0 1-.6 6.5"/><path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>',
  drizzle: '<path d="M7 14.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.5 1.5 3.3 3.3 0 0 1-.6 6.5"/><path d="M8.5 18h.01M12 20h.01M15.5 18h.01M10.5 21.5h.01"/>',
  snow: '<path d="M7 14.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.5 1.5 3.3 3.3 0 0 1-.6 6.5"/><path d="M9 18h.01M12 20h.01M15 18h.01M12 16.8h.01M9.5 21.5h.01M14.5 21.5h.01"/>',
  storm: '<path d="M7 14.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.5 1.5 3.3 3.3 0 0 1-.6 6.5"/><path d="m12.5 13-2.5 4h3.5l-2 4"/>',
  fog: '<path d="M7 11.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.5 1.5 3.3 3.3 0 0 1-.6 6.5"/><path d="M4 15h16M6 18h12M8 21h8"/>',
  wind: '<path d="M3 8.5h10.5a3 3 0 1 0-3-3M3 15.5h14.5a3 3 0 1 1-3 3M3 12h7"/>',
  thermo: '<path d="M14 14.6V5a2 2 0 0 0-4 0v9.6a4 4 0 1 0 4 0z"/><path d="M12 9.5v7"/>',
  drop: '<path d="M12 3.2s6 6.4 6 10.8a6 6 0 0 1-12 0c0-4.4 6-10.8 6-10.8z"/>',
  flake: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M9.6 4.6 12 6l2.4-1.4M9.6 19.4 12 18l2.4 1.4"/>',
  sunrise: '<path d="M3.5 18.5h17M7 15a5 5 0 0 1 10 0"/><path d="M12 3.5v5M9.6 6 12 3.5 14.4 6"/><path d="M4.6 11.2l1.2 1M19.4 11.2l-1.2 1"/>',
  sunset: '<path d="M3.5 18.5h17M7 15a5 5 0 0 1 10 0"/><path d="M12 3.5v5M9.6 6 12 8.5 14.4 6"/><path d="M4.6 11.2l1.2 1M19.4 11.2l-1.2 1"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
  pin: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  humid: '<path d="M12 3.2s6 6.4 6 10.8a6 6 0 0 1-12 0c0-4.4 6-10.8 6-10.8z"/><path d="M9.5 15.5a2.6 2.6 0 0 0 2.5 2"/>',
  uv: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6"/>',
};
export const wxIcon = (k, size = 20, sw = 1.8, cls = '') =>
  `<svg class="wxi ${cls}" data-k="${k}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${WX[k] || WX.cloud}</svg>`;
const wxIn = (k, x, y, size, sw = 1.8) =>
  `<g class="wxi" data-k="${k}" transform="translate(${(x - size / 2).toFixed(1)} ${(y - size / 2).toFixed(1)}) scale(${(size / 24).toFixed(3)})" fill="none" stroke="currentColor" stroke-width="${((sw * 24) / size).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">${WX[k] || WX.cloud}</g>`;

/* ---------------- colours ---------------- */
const TSCALE = [[-20, '#3d4fc2'], [-10, '#3f7fe0'], [-5, '#45a6e6'], [0, '#4cc3d1'], [5, '#5fcf96'], [10, '#a9d462'], [15, '#efc547'], [20, '#f29a45'], [25, '#e8604a'], [32, '#b8323a']];
const hx = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
const mix = (a, b, f) => {
  const A = hx(a);
  const B = hx(b);
  return '#' + A.map((x, j) => Math.round(x + (B[j] - x) * f).toString(16).padStart(2, '0')).join('');
};
export function tcol(v) {
  if (v <= TSCALE[0][0]) return TSCALE[0][1];
  for (let i = 1; i < TSCALE.length; i++) if (v <= TSCALE[i][0]) {
    const [a, ca] = TSCALE[i - 1];
    const [b, cb] = TSCALE[i];
    return mix(ca, cb, (v - a) / (b - a));
  }
  return TSCALE[TSCALE.length - 1][1];
}
// Background behind each hour, by what the sky is doing. Night is a darker band on top.
const BG = {
  light: { sun: '#fdf6df', part: '#f1f6fb', cloud: '#f0f1f3', fog: '#f4f2ee', drizzle: '#eaf1f9', rain: '#e5edfa', snow: '#f1f1fb', storm: '#eee8f8' },
  dark: { sun: '#2d2921', part: '#1f2831', cloud: '#23262b', fog: '#282827', drizzle: '#1e2838', rain: '#1c273c', snow: '#252636', storm: '#282439' },
};
export const LEGEND = [['sun', 'Sunny'], ['part', 'Mixed'], ['cloud', 'Cloudy'], ['rain', 'Rain'], ['snow', 'Snow'], ['night', 'Night']];
const NIGHT = { light: 'rgba(22, 32, 66, 0.26)', dark: 'rgba(0, 0, 0, 0.5)' };
const SUNLINE = { light: '#d08a17', dark: '#f2b94b' };
const PRC = { light: '#3f78d6', dark: '#8db2f2' };
const mode = () => (document.documentElement.dataset.mode === 'dark' ? 'dark' : 'light');

/* ---------------- WMO weather codes ---------------- */
function kindOf(code, isDay) {
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code >= 51 && code <= 57) return 'drizzle';
  if (code === 45 || code === 48) return 'fog';
  if (code === 3) return 'cloud';
  if (code === 2) return isDay ? 'part' : 'partn';
  return isDay ? 'sun' : 'moon';
}
const bgKind = (k) => (k === 'moon' ? 'sun' : k === 'partn' ? 'part' : k);
function words(code) {
  const W = {
    0: 'Clear', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Freezing fog',
    51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
    61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
    71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers',
    85: 'Flurries', 86: 'Snow showers', 95: 'Thunderstorms', 96: 'Thunderstorms', 99: 'Thunderstorms',
  };
  return W[code] || 'Mixed';
}
const deg = (v) => `${Math.round(v) < 0 ? '−' + Math.abs(Math.round(v)) : Math.round(v)}°`;
const compass = (d) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d / 45) % 8];
const compassWord = (d) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(d / 45) % 8];

/* ---------------- location ---------------- */
export function getLoc() {
  try {
    const l = JSON.parse(localStorage.getItem(LOC_KEY) || 'null');
    if (l && Number.isFinite(l.lat) && Number.isFinite(l.lon)) return l;
  } catch {
    /* ignore */
  }
  return KITCHENER;
}
function setLoc(l) {
  try {
    localStorage.setItem(LOC_KEY, JSON.stringify(l));
    localStorage.setItem(ASKED_KEY, '1');
  } catch {
    /* ignore */
  }
}
export const askedLoc = () => {
  try {
    return localStorage.getItem(ASKED_KEY) === '1';
  } catch {
    return true;
  }
};
export function keepKitchener() {
  setLoc(KITCHENER);
}
/** Ask the browser for the device's position, then name the place. Resolves to the new location or throws. */
export function useMyLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser can’t share a location.'));
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Math.round(pos.coords.latitude * 100) / 100;
        const lon = Math.round(pos.coords.longitude * 100) / 100;
        let name = 'Your location';
        try {
          const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
          if (r.ok) {
            const j = await r.json();
            name = j.city || j.locality || j.principalSubdivision || name;
          }
        } catch {
          /* keep the plain name */
        }
        const l = { name, lat, lon, auto: true };
        setLoc(l);
        resolve(l);
      },
      (err) => reject(new Error(err.code === 1 ? 'Location is turned off for this site.' : 'Couldn’t find your location just now.')),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 30 * 60 * 1000 }
    );
  });
}

/* ---------------- forecast ---------------- */
const HOURLY = 'temperature_2m,apparent_temperature,precipitation,snowfall,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day,relative_humidity_2m';
const DAILY = 'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_min,apparent_temperature_max,sunrise,sunset,precipitation_sum,snowfall_sum,uv_index_max,wind_gusts_10m_max';
const CURRENT = 'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_direction_10m,relative_humidity_2m';

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
  } catch {
    return null;
  }
}
let MEM = null;
let inflight = null;
const sameLoc = (a, b) => a && b && Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

/** The forecast for the chosen place: from memory or storage when fresh, otherwise from Open-Meteo. */
export async function getForecast({ force = false } = {}) {
  const loc = getLoc();
  const cached = MEM || readCache();
  if (cached && sameLoc(cached.loc, loc) && !force && Date.now() - cached.at < FRESH_MS) return (MEM = cached);
  if (inflight) return inflight;
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&timezone=auto&forecast_days=8` +
    `&current=${CURRENT}&hourly=${HOURLY}&daily=${DAILY}`;
  inflight = (async () => {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      const out = { at: Date.now(), loc, data };
      MEM = out;
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(out));
      } catch {
        /* storage full: memory only */
      }
      return out;
    } catch (e) {
      if (cached && sameLoc(cached.loc, loc)) return (MEM = { ...cached, stale: true });
      throw e;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
export const forecastAge = () => (MEM ? Date.now() - MEM.at : Infinity);

/** The place's local time now, as "YYYY-MM-DDTHH:MM", from the offset Open-Meteo gives. */
function localNow(data) {
  const d = new Date(Date.now() + (data.utc_offset_seconds || 0) * 1000);
  return d.toISOString().slice(0, 16);
}
const hourOf = (t) => Number(t.slice(11, 13));
const minsOf = (t) => hourOf(t) * 60 + Number(t.slice(14, 16));
function clock12(t, { short = false } = {}) {
  const h = hourOf(t);
  const m = t.slice(14, 16);
  const hh = h % 12 || 12;
  const ap = h < 12 ? 'AM' : 'PM';
  return short && m === '00' ? `${hh} ${ap}` : `${hh}:${m} ${ap}`;
}
const dayName = (t, opts = { weekday: 'short' }) => {
  const [y, m, d] = t.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d, 12).toLocaleDateString('en-US', opts);
};

/** Shape the next 24 hours and today's numbers into what the drawings need. */
export function model(fc) {
  const { data } = fc;
  const H = data.hourly;
  const now = localNow(data);
  let i0 = H.time.findIndex((t) => t > now) - 1;
  if (i0 < 0) i0 = 0;
  const n = Math.min(24, H.time.length - i0);
  const hrs = [];
  for (let k = 0; k < n; k++) {
    const i = i0 + k;
    hrs.push({
      t: H.time[i],
      temp: H.temperature_2m[i],
      feels: H.apparent_temperature[i],
      p: H.precipitation[i] || 0,
      snow: H.snowfall[i] || 0,
      code: H.weather_code[i],
      wind: H.wind_speed_10m[i],
      dir: H.wind_direction_10m[i],
      gust: H.wind_gusts_10m[i],
      day: !!H.is_day[i],
      rh: H.relative_humidity_2m[i],
    });
  }
  hrs.forEach((h) => (h.k = kindOf(h.code, h.day)));
  const D = data.daily;
  const c = data.current || {};
  const cur = {
    temp: c.temperature_2m ?? hrs[0].temp,
    feels: c.apparent_temperature ?? hrs[0].feels,
    code: c.weather_code ?? hrs[0].code,
    day: c.is_day != null ? !!c.is_day : hrs[0].day,
    wind: c.wind_speed_10m ?? hrs[0].wind,
    dir: c.wind_direction_10m ?? hrs[0].dir,
    rh: c.relative_humidity_2m ?? hrs[0].rh,
  };
  cur.k = kindOf(cur.code, cur.day);
  const days = D.time.map((t, i) => ({
    t,
    hi: D.temperature_2m_max[i],
    lo: D.temperature_2m_min[i],
    code: D.weather_code[i],
    k: kindOf(D.weather_code[i], true),
    p: D.precipitation_sum[i] || 0,
    snow: D.snowfall_sum[i] || 0,
    rise: D.sunrise[i],
    set: D.sunset[i],
    uv: D.uv_index_max[i],
    gust: D.wind_gusts_10m_max[i],
    feelsLo: D.apparent_temperature_min[i],
    feelsHi: D.apparent_temperature_max[i],
  }));
  return { loc: fc.loc, at: fc.at, stale: !!fc.stale, now, hrs, cur, days, today: days[0] };
}

/* ---------------- the lanes drawing ---------------- */
function smooth(pts) {
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}
function windArrow(x, y, from, size, sw = 1.6) {
  const r = (from + 180) % 360; // points where the wind blows to
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r})"><path d="M0 ${size / 2} V${-size / 2} M${-size * 0.32} ${-size * 0.16} L0 ${-size / 2} L${size * 0.32} ${-size * 0.16}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}
const hoursBetween = (a, b) => (Date.parse(b + 'Z') - Date.parse(a + 'Z')) / 3.6e6;
/** Sunrise and sunset inside the chart's window, as hours from its start. */
function sunEvents(m) {
  const t0 = m.hrs[0].t;
  const n = m.hrs.length;
  const ev = [];
  for (const d of m.days) {
    for (const [k, t] of [['rise', d.rise], ['set', d.set]]) {
      if (!t) continue;
      const x = hoursBetween(t0, t);
      if (x > 0 && x < n) ev.push({ k, x, t });
    }
  }
  return ev.sort((a, b) => a.x - b.x);
}
/** Stretches of night inside the window, from the real sunset and sunrise times. */
function nightSpans(m) {
  const n = m.hrs.length;
  const ev = sunEvents(m);
  const spans = [];
  let from = m.hrs[0].day ? null : 0;
  for (const e of ev) {
    if (e.k === 'set') from = e.x;
    else if (from !== null) {
      spans.push([from, e.x]);
      from = null;
    } else spans.push([0, e.x]);
  }
  if (from !== null) spans.push([from, n]);
  return spans;
}
function timeLabels(m, cw) {
  const out = [[0, 'Now']];
  m.hrs.forEach((h, i) => {
    if (!i) return;
    const hh = hourOf(h.t);
    const step = cw * 3 >= 56 ? 3 : 6;
    if (hh % step || i * cw < 46) return;
    out.push([i, hh === 0 ? dayName(h.t) : hh === 12 ? 'Noon' : `${hh % 12} ${hh < 12 ? 'AM' : 'PM'}`]);
  });
  return out;
}
let gid = 0;
/** The lanes chart as SVG, `w` pixels wide. `big` draws the taller version for the panel. */
export function lanesSvg(m, w, { big = false } = {}) {
  const th = mode();
  const id = `wx${++gid}`;
  const hrs = m.hrs;
  const n = hrs.length;
  const cw = w / n;
  const temps = hrs.map((h) => h.temp);
  const lo = Math.min(...temps) - 3;
  const hi = Math.max(...temps) + 3;
  const s = big ? 1.18 : 1;
  const iconY = 13 * s;
  const tTop = 36 * s;
  const tBot = 90 * s;
  const rTop = tBot + 8;
  const rH = 15 * s;
  const wY = rTop + rH + 13 * s;
  const plotBot = wY + 11 * s;
  const labY = plotBot + 16.5;
  const h = labY + 5;
  const ty = (v) => tTop + ((hi - v) / (hi - lo)) * (tBot - tTop);
  const fs = big ? 14.5 : 13.5;
  const bg = BG[th];
  let out = `<svg class="lanes" width="${w}" height="${h.toFixed(0)}" viewBox="0 0 ${w} ${h.toFixed(0)}" aria-hidden="true"><defs>
    <linearGradient id="${id}t" x1="0" x2="1">${hrs.map((x, i) => `<stop offset="${((i + 0.5) / n).toFixed(3)}" stop-color="${tcol(x.temp)}"/>`).join('')}</linearGradient>
    <clipPath id="${id}c"><rect x="0" y="0" width="${w}" height="${plotBot.toFixed(1)}" rx="10"/></clipPath>
  </defs><g clip-path="url(#${id}c)">`;
  // Background: one solid block per run of hours with the same kind of weather, with hard edges.
  for (let a = 0; a < n; ) {
    let b = a + 1;
    while (b < n && bgKind(hrs[b].k) === bgKind(hrs[a].k)) b++;
    out += `<rect x="${(a * cw).toFixed(1)}" y="0" width="${((b - a) * cw + 0.5).toFixed(1)}" height="${plotBot.toFixed(1)}" fill="${bg[bgKind(hrs[a].k)]}"/>`;
    a = b;
  }
  // Night: a darker band from sunset to sunrise, with hard edges.
  nightSpans(m).forEach(([a, b]) => {
    out += `<rect x="${(a * cw).toFixed(1)}" y="0" width="${((b - a) * cw).toFixed(1)}" height="${plotBot.toFixed(1)}" fill="${NIGHT[th]}"/>`;
  });
  // sunrise and sunset lines
  const suns = sunEvents(m);
  suns.forEach((e) => {
    out += `<line x1="${(e.x * cw).toFixed(1)}" x2="${(e.x * cw).toFixed(1)}" y1="0" y2="${plotBot.toFixed(1)}" stroke="${SUNLINE[th]}" stroke-width="1.5" opacity="0.9"/>`;
  });
  out += '</g>';
  // conditions every 3 hours
  for (let k = 0; k < n; k += 3) out += wxIn(hrs[k].k, (k + 1.5) * cw, iconY, 19 * s, 1.9);
  // 10° lines
  const gridCol = th === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(27,29,33,0.2)';
  const labelled = [];
  for (let v = Math.ceil(lo / 10) * 10; v <= hi; v += 10) {
    const y = ty(v);
    out += `<line x1="0" x2="${w}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${gridCol}" stroke-width="1" stroke-dasharray="2 3"/>`;
    labelled.push([v, y]);
  }
  const pts = hrs.map((x, k) => [(k + 0.5) * cw, ty(x.temp)]);
  pts.unshift([0, pts[0][1]]);
  pts.push([w, pts[pts.length - 1][1]]);
  out += `<path d="${smooth(pts)}" fill="none" stroke="url(#${id}t)" stroke-width="${big ? 3.6 : 3.2}" stroke-linecap="round"/>`;
  // temperature numbers every 3 hours, above the line
  const nums = [];
  for (let k = 1; k < n; k += 3) {
    const x = (k + 0.5) * cw;
    const y = ty(hrs[k].temp) - 7;
    nums.push([x, y]);
    out += `<text class="wt-num" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${fs}">${deg(hrs[k].temp)}</text>`;
  }
  // label each 10° line at whichever end is clear of the curve and the numbers
  for (const [v, y] of labelled) {
    const clear = (x0, x1, above) => {
      const top = above ? y - 14 : y;
      const bot = above ? y : y + 14;
      const ks = hrs.map((_, k) => k).filter((k) => (k + 0.5) * cw >= x0 - cw && (k + 0.5) * cw <= x1 + cw);
      if (ks.some((k) => ty(hrs[k].temp) > top - 3 && ty(hrs[k].temp) < bot + 3)) return false;
      return !nums.some(([nx, ny]) => nx > x0 - 16 && nx < x1 + 16 && ny > top - 4 && ny < bot + 12);
    };
    const opts = [[w - 3, 'end', true], [3, 'start', true], [w - 3, 'end', false], [3, 'start', false]];
    const [lx, an, above] = opts.find(([x, an, ab]) => clear(an === 'end' ? x - 26 : x, an === 'end' ? x : x + 26, ab)) || opts[0];
    out += `<text class="wt-grid" x="${lx}" y="${(above ? y - 3.5 : y + 11.5).toFixed(1)}" text-anchor="${an}" font-size="${fs - 1}">${deg(v)}</text>`;
  }
  // rain or snow, as bars hanging from the lane's top line (mm of water per hour)
  out += `<line class="wt-rule" x1="0" x2="${w}" y1="${rTop}" y2="${rTop}"/>`;
  hrs.forEach((x, k) => {
    if (x.p < 0.05) return;
    const hh = Math.max(2.5, Math.min(1, x.p / 2) * rH);
    out += `<rect x="${(k * cw + 1.5).toFixed(1)}" y="${rTop}" width="${Math.max(1, cw - 3).toFixed(1)}" height="${hh.toFixed(1)}" rx="1.5" fill="${PRC[th]}" opacity="${x.snow > 0 ? 0.6 : 0.85}"/>`;
  });
  // wind every 3 hours: arrow where it blows to, speed in km/h
  for (let k = 1; k < n; k += 3) {
    const x = (k + 0.5) * cw;
    out += `<g class="wt-mute">${windArrow(x - 8, wY - 1, hrs[k].dir, 10 * s, 1.6)}</g><text class="wt-mute-t" x="${(x + 1).toFixed(1)}" y="${(wY + 3).toFixed(1)}" font-size="${fs}">${Math.round(hrs[k].wind)}</text>`;
  }
  const sunX = suns.map((e) => e.x * cw);
  timeLabels(m, cw).forEach(([k, l]) => {
    const x = k * cw;
    if (k && sunX.some((sx) => Math.abs(sx - x) < 56)) return;
    if (k && x < 62) return; // too close to the Now label
    out += `<text class="wt-mute-t" x="${k ? x.toFixed(1) : 0}" y="${labY.toFixed(1)}" font-size="${fs}" text-anchor="${k ? 'middle' : 'start'}">${esc(l)}</text>`;
  });
  suns.forEach((e) => {
    const x = e.x * cw;
    if (x < 30) return;
    const tx = `${clock12(e.t, { short: true })}`;
    const anchorEnd = x > w - 50;
    out += `<g style="color:${SUNLINE[th]}">${wxIn(e.k === 'rise' ? 'sunrise' : 'sunset', anchorEnd ? x - 50 : x - 25, labY - 5, 15, 1.9)}</g><text class="wt-sun" x="${(anchorEnd ? x - 40 : x - 15).toFixed(1)}" y="${labY.toFixed(1)}" font-size="${fs}" fill="${SUNLINE[th]}">${esc(tx)}</text>`;
  });
  return out + '</svg>';
}

/* ---------------- the bar on Today ---------------- */
const HL_ICON = {
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  feels: '<path d="M14 14.8V4.5a2 2 0 0 0-4 0v10.3a4 4 0 1 0 4 0z"/><path d="M12 9v8"/>',
};
const hlRow = (k, lab, v) =>
  `<span class="wx-hlr"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${HL_ICON[k]}</svg><span>${lab}</span><b>${deg(v)}</b></span>`;

export function barHtml(m, w) {
  const t = m.today;
  const label = `Weather in ${m.loc.name}: ${deg(m.cur.temp)}, ${words(m.cur.code)}, high ${deg(t.hi)}, low ${deg(t.lo)}, feels like ${deg(m.cur.feels)}. Opens the forecast.`;
  return `<a class="wxbar" href="#/weather" aria-label="${esc(label)}">
    <span class="wx-top">${wxIcon(m.cur.k, 40, 1.7)}<span class="wx-nowbox"><span class="wx-now">${deg(m.cur.temp)}</span><span class="wx-cond">${esc(words(m.cur.code))}</span></span><span class="wx-hl">${hlRow('up', 'High', t.hi)}${hlRow('down', 'Low', t.lo)}${hlRow('feels', 'Feels like', m.cur.feels)}</span></span>
    <span class="wx-scroll" data-noswipe>${lanesSvg(m, w * 2)}</span>
  </a>`;
}

/* ---------------- the panel ---------------- */
function precipLine(m) {
  const wet = m.hrs.filter((h) => h.p >= 0.1);
  const total = m.hrs.reduce((a, h) => a + h.p, 0);
  const snow = m.hrs.reduce((a, h) => a + h.snow, 0);
  if (!wet.length) return { k: 'drop', lab: 'Rain or snow', val: 'None', sub: 'Dry for the next 24 hours' };
  const first = wet[0].t;
  const last = wet[wet.length - 1].t;
  const at = (t) => (t.slice(0, 10) === m.now.slice(0, 10) ? '' : `${dayName(t)} `) + clock12(t, { short: true });
  const steady = m.hrs.indexOf(wet[wet.length - 1]) - m.hrs.indexOf(wet[0]) + 1 === wet.length;
  const span = first === last ? `Around ${at(first)}` : `${steady ? 'From' : 'On and off,'} ${at(first)} to ${at(last)}`;
  if (snow >= 0.2 && snow * 7 >= total) {
    const cm = snow < 1 ? 'Under 1 cm' : `About ${Math.round(snow)} cm`;
    return { k: 'flake', lab: 'Snow', val: cm, sub: span };
  }
  const mm = total < 1 ? 'Under 1 mm' : `About ${Math.round(total)} mm`;
  return { k: 'drop', lab: wet.every((h) => h.k === 'drizzle') ? 'Drizzle' : 'Rain', val: mm, sub: span };
}
function daylight(t) {
  const mins = minsOf(t.set) - minsOf(t.rise);
  const h = Math.floor(mins / 60);
  const mm = mins % 60;
  return { k: 'sunrise', lab: 'Daylight', val: `${clock12(t.rise)} to ${clock12(t.set)}`, sub: `${h} h ${mm} min of light` };
}
function uvWord(u) {
  if (u < 3) return 'low';
  if (u < 6) return 'moderate';
  if (u < 8) return 'high';
  if (u < 11) return 'very high';
  return 'extreme';
}
function factCell({ k, lab, val, sub, dir }) {
  const arrow = dir != null ? `<svg class="wx-arrow" width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true">${windArrow(0, 0, dir, 12, 2)}</svg>` : '';
  return `<div class="wx-fact"><span class="wx-lab">${wxIcon(k, 17, 1.9)}${esc(lab)}</span><span class="wx-val">${arrow}${esc(val)}</span>${sub ? `<span class="wx-sub">${esc(sub)}</span>` : ''}</div>`;
}

/** The panel's body. `expl` is the day file's weather explainer, if any. */
export function panelHtml(m, w, expl) {
  const t = m.today;
  const maxWind = m.hrs.reduce((a, h) => (h.wind > a.wind ? h : a), m.hrs[0]);
  const gust = Math.max(...m.hrs.map((h) => h.gust || 0));
  const feelsGap = Math.round(m.cur.feels) !== Math.round(m.cur.temp);
  const facts = [
    { k: 'thermo', lab: 'High and low', val: `${deg(t.hi)} / ${deg(t.lo)}`, sub: `Feels like ${deg(t.feelsLo)} at the coldest` },
    precipLine(m),
    { k: 'wind', lab: 'Wind', val: `${compass(maxWind.dir)} ${Math.round(maxWind.wind)} km/h`, sub: gust >= maxWind.wind + 10 ? `Gusts to ${Math.round(gust)}` : 'Steady', dir: maxWind.dir },
    daylight(t),
    { k: 'humid', lab: 'Humidity', val: `${Math.round(m.cur.rh)}%`, sub: m.cur.rh >= 85 ? 'Damp air' : m.cur.rh <= 35 ? 'Dry air' : 'Comfortable' },
    { k: 'uv', lab: 'UV index', val: `${Math.round(t.uv ?? 0)}, ${uvWord(t.uv ?? 0)}`, sub: (t.uv ?? 0) >= 3 ? 'Strongest around midday' : 'No sun cover needed' },
  ];
  const legend = `<div class="wx-legend" aria-label="Background colours">${LEGEND.map(([k, l]) => `<span><i data-k="${k}"></i>${l}</span>`).join('')}</div>`;
  let ex = '';
  if (expl?.title && expl.text?.length) {
    const forPlace = expl.place && !m.loc.name.toLowerCase().startsWith(String(expl.place).split(',')[0].toLowerCase()) ? ` · for ${esc(String(expl.place).split(',')[0])}` : '';
    const [first, ...rest] = expl.text;
    ex = `<section class="wx-expl"><span class="wx-kicker">${wxIcon('bulb', 16, 2)}Today's unusual one${forPlace}</span>
      <h2>${esc(expl.title)}</h2>${expl.basis ? `<p class="wx-basis">${esc(expl.basis)}</p>` : ''}<p>${esc(first)}</p>
      ${rest.length ? `<div class="wx-more" hidden>${rest.map((p) => `<p>${esc(p)}</p>`).join('')}</div><button class="wx-read" type="button" aria-expanded="false">Read more</button>` : ''}
    </section>`;
  }
  const lo = Math.min(...m.days.map((d) => d.lo));
  const hi = Math.max(...m.days.map((d) => d.hi));
  const span = Math.max(1, hi - lo);
  const pos = (v) => ((v - lo) / span) * 100;
  const week = m.days
    .slice(0, 7)
    .map(
      (d, i) => `<li><span class="wd">${i ? esc(dayName(d.t)) : 'Today'}</span>${wxIcon(d.k, 20, 1.9)}<span class="wdesc">${esc(words(d.code))}</span><span class="wlo">${deg(d.lo)}</span><span class="wr">${
        lo < 0 && hi > 0 ? `<i class="zero" style="left:${pos(0).toFixed(1)}%"></i>` : ''
      }<b style="left:${pos(d.lo).toFixed(1)}%;width:${Math.max(4, pos(d.hi) - pos(d.lo)).toFixed(1)}%;background:linear-gradient(90deg,${tcol(d.lo)},${tcol(d.hi)})"></b></span><span class="whi">${deg(d.hi)}</span></li>`
    )
    .join('');
  const checked = new Date(m.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `
    <div class="wx-hero"><span class="wx-big">${deg(m.cur.temp)}</span><span><b>${esc(words(m.cur.code))}</b>${feelsGap ? `<small>Feels like ${deg(m.cur.feels)}</small>` : `<small>Wind ${compass(m.cur.dir)} ${Math.round(m.cur.wind)} km/h</small>`}</span></div>
    <div class="wx-chart">${lanesSvg(m, w, { big: true })}${legend}</div>
    <div class="wx-facts">${facts.map(factCell).join('')}</div>
    ${ex}
    <h3 class="wx-h">Next 7 days</h3>
    <ul class="wx-week">${week}</ul>
    <div class="wx-place">${wxIcon('pin', 18, 1.9)}<span><b>${esc(m.loc.name)}</b><small>${m.loc.auto ? 'From this device' : 'The default place'}</small></span>
      <button class="btn small" type="button" data-wx-loc="${m.loc.auto ? 'kitchener' : 'mine'}">${m.loc.auto ? 'Use Kitchener' : 'Use my location'}</button></div>
    <p class="wx-credit">Forecast from <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, checked ${esc(checked)}${m.stale ? ' (offline, saved copy)' : ''}. Always in °C.</p>`;
}

export { words as condWords, compassWord, deg };
