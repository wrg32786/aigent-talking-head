# Recipe schema (version 1)

One self-contained JSON file per reel: `library/recipes/<account>/<shortcode>.json`. Everything a retriever or an editor needs is in the file; nothing points at other files. Validate with `validate()` in `kit/library/schema.mjs` (the test `tests/library-recipes.test.mjs` runs it on every file).

Top level keys, all required unless marked optional:

- `schema`: 1
- `id`: `<account>/<shortcode>`
- `source`: `{account, shortcode, url, views|null, likes|null, date|null, caption, outlier_score|null, account_median_views|null}`
- `video`: `{duration_s, width, height, fps}`
- `summary`: two plain-English sentences: what the edit feels like and why it works
- `topics`: list of tags (e.g. "talking head", "gear review", "advice") for retrieval
- `pacing`: `{cuts, cuts_per_sec, avg_shot_s, longest_hold_s, text_beats_per_10s, notes}`
- `text_roles`: list of `{role (hero|support|caption|label|cta|card), font_class, weight, style (upright|italic|script), case, color_hex, size_pct_of_frame_height, placement, entrance, exit, hold_s}`
- `font_pairs`: list of `{display, partner, display_role, partner_role, closest_free_fonts: [..], why_it_works}`
- `effects_by_word_kind`: map from kind of word (`hero noun`, `cancelled word`, `number`, `product name`, `filler`, `cta`, `name`, ...) to `{effect, notes}`
- `placement`: `{vs_face, layer (front|behind|mixed), safe_areas, avoid}`
- `captions`: `{style, position, color_hex, lines, words_on_screen, edge, words_all_shown (bool)}`
- `outlines`: `{used (bool), where}`
- `palette`: list of `{role, hex}`
- `effect_inventory`: every-frame list of `{t0, t1, kind (text|transition|camera|broll|card|flash|clone|grade), what, detail}`
- `transitions`: list of `{t, type}`
- `confidence`: `{level (measured|read-by-eye|estimated), method, caveats}`
- `frames` (optional): list of small jpg paths relative to the recipe, max 6
- `motion_timeline` (optional): list of rows, one per piece of text per move, `{id, element, role (hero|support|caption), property ('ink'), trigger (in|out), from, to, start_ms, duration_ms|null, easing|null, overshoot_pct|null, stagger_ms|null, source (easing_fit|frames_log|read_by_eye), box_pct, color_hex, place, size}`. `easing_fit` rows need `duration_ms` and `easing`. A "?" anywhere is invalid. Written by `kit/motion-match/timeline.mjs` in aigent-talking-head (`npm run motion-match -- timeline`); `text_roles[].entrance` stays the short sentence.
