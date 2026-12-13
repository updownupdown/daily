#!/usr/bin/env python3
"""Makes Daily's read-aloud audio (run by .github/workflows/audio.yml).

Usage: python scripts/tts.py <model dir> <audio dir> <script.json>...

Each script comes from scripts/audio-plan.mjs. For each, writes <audio dir>/DATE.ogg (Opus,
about 30 kbps, mono) and <audio dir>/DATE.json with the time each part starts, so the app can
show what's being read and skip between parts.
"""
import json, os, re, sys, time
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

PAUSE = {'seg': 0.4, 'tight': 0.14, 'head': 0.55, 'part': 0.9, 'tab': 1.4}  # keep in step with PAUSE in app/speech.js

# How each kind of line is read: a heading a little slower, where a story is from and words in
# brackets a little quieter and quicker. Gain is relative to plain text before the final level.
STYLE = {'': (1.0, 1.0), 'head': (0.94, 1.0), 'src': (1.05, 0.72), 'aside': (1.05, 0.8)}

def tone(sr, notes, level):
    """A soft bell: each note is (start s, freq Hz). Sine plus a quiet octave, quick attack, gentle decay."""
    length = max(t for t, _ in notes) + 0.75
    n = int(sr * length)
    out = np.zeros(n, dtype=np.float32)
    for start, f in notes:
        i0 = int(sr * start)
        t = np.arange(n - i0) / sr
        env = np.minimum(t / 0.012, 1.0) * np.exp(-t / 0.22)
        wave = np.sin(2 * np.pi * f * t) + 0.18 * np.sin(2 * np.pi * 2 * f * t) + 0.06 * np.sin(2 * np.pi * 3 * f * t)
        out[i0:] += (wave * env).astype(np.float32)
    fade = int(sr * 0.05)
    out[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
    return out / (np.max(np.abs(out)) or 1) * level

def speak(k, text, sounds, **kw):
    """Reads text aloud, putting in the exact sounds from SOUNDS in app/speech.js where they appear."""
    if sounds:
        pat = re.compile(r'(?<![\w-])(' + '|'.join(re.escape(w) for w in sorted(sounds, key=len, reverse=True)) + r')(?![\w-])')
        if pat.search(text):
            out = []
            for i, piece in enumerate(pat.split(text)):
                if i % 2:
                    out.append(sounds[piece])
                elif piece.strip():
                    out.append(k.tokenizer.phonemize(piece, kw['lang']).strip())
            return k.create(' '.join(out), is_phonemes=True, **kw)
    return k.create(text, **kw)

def seg_text(seg):
    return (seg, '', False) if isinstance(seg, str) else (seg['t'], seg.get('s', ''), bool(seg.get('tight')))

def main():
    model_dir, audio_dir, scripts = sys.argv[1], sys.argv[2], sys.argv[3:]
    if not scripts:
        print('Nothing to make.')
        return
    first = json.load(open(scripts[0]))
    k = Kokoro(os.path.join(model_dir, first['model'] + '.onnx'), os.path.join(model_dir, 'voices-v1.0.bin'))
    os.makedirs(audio_dir, exist_ok=True)
    for path in scripts:
        s = json.load(open(path))
        t0 = time.time()
        sr = 24000
        chunks, marks, pos, prev_tab = [], [], 0, None

        def silence(sec):
            nonlocal pos
            n = int(sr * sec)
            chunks.append(np.zeros(n, dtype=np.float32))
            pos += n

        # Two-note chime before a new section, one soft note before each news story. Their levels
        # are final (peak about -14 and -19 dB); only the voice is levelled, so they stay below it.
        cue_sounds = {'section': tone(sr, [(0, 659.25), (0.16, 880.0)], 0.2), 'item': tone(sr, [(0, 783.99)], 0.11)}
        cue_at = []  # (sample position, sound)

        def add(a):
            nonlocal pos
            chunks.append(a)
            pos += len(a)

        for i, part in enumerate(s['parts']):
            if i:
                silence(PAUSE['tab'] if part['tab'] != prev_tab else PAUSE['part'])
            marks.append({'t': round(pos / sr, 2), 'tab': part['tab'], 'label': part['label']})
            cue = part.get('cue')
            if cue in cue_sounds:
                cue_at.append((pos, cue_sounds[cue]))
                silence(len(cue_sounds[cue]) / sr + 0.15)
            prev_style = None
            for j, seg in enumerate(part['segs']):
                text, style, tight = seg_text(seg)
                if j:
                    silence(PAUSE['tight'] if tight else PAUSE['head'] if prev_style == 'head' else PAUSE['seg'])
                speed, gain = STYLE.get(style, STYLE[''])
                a, sr = speak(k, text, s.get('sounds') or {}, voice=s['voice'], speed=s['speed'] * speed, lang=s['lang'])
                add(a.astype(np.float32) * gain)
                prev_style = style
            prev_tab = part['tab']
        silence(0.6)
        audio = np.concatenate(chunks)
        peak = float(np.max(np.abs(audio))) or 1.0
        audio = audio * (0.89 / peak)
        for at, snd in cue_at:
            audio[at:at + len(snd)] += snd
        date = s['date']
        tmp = os.path.join(audio_dir, f'.{date}.ogg')
        sf.write(tmp, audio, sr, format='OGG', subtype='OPUS', compression_level=0.9)
        os.replace(tmp, os.path.join(audio_dir, f'{date}.ogg'))
        dur = round(len(audio) / sr, 2)
        meta = {'date': date, 'hash': s['hash'], 'speech': s.get('speech', 1), 'voice': s['voice'], 'model': s['model'], 'duration': dur,
                'bytes': os.path.getsize(os.path.join(audio_dir, f'{date}.ogg')), 'marks': marks}
        with open(os.path.join(audio_dir, f'{date}.json'), 'w') as f:
            json.dump(meta, f)
        print(f'{date}: {dur / 60:.1f} min of audio, {meta["bytes"] / 1e6:.1f} MB, made in {time.time() - t0:.0f} s')

if __name__ == '__main__':
    main()
