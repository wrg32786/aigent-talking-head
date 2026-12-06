"""raw vision read + measurements + measured font match -> library/eye/<account>/<shortcode>.json"""
import json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # the repo
REELS = os.environ.get('REELS_DIR', 'reels')  # <REELS>/<account>/<shortcode>.mp4 and <REELS>/sheets_dense/<shortcode>/events.json
acct, sc = sys.argv[1], sys.argv[2]; o = f'out/{acct}/{sc}'
raw = json.load(open(f'{o}/eye.raw.json')); m = json.load(open(f'{o}/measure.json'))
r = json.load(open(f'{ROOT}/library/recipes/{acct}/{sc}.json'))
P = {p['id'] for p in json.load(open(os.path.join(ROOT, 'library', 'eye', 'principles.json')))['principles']}
fm = []
try: fm = json.load(open(f'{o}/fontmatch.json'))
except Exception: pass
matched = {}
for x in fm if isinstance(fm, list) else []:
    b = x.get('best') or {}
    if b.get('font') and x.get('role') not in matched: matched[x['role']] = {'face': b['font'], 'family': b.get('family'), 'score': b.get('score'), 'match': x.get('match'), 'next': [n['font'] for n in (x.get('next') or [])[:3]]}
dur = m['duration_s']
sheets = m['sheets']; frames = sorted(set(sheets['hook'] + sheets['key'] + sheets['end']))
e = {'schema': 1, 'id': f'{acct}/{sc}', 'source': {'url': r['source']['url'], 'account': r['source']['account']},
     'built': {'from': 'frames', 'frames': frames, 'by': 'gpt-6.2-astra read of gridded frame sheets with the measured face zone; head, words and cuts measured by script (kit/facezone.py, faster-whisper); fonts measured by kit/title_fonts.py', 'date': '2026-12-06'},
     'measured': {'duration_s': dur, 'head': m['face'], 'words_per_s': m['words_per_s'], 'first_word_s': m['first_word_s'],
                  'cuts_per_10s': round(len(m['cuts']) / dur * 10, 2), 'cut_alignment': m['cut_alignment'], 'cuts': m['cuts'][:40]}}
for k in ('titles', 'fonts', 'placement', 'palette', 'edit', 'motion', 'hook', 'close', 'why', 'avoid', 'targets'): e[k] = raw.get(k)
e['fonts'] = {**(e['fonts'] or {}), 'matched': matched}
e['why'] = [w for w in (e['why'] or []) if w.get('principle') in P]
s = json.dumps(e, indent=2, ensure_ascii=False).replace('\u2014', ', ').replace('\u2013', '-')
os.makedirs(f'{ROOT}/library/eye/{acct}', exist_ok=True)
open(f'{ROOT}/library/eye/{acct}/{sc}.json', 'w').write(s + '\n')
print(sc, len(e['why']), 'why', len(e['titles'] or []), 'titles', 'fonts', list(matched))
