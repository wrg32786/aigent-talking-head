#!/usr/bin/env python3
"""Measure one reel for the trained eye: face track (kit/facezone.py, YuNet), spoken words (faster-whisper small.en),
cuts (from the dense sheets' events.json), and cut-to-word alignment. Then frame sheets for the vision read:
hook (0..1.5 s every 0.25 s), key moments (cuts, mid points), and the last 3 s. Each frame has its time, a 10% grid,
and the face zone drawn in cyan, so sizes and head placement can be read off the pixels.
  python measure.py <account> <shortcode> <outdir>"""
import json, os, subprocess, sys
import cv2, numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # the repo
REELS = os.environ.get('REELS_DIR', 'reels')  # <REELS>/<account>/<shortcode>.mp4 and <REELS>/sheets_dense/<shortcode>/events.json
acct, sc, out = sys.argv[1], sys.argv[2], sys.argv[3]
R = REELS; acct_dir = '_seed-david-garcia' if acct == 'seed-david-garcia' else acct
mp4 = f'{R}/{acct_dir}/{sc}.mp4'; os.makedirs(out, exist_ok=True)
KIT = os.path.join(ROOT, 'kit')
fz = f'{out}/facezone.json'
if not os.path.exists(fz): subprocess.run([sys.executable, f'{KIT}/facezone.py', mp4, fz, '--fps', '4'], check=True, capture_output=True)
face = json.load(open(fz))
wj = f'{out}/words.json'
if not os.path.exists(wj):
    from faster_whisper import WhisperModel
    m = WhisperModel('small.en', device='cpu', compute_type='float32', cpu_threads=3)
    segs, _ = m.transcribe(mp4, word_timestamps=True, vad_filter=False, condition_on_previous_text=False, language='en', beam_size=5, temperature=0.0)
    words = [{'w': w.word.strip(), 's': round(w.start, 2), 'e': round(w.end, 2)} for s in segs for w in (s.words or [])]
    json.dump(words, open(wj, 'w'))
words = json.load(open(wj))
ev = json.load(open(f'{R}/sheets_dense/{sc}/events.json'))
cap = cv2.VideoCapture(mp4); fps = cap.get(cv2.CAP_PROP_FPS) or 30; n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)); W, H = int(cap.get(3)), int(cap.get(4))
dur = n / fps
cuts = [c for c in ev.get('cuts', []) if c > 0.2 and c < dur - 0.1]
# cut vs words: inside a word, at a boundary (<=0.08 s), or in a pause
def where(t):
    for w in words:
        if w['s'] + 0.08 < t < w['e'] - 0.08: return 'mid-word', w['w']
    near = min(words, key=lambda w: min(abs(w['s'] - t), abs(w['e'] - t))) if words else None
    if near and min(abs(near['s'] - t), abs(near['e'] - t)) <= 0.08: return 'on-boundary', near['w']
    return 'in-pause', near['w'] if near else ''
cutmap = [{'t': round(c, 2), 'at': where(c)[0], 'word': where(c)[1]} for c in cuts]
zones = face.get('zones', []); zf = face.get('fps', 4); sx, sy = W / face.get('size', [1080, 1920])[0], H / face.get('size', [1080, 1920])[1]
def zone(t):
    i = int(round(t * zf)); z = zones[i] if 0 <= i < len(zones) else None
    return None if z is None else [z[0] * sx, z[1] * sy, z[2] * sx, z[3] * sy, z[4] * sy]
fz_ok = [z for z in zones if z]
face_stats = None
if fz_ok:
    a = np.array(fz_ok, float); fw = 1080.0; fh = 1920.0
    face_stats = {'present_share': round(len(fz_ok) / max(1, len(zones)), 2), 'x_center': round(float(np.median((a[:, 0] + a[:, 2]) / 2 / fw)), 3),
                  'crown_y': round(float(np.median(a[:, 4] / fh)), 3), 'chin_y': round(float(np.median(a[:, 3] / fh)), 3), 'width_share': round(float(np.median((a[:, 2] - a[:, 0]) / fw)), 3)}
def frame(t):
    cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000); ok, f = cap.read()
    if not ok: return None
    f = cv2.resize(f, (360, 640)); s = 360 / W
    for k in range(1, 10):
        x, y = int(k * 36), int(k * 64)
        cv2.line(f, (x, 0), (x, 8), (255, 255, 255), 1); cv2.line(f, (0, y), (8, y), (255, 255, 255), 1)
        cv2.putText(f, str(k * 10), (10, y + 4), cv2.FONT_HERSHEY_PLAIN, 0.8, (255, 255, 255), 1)
    z = zone(t)
    if z: sy2 = 640 / H; cv2.rectangle(f, (int(z[0] * s), int(z[4] * sy2)), (int(z[2] * s), int(z[3] * sy2)), (255, 255, 0), 1)
    cv2.rectangle(f, (0, 618), (110, 640), (0, 0, 0), -1); cv2.putText(f, f'{t:.2f}s', (4, 635), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 1)
    return f
def sheet(ts, name, cols=4):
    fr = [x for x in (frame(t) for t in ts) if x is not None]
    while len(fr) % cols: fr.append(np.zeros_like(fr[0]))
    rows = [np.hstack(fr[i:i + cols]) for i in range(0, len(fr), cols)]
    cv2.imwrite(f'{out}/{name}.jpg', np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 82]); return [round(t, 2) for t in ts]
hook_t = sheet([i * 0.25 for i in range(7)] + [1.75], 'hook')
key = sorted(set([round(c + 0.3, 2) for c in cuts][:8] + [round(dur * k / 9, 2) for k in range(1, 9)]))
key = [t for t in key if 1.6 < t < dur - 3][:12]
key_t = sheet(key, 'key')
end_t = sheet([max(0, dur - 3 + i * 0.75) for i in range(4)], 'end')
wps = len(words) / max(1, (words[-1]['e'] - words[0]['s'])) if words else 0
json.dump({'id': f'{acct}/{sc}', 'duration_s': round(dur, 2), 'size': [W, H], 'face': face_stats, 'words_per_s': round(wps, 2),
           'first_word_s': words[0]['s'] if words else None, 'words': words, 'cuts': cutmap,
           'cut_alignment': {k: sum(1 for c in cutmap if c['at'] == k) for k in ('mid-word', 'on-boundary', 'in-pause')},
           'sheets': {'hook': hook_t, 'key': key_t, 'end': end_t}}, open(f'{out}/measure.json', 'w'), indent=1)
print('ok', sc, len(words), len(cuts))
