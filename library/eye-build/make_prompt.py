import json, sys
import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # the repo
REELS = os.environ.get('REELS_DIR', 'reels')  # <REELS>/<account>/<shortcode>.mp4 and <REELS>/sheets_dense/<shortcode>/events.json
acct, sc = sys.argv[1], sys.argv[2]
d = f'out/{acct}/{sc}'; m = json.load(open(f'{d}/measure.json'))
r = json.load(open(f'{ROOT}/library/recipes/{acct}/{sc}.json'))
P = json.load(open(os.path.join(ROOT, 'library', 'eye', 'principles.json')))['principles']
faces = json.load(open(os.path.join(ROOT, 'kit', 'fonts', 'faces.json')))['faces']
words = m['words']
def span(a, b): return ' '.join(f"{w['w']}@{w['s']}" for w in words if a <= w['s'] < b)
dur = m['duration_s']
prompt = f"""You are a senior short-form video designer building a "trained eye" entry: a breakdown of one great creator reel and WHY each choice works. Everything you claim must come from the three attached frame sheets or the measurements below. Cite the time of the frame you read it from (for example "@1.25s"). If you cannot see something, say "not visible" instead of guessing.

The sheets (each frame is 360x640, scaled from the reel; tick marks and numbers on the left edge are 10% steps of the frame height, ticks on the top edge are 10% steps of the width; the thin cyan box is the measured face zone, eyebrows to chin; the time is bottom left):
  image 1 hook.jpg: frames at {m['sheets']['hook']} s (the first 1.75 s)
  image 2 key.jpg: frames at {m['sheets']['key']} s
  image 3 end.jpg: frames at {m['sheets']['end']} s (the last 3 s)

Reel: {r['id']} by @{r['source']['account']}, {r['source']['url']}, {dur} s.
Study notes we already have (from an earlier frame read, use them as hints, the frames win): {r['summary']}
Measured (scripts, not guesses):
  head: {json.dumps(m['face'])}  (fractions of the frame: x_center, crown_y the top of the head, chin_y, width_share; present_share = share of frames with a face)
  speech: {m['words_per_s']} words per second, first word at {m['first_word_s']} s
  cuts (hard cuts found by frame difference, with where they land in the speech): {json.dumps(m['cuts'])}
  words said in the first 3 s: {span(0, 3)}
  words said in the last 4 s: {span(dur - 4, dur + 1)}
  whole transcript: {' '.join(w['w'] for w in words)[:1800]}

Our font set (id: family, kind): {'; '.join(f"{k}: {v['family']}, {v.get('kind','')}" for k, v in faces.items())}

The design principles you must tie every "why" to (id: name):
{chr(10).join(f"  {p['id']}: {p['name']}" for p in P)}

Output ONLY one JSON object, no prose, no code fence, no em dashes anywhere, plain words a designer would say. Keys:
{{
 "titles": [ up to 8 text moments you can see, each {{"t": frame time, "text": "the words", "role": "hero|accent|sub|caption|small|cta|label", "box": [x, y, w, h] as fractions of the frame read off the ticks (tight around the letters), "cap_height_share": letter height (capitals) as a fraction of frame height, "fill": "#hex", "font_look": "e.g. heavy condensed grotesque caps", "best_face": one id from our font set, "vs_head": "behind|in-front|beside|above|below|no-head"}} ],
 "fonts": {{"pair": ["face id", "face id"], "pairing": "one sentence: why these two work together", "case": "...", "weights": "..."}},
 "placement": {{"title_zone": [y0, y1] fractions where titles usually sit, "vs_head": "behind|in-front|above|beside|mixed|no-head", "captions_zone": [y0, y1] or null, "note": "one sentence"}},
 "palette": [ 3 to 6 {{"hex": "#rrggbb", "role": "title fill|accent|caption|background|grade"}} ],
 "edit": {{"cut_rule": "one sentence: where cuts land against the words and why", "text_sync": "one sentence: when a word appears against when it is said, with an example and its times", "pace": "calm|medium|fast"}},
 "motion": {{"effects": [ {{"name": "plain name", "count": n, "when": "on which kind of word or moment"}} ], "sparing": "one sentence: how few effects, and what is left plain", "easing": "one sentence: how things move in and out (snap, ease out, overshoot, none), with frame times"}},
 "hook": {{"first_1_5s": "what is seen and said in the first 1.5 s", "structure": "question|bold claim|number|pattern interrupt|promise|story open|other", "first_text_s": time the first word appears on screen, "why_it_stops_the_scroll": "one sentence"}},
 "close": {{"ask": "the closing ask in their words, or none", "type": "follow|comment|link|save|share|buy|none", "how_shown": "spoken, on screen, both"}},
 "why": [ 6 to 9 items {{"choice": "the concrete choice, with numbers or times", "principle": "one principle id from the list", "note": "one sentence: why it works, in the principle's terms"}} ],
 "avoid": [ 2 to 4 short things this style never does (seen by their absence), e.g. "no outlines on titles" ],
 "targets": {{"title_cap_height_share": typical hero letter height as a fraction of frame height, "title_vs_head": "behind|in-front|above|beside|mixed|no-head", "title_zone": [y0, y1], "max_title_colors": n, "effects_per_10s": n, "first_text_s": n, "caption_cap_height_share": n or null}}
}}"""
open(f'{d}/prompt.txt', 'w').write(prompt)
print(len(prompt))
