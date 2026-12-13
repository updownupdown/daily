// Read-aloud player. Plays the day's recorded audio (made each morning with the Heart voice)
// when it exists, and otherwise reads the same script with the phone's own voice.
// The app drives the UI from the `change` callback; nothing here touches the page.
import { buildScript, tabName } from './speech.js';

const RATES = [0.9, 1, 1.15, 1.3, 1.5];
const loadRate = () => {
  const r = Number(localStorage.getItem('daily.rate'));
  return RATES.includes(r) ? r : 1;
};

// Resume: where reading stopped, kept only for the calendar day (Toronto time) it was saved on.
const RESUME_KEY = 'daily.resume';
const calDay = () => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}`;
};
/** The saved spot, if it was saved today; anything older is dropped. */
export function savedSpot() {
  try {
    const r = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null');
    if (r && r.on === calDay() && r.date) return r;
    localStorage.removeItem(RESUME_KEY);
  } catch {}
  return null;
}
const forgetSpot = () => {
  try {
    localStorage.removeItem(RESUME_KEY);
  } catch {}
};

export class Player {
  constructor(onChange) {
    this.onChange = onChange;
    this.audio = null;
    this.reset();
    this.rate = loadRate();
  }

  reset() {
    this.date = null;
    this.mode = null; // 'audio' | 'voice'
    this.parts = []; // { tab, label, t? }
    this.idx = 0;
    this.playing = false;
    this.loading = false;
    this.duration = 0;
    this.voiceSegs = null;
    this.segIdx = 0;
    this.error = '';
    this.finished = false;
  }

  get active() {
    return !!this.date;
  }
  get part() {
    return this.parts[this.idx] || null;
  }

  emit() {
    this.onChange?.(this);
    this.updateSession();
    this.saveSpot();
  }

  saveSpot() {
    if (!this.active || !this.mode || this.loading) return;
    if (this.finished) return forgetSpot();
    const spot = {
      on: calDay(),
      date: this.date,
      mode: this.mode,
      idx: this.idx,
      seg: this.segIdx,
      t: this.mode === 'audio' && this.audio ? Math.round(this.audio.currentTime * 10) / 10 : 0,
    };
    try {
      localStorage.setItem(RESUME_KEY, JSON.stringify(spot));
    } catch {}
  }

  /** Start reading `day` from the first part of `tab`. `hasAudio` says whether recorded audio is listed. */
  async start(date, day, tab, hasAudio, opts = {}) {
    const resume = opts.resume || null; // a saved spot to open at, paused
    this.stop(true);
    this.autoplay = !resume;
    this.date = date;
    this.day = day;
    this.loading = true;
    this.emit();
    const script = buildScript(day);
    let marks = null;
    if (hasAudio && navigator.onLine !== false) {
      try {
        const res = await fetch(`./audio/${date}.json`, { cache: 'no-cache' });
        if (res.ok) marks = (await res.json()).marks;
      } catch {}
    }
    if (this.date !== date) return; // stopped or replaced meanwhile
    const from = Math.max(0, script.findIndex((p) => p.tab === tab));
    if (marks?.length) {
      this.mode = 'audio';
      this.parts = marks.map((m) => ({ tab: m.tab, label: m.label, t: m.t }));
      this.voiceSegs = script; // kept for a fallback if the audio fails to load
      const a = this.ensureAudio();
      a.src = `./audio/${date}.ogg`;
      a.playbackRate = this.rate;
      const first = Math.max(0, this.parts.findIndex((p) => p.tab === tab));
      this.idx = resume?.mode === 'audio' ? Math.min(this.parts.length - 1, resume.idx || 0) : first;
      const seekTo = resume?.mode === 'audio' ? resume.t || 0 : this.parts[first]?.t || 0;
      const go = () => {
        if (seekTo) a.currentTime = seekTo;
        if (resume) {
          this.loading = false;
          this.onTime();
          this.emit();
        } else this.play();
      };
      if (a.readyState >= 1) go();
      else a.addEventListener('loadedmetadata', go, { once: true });
      a.load?.();
      // Ask to play straight away too, so it counts as part of the tap on Android.
      if (!resume) a.play().catch(() => {});
    } else if (resume) {
      this.useVoice(script, Math.min(script.length - 1, resume.mode === 'voice' ? resume.idx || 0 : from), { paused: true, seg: resume.mode === 'voice' ? resume.seg || 0 : 0 });
    } else {
      this.useVoice(script, from);
    }
  }

  ensureAudio() {
    if (this.audio) return this.audio;
    const a = new Audio();
    a.preload = 'auto';
    a.addEventListener('timeupdate', () => this.onTime());
    a.addEventListener('playing', () => {
      this.loading = false;
      this.playing = true;
      this.emit();
    });
    a.addEventListener('waiting', () => {
      this.loading = true;
      this.emit();
    });
    a.addEventListener('pause', () => {
      if (this.mode !== 'audio') return;
      this.playing = false;
      this.emit();
    });
    a.addEventListener('ended', () => {
      if (this.mode !== 'audio') return;
      // Stay open at the end, so it doesn't vanish mid-sentence; play starts it again.
      this.playing = false;
      this.finished = true;
      this.emit();
    });
    a.addEventListener('loadedmetadata', () => (this.duration = a.duration || 0));
    a.addEventListener('error', () => {
      if (this.mode !== 'audio' || !this.date) return;
      // The recording didn't load (offline, or gone): read on with the phone's voice from the same part.
      const tab = this.part?.tab;
      const label = this.part?.label;
      const script = this.voiceSegs || buildScript(this.day);
      let from = script.findIndex((p) => p.label === label);
      if (from < 0) from = Math.max(0, script.findIndex((p) => p.tab === tab));
      a.removeAttribute('src');
      this.useVoice(script, from, { paused: !this.playing && !this.autoplay });
    });
    this.audio = a;
    return a;
  }

  onTime() {
    if (this.mode !== 'audio' || !this.audio) return;
    const t = this.audio.currentTime;
    let i = 0;
    for (let k = 0; k < this.parts.length; k++) if (this.parts[k].t <= t + 0.05) i = k;
    const changed = i !== this.idx;
    this.idx = i;
    const now = Date.now();
    if (changed || !this._lastEmit || now - this._lastEmit > 1000) {
      this._lastEmit = now;
      this.emit();
    }
  }

  /* ---------- the phone's own voice ---------- */
  // (chime() below plays the same soft cue sounds as the recording)
  useVoice(script, from, { paused = false, seg = 0 } = {}) {
    if (!('speechSynthesis' in window)) {
      this.error = "This browser can't read aloud.";
      this.loading = false;
      this.mode = null;
      this.emit();
      return;
    }
    this.mode = 'voice';
    this.voiceSegs = script;
    this.parts = script.map((p) => ({ tab: p.tab, label: p.label }));
    this.idx = from;
    this.segIdx = seg;
    this.loading = false;
    if (paused) this.emit();
    else this.play();
  }

  pickVoice() {
    const vs = speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
    const rank = (v) => (/en[-_]CA/i.test(v.lang) ? 0 : /en[-_]US/i.test(v.lang) ? 1 : /en[-_]GB/i.test(v.lang) ? 2 : 3) - (v.localService ? 0.5 : 0);
    return vs.sort((a, b) => rank(a) - rank(b))[0] || null;
  }

  speakNext() {
    if (this.mode !== 'voice' || !this.playing) return;
    const part = this.voiceSegs[this.idx];
    if (!part) {
      this.idx = Math.max(0, this.parts.length - 1);
      this.playing = false;
      this.finished = true;
      return this.emit();
    }
    if (this.segIdx >= part.segs.length) {
      this.idx++;
      this.segIdx = 0;
      this.emit();
      return this.speakNext();
    }
    const seg = part.segs[this.segIdx];
    const text = typeof seg === 'string' ? seg : seg.t;
    const style = typeof seg === 'string' ? '' : seg.s || '';
    if (this.segIdx === 0 && part.cue) chime(part.cue);
    const u = new SpeechSynthesisUtterance(text);
    const v = this.pickVoice();
    if (v) u.voice = v;
    u.lang = v?.lang || 'en-CA';
    // Same reading styles as the recording: headings slower, sources and brackets softer and quicker.
    const [rate, vol] = { head: [0.94, 1], src: [1.05, 0.75], aside: [1.05, 0.8] }[style] || [1, 1];
    u.rate = this.rate * rate;
    u.volume = vol;
    const token = (this._tok = (this._tok || 0) + 1);
    u.onend = () => {
      if (token !== this._tok) return;
      this.segIdx++;
      this.speakNext();
    };
    u.onerror = (e) => {
      if (token !== this._tok || e.error === 'interrupted' || e.error === 'canceled') return;
      this.segIdx++;
      this.speakNext();
    };
    speechSynthesis.speak(u);
  }

  /* ---------- controls ---------- */
  play() {
    if (!this.active) return;
    this.autoplay = true;
    if (this.mode === 'audio') {
      if (this.finished) {
        this.finished = false;
        this.audio.currentTime = 0;
      }
      this.audio.playbackRate = this.rate;
      this.audio.play().catch(() => {
        this.playing = false;
        this.loading = false;
        this.emit();
      });
      return;
    }
    if (this.mode === 'voice') {
      if (this.finished) {
        this.finished = false;
        this.idx = 0;
        this.segIdx = 0;
      }
      this.playing = true;
      this._tok = (this._tok || 0) + 1;
      speechSynthesis.cancel();
      this.emit();
      this.speakNext();
    }
  }
  pause() {
    if (this.mode === 'audio') this.audio.pause();
    if (this.mode === 'voice') {
      this.playing = false;
      this._tok = (this._tok || 0) + 1;
      speechSynthesis.cancel(); // resumes from the start of the paragraph
      this.emit();
    }
  }
  toggle() {
    this.playing ? this.pause() : this.play();
  }
  jump(i) {
    if (!this.active) return;
    this.finished = false;
    i = Math.max(0, Math.min(this.parts.length - 1, i));
    this.idx = i;
    if (this.mode === 'audio') {
      this.audio.currentTime = this.parts[i].t;
      this.emit();
      if (!this.playing) this.play();
    } else {
      this.segIdx = 0;
      this.play();
    }
  }
  next() {
    if (this.idx < this.parts.length - 1) this.jump(this.idx + 1);
  }
  prev() {
    // Back to the start of this part, or to the one before if we're just in.
    const into = this.mode === 'audio' ? this.audio.currentTime - this.part.t : this.segIdx;
    this.jump(into > (this.mode === 'audio' ? 3 : 0) ? this.idx : this.idx - 1);
  }
  seekBy(sec) {
    if (this.mode === 'audio') this.audio.currentTime = Math.max(0, Math.min(this.duration || 1e9, this.audio.currentTime + sec));
    else this.jump(this.idx + (sec > 0 ? 1 : -1));
  }
  seekTo(sec) {
    if (this.mode !== 'audio' || !this.audio) return;
    this.finished = false;
    this.audio.currentTime = Math.max(0, Math.min((this.duration || this.audio.duration || 1e9) - 0.25, sec));
    this.onTime();
    this.emit();
  }
  cycleRate() {
    this.rate = RATES[(RATES.indexOf(this.rate) + 1) % RATES.length];
    try {
      localStorage.setItem('daily.rate', String(this.rate));
    } catch {}
    if (this.mode === 'audio') this.audio.playbackRate = this.rate;
    if (this.mode === 'voice' && this.playing) this.play(); // restart the paragraph at the new speed
    this.emit();
  }
  stop(quiet = false) {
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load?.();
    }
    if ('speechSynthesis' in window) {
      this._tok = (this._tok || 0) + 1;
      speechSynthesis.cancel();
    }
    this.reset();
    if (!quiet) forgetSpot(); // closing the player means done for now
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
    if (!quiet) this.emit();
  }

  /** Seconds left from the start of `tab`, if the recording's marks are known. */
  progress() {
    if (this.mode !== 'audio' || !this.audio) return null;
    return { t: this.audio.currentTime, d: this.duration || this.audio.duration || 0 };
  }

  /* ---------- lock screen and headset controls ---------- */
  updateSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!this.active || this.mode !== 'audio') {
      ms.metadata = null;
      return;
    }
    const p = this.part;
    if (p && this._metaFor !== `${this.date}/${this.idx}`) {
      this._metaFor = `${this.date}/${this.idx}`;
      ms.metadata = new MediaMetadata({
        title: p.label,
        artist: `Daily · ${tabName(p.tab)}`,
        album: 'Daily',
        artwork: [
          { src: './icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
    }
    ms.playbackState = this.playing ? 'playing' : 'paused';
    if (!this._handlers) {
      this._handlers = true;
      const set = (a, f) => {
        try {
          ms.setActionHandler(a, f);
        } catch {}
      };
      set('play', () => this.play());
      set('pause', () => this.pause());
      set('stop', () => this.stop());
      set('nexttrack', () => this.next());
      set('previoustrack', () => this.prev());
      set('seekforward', (d) => this.seekBy(d?.seekOffset || 15));
      set('seekbackward', (d) => this.seekBy(-(d?.seekOffset || 15)));
      set('seekto', (d) => {
        if (d?.seekTime != null) this.seekTo(d.seekTime);
      });
    }
    const pr = this.progress();
    if (pr?.d && ms.setPositionState) {
      try {
        ms.setPositionState({ duration: pr.d, playbackRate: this.rate, position: Math.min(pr.t, pr.d) });
      } catch {}
    }
  }
}


/** The recording's cue sounds, for the phone's voice: two soft notes for a new section, one for a story. */
let audioCtx = null;
function chime(kind) {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const notes = kind === 'section' ? [[0, 659.25], [0.16, 880]] : [[0, 783.99]];
    const level = kind === 'section' ? 0.16 : 0.09;
    const t0 = audioCtx.currentTime + 0.02;
    for (const [at, f] of notes) {
      for (const [mult, amp] of [[1, 1], [2, 0.18], [3, 0.06]]) {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.frequency.value = f * mult;
        g.gain.setValueAtTime(0, t0 + at);
        g.gain.linearRampToValueAtTime(level * amp, t0 + at + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.9);
        o.connect(g).connect(audioCtx.destination);
        o.start(t0 + at);
        o.stop(t0 + at + 0.95);
      }
    }
  } catch {}
}
