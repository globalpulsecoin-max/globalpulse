"""AI news-reader voice for the Reels (Kokoro, open-source, Apache-2.0; runs offline).
Usage: python3 scripts/tts.py job.json out_dir
job.json: {"voice": "af_heart", "speed": 1.05, "segments": [{"text": "...", "min": 2.6, "lead": 0.5}, ...]}
Writes out_dir/voice.wav (one track, each segment placed at the start of its scene) and out_dir/durs.json
(each scene's length = max(min, lead + speech + 0.6) so a slide stays up while it is read)."""
import json, os, re, sys
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

MODEL_DIR = os.environ.get('KOKORO_DIR', os.path.expanduser('~/.cache/kokoro'))
job = json.load(open(sys.argv[1])); out = sys.argv[2]
voice = job.get('voice', 'af_heart'); speed = float(job.get('speed', 1.05))
lang = 'en-gb' if voice[:1] == 'b' else 'en-us'

def clean(t):
    t = t.replace('₹', 'rupees ').replace('Rs.', 'rupees').replace('Rs ', 'rupees ')
    t = re.sub(r'(\d)%', r'\1 percent', t).replace('&', ' and ').replace('…', '.')
    t = re.sub(r'\bvs\.?\b', 'versus', t, flags=re.I)
    return re.sub(r'\s+', ' ', t).strip()

k = Kokoro(os.path.join(MODEL_DIR, 'kokoro-v1.0.onnx'), os.path.join(MODEL_DIR, 'voices-v1.0.bin'))
clips, durs, sr = [], [], 24000
for seg in job['segments']:
    s, sr = k.create(clean(seg['text']), voice=voice, speed=speed, lang=lang)
    lead = float(seg.get('lead', 0.5))
    durs.append(round(max(float(seg.get('min', 2.0)), lead + len(s) / sr + 0.6), 3))
    clips.append((lead, s))
track = np.zeros(int(sum(durs) * sr) + sr, dtype=np.float32); pos = 0.0
for (lead, s), d in zip(clips, durs):
    i = int((pos + lead) * sr); track[i:i + len(s)] += s; pos += d
peak = float(np.max(np.abs(track))) or 1.0
sf.write(os.path.join(out, 'voice.wav'), (track / peak * 0.9).astype(np.float32), sr)
json.dump(durs, open(os.path.join(out, 'durs.json'), 'w'))
print('voice:', voice, 'scenes:', durs)
