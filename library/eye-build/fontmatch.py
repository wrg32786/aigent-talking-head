"""Measured font match for an eye entry: cut each title the vision read found out of the full frame and run kit/title_fonts.py on it."""
import json, os, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # the repo
REELS = os.environ.get('REELS_DIR', 'reels')  # <REELS>/<account>/<shortcode>.mp4 and <REELS>/sheets_dense/<shortcode>/events.json
acct, sc = sys.argv[1], sys.argv[2]; o = f'out/{acct}/{sc}'
raw = json.load(open(f'{o}/eye.raw.json'))
mp4 = f"{REELS}/{'_seed-david-garcia' if acct == 'seed-david-garcia' else acct}/{sc}.mp4"
items = []
for i, t in enumerate(raw.get('titles', [])):
    if t.get('role') not in ('hero', 'accent', 'sub', 'cta', 'small') or not t.get('box'): continue
    img = f'{o}/fm-{i}.png'
    if not os.path.exists(img): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(t['t']), '-i', mp4, '-frames:v', '1', img], check=True)
    x, y, w, h = t['box']; pad = 0.015
    items.append({'image': os.path.abspath(img), 'box': [max(0, x - pad), max(0, y - pad), min(1, w + 2 * pad), min(1, h + 2 * pad)], 'text': t['text'].replace('\n', ' '), 'fill': t.get('fill'), 'role': {'cta': 'small'}.get(t['role'], t['role'])})
json.dump(items, open(f'{o}/fm-items.json', 'w'))
r = subprocess.run([sys.executable, os.path.join(ROOT, 'kit', 'title_fonts.py'), '--json', f'{o}/fm-items.json'], capture_output=True, text=True)
out = r.stdout if r.returncode == 0 else None
if out is None:  # one bad crop fails the whole run: match the items one at a time and keep the ones that work
    got = []
    for k, it in enumerate(items):
        json.dump([it], open(f'{o}/fm-one.json', 'w'))
        q = subprocess.run([sys.executable, os.path.join(ROOT, 'kit', 'title_fonts.py'), '--json', f'{o}/fm-one.json'], capture_output=True, text=True)
        if q.returncode == 0:
            try: got += json.loads(q.stdout)
            except Exception: pass
    out = json.dumps(got)
open(f'{o}/fontmatch.json', 'w').write(out)
print(sc, 'ok' if r.returncode == 0 else 'one by one: %d roles' % len(json.loads(out)))
