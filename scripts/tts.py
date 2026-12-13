#!/usr/bin/env python3
"""Makes Daily's read-aloud audio (run by .github/workflows/audio.yml).

Usage: python scripts/tts.py <model dir> <audio dir> <script.json>...

Each script comes from scripts/audio-plan.mjs. For each, writes <audio dir>/DATE.ogg (Opus,
about 30 kbps, mono) and <audio dir>/DATE.json with the time each part starts, so the app can
show what's being read and skip between parts.
"""
import json, os, sys, time
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

PAUSE = {'seg': 0.4, 'part': 0.9, 'tab': 1.4}  # keep in step with PAUSE in app/speech.js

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

        for i, part in enumerate(s['parts']):
            if i:
                silence(PAUSE['tab'] if part['tab'] != prev_tab else PAUSE['part'])
            marks.append({'t': round(pos / sr, 2), 'tab': part['tab'], 'label': part['label']})
            for j, seg in enumerate(part['segs']):
                if j:
                    silence(PAUSE['seg'])
                a, sr = k.create(seg, voice=s['voice'], speed=s['speed'], lang=s['lang'])
                a = a.astype(np.float32)
                chunks.append(a)
                pos += len(a)
            prev_tab = part['tab']
        silence(0.6)
        audio = np.concatenate(chunks)
        peak = float(np.max(np.abs(audio))) or 1.0
        audio = audio * (0.89 / peak)
        date = s['date']
        tmp = os.path.join(audio_dir, f'.{date}.ogg')
        sf.write(tmp, audio, sr, format='OGG', subtype='OPUS', compression_level=0.9)
        os.replace(tmp, os.path.join(audio_dir, f'{date}.ogg'))
        dur = round(len(audio) / sr, 2)
        meta = {'date': date, 'hash': s['hash'], 'voice': s['voice'], 'model': s['model'], 'duration': dur,
                'bytes': os.path.getsize(os.path.join(audio_dir, f'{date}.ogg')), 'marks': marks}
        with open(os.path.join(audio_dir, f'{date}.json'), 'w') as f:
            json.dump(meta, f)
        print(f'{date}: {dur / 60:.1f} min of audio, {meta["bytes"] / 1e6:.1f} MB, made in {time.time() - t0:.0f} s')

if __name__ == '__main__':
    main()
