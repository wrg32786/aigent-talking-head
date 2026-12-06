# Reel.md

A Reel.md is the recipe for one talking-head reel, written in plain Markdown. People can read it, agents can write it, and `kit/reelmd.cjs` compiles it into the `cut.json` and caption settings the pipeline renders. Any finished reel can be exported back to a Reel.md, so a style you like can be shared, versioned and remade with someone else's clip.

```
npm run reelmd -- check examples/recipes/aigent-default.Reel.md     # parse, validate, print a summary
npm run reel -- --recipe examples/recipes/aigent-default.Reel.md --clip inbox/my-clip.mp4
npm run reelmd -- export <job>  --out my-style.Reel.md               # a finished job back to a recipe
npm run reelmd -- compile my-style.Reel.md --out build/              # recipe.cut.json + recipe.captions.json
npm run reelmd -- package my-style.Reel.md out/my-style              # a full VIDEO.md package
npm run teardown -- reference.mp4                                    # a reference reel to a Reel.md (docs/teardown.md)
```

## VIDEO.md compatible

Reel.md is a profile of [VIDEO.md](https://videomd.github.io/videomd/), the open format for describing a video layer by layer (spec and reference validator at [videomd/videomd](https://github.com/videomd/videomd), Apache-2.0). It does not compete with it:

- The front matter is a VIDEO.md card: `videomd: 1`, `name`, `description`, `source` (`file`, `duration`), `shots`, `lang`. Reel.md adds `x-reel: 1`. VIDEO.md readers ignore fields they do not know.
- The shot list is a fenced `videomd-timeline` block with VIDEO.md's line syntax: `#NN start-end | key value | key value`. Reel.md adds its own keys on the same lines.
- `npm run reelmd -- package` writes a full VIDEO.md package (`VIDEO.md`, `video/timeline.md`, `video/shots/NN.md`) that passes the `videomd` validator.
- A teardown made with rea-video is a VIDEO.md package, and `kit/videomd2reel.cjs` turns it into a Reel.md.

A Reel.md is one file because a recipe should be easy to paste into a chat. The full package form is there for tools that read VIDEO.md.

## A small example

````markdown
---
videomd: 1
name: my-style
description: Kinetic captions, one slam title behind the head, warm then teal.
source:
  file: inbox/my-clip.mp4
  duration: 20
shots: 3
lang: en
x-reel: 1
---

# My style

## Brand kit
- preset: aigent
- colors: #0b0f14, #22d3ee
- fonts: druk

## Music
- bed: rise-with-the-beat
- beat-sync: on

## Style
- captions: kinetic
- title-layer: front
- finish: grain

## Shots

```videomd-timeline
#01 0-4 | story hook | finish warm
#02 4-12 | story proof | punch big
#03 12-20 | story payoff | finish teal,vignette
```

## Titles

```reel-titles
#01 0.3-1.8 | entrance slam | layer behind | text Stop scrolling
#02 12.2-14 | entrance pop-zoom | text Do this
```
````

## Fields

Every section is optional except the card. Anything left out falls back to the preset, then to the built-in default.

**Brand kit** (`## Brand kit`)

| Key | Values | Maps to |
|---|---|---|
| preset | a name from `npm run preset -- --list`, `auto`, or `none` (`magazine` turns on every editing principle, see [guide.md](guide.md#editing-principles-built-in)) | the base style the rest of the recipe changes |
| theme | `aigent`, `neutral`, or `kit/themes/<name>.js` | `--theme` |
| colors | hex list | kept with the recipe for the brand kit and teardowns; the render uses the theme's colours |
| fonts | a pairing from `kit/fonts/pairings.json`, or a comma list to cycle | `--fonts` |
| logo | a file path next to the recipe, or `none` | `--logo` |

**Music** (`## Music`)

| Key | Values | Maps to |
|---|---|---|
| bed | a library name (`npm run music`), a file next to the recipe, `auto` (a library bed picked by energy), or `none` | `--bed` |
| energy | `low`, `mid`, `high` or `auto` (auto reads how fast you talk: 3.2 words a second or more is high, 2.3 or less is low) | `--music-energy`, picks a library bed tagged with that energy (`beds.json` `energy`) when the recipe names no bed or `bed: auto` |
| bed-start | seconds into the track | `--bed-start` |
| bed-volume | 0 to 1 (default 0.16) | `cut.json` `bedVol` |
| beat-sync | `on` or `off` | `--beat-sync` / `--no-beat-sync` |
| bpm | number | the reference tempo, written by teardowns for picking a bed; not used by the render |

**Style** (`## Style`)

| Key | Values | Maps to |
|---|---|---|
| look | `kinetic`, `oneword`, `muse`, `classic`, `one-word` | `--look` |
| captions | `kinetic`, `oneword`, `pill`, `hormozi`, `karaoke`, `classic`, `one-word` | `--style` |
| running-captions | `off` | no running captions are drawn: the phrase titles carry the words. A teardown writes it when the reference has phrase titles and no captions |
| caption-position | `top`, `middle`, `bottom` | `--caption-position`, the captions' band |
| caption-color | `#rrggbb` | `--caption-color`, the caption word colour (the one-word word, classic and pill text, the hormozi highlight) |
| caption-outline | `none`, `thin`, `thick` (default none) | `--caption-outline`, a line round the letters of captions. Even a thick one is thin enough to keep the holes of the letters open |
| caption-shadow | `none`, `soft` (default soft) | `--caption-shadow`, the one-word caption's shadow |
| caption-case | `upper`, `lower`, `as-said` (default upper) | `--caption-case`, the one-word caption's letter case |
| caption-plate | `dark` (default), `light` | `--caption-plate`, the pill style's plate. Light is a small see-through grey plate with heavy white words |
| caption-words | `1` to `5`, `key`, `all` | `--caption-words`: a number is the most words on screen at once (pill captions); `key` shows only the key words of each kinetic caption line, `all` keeps every word (by default fast talk in kinetic captions shows its key words) |
| caption-at | `0.10` to `0.90` | `--caption-at`, the captions' middle line as a share of the frame's height (goes over caption-position, unless that names another band: top is above 0.36, bottom below 0.60) |
| caption-split-at | `0.10` to `0.90` | `--caption-split-at`, the same in split-screen shots, for the light plate |
| caption-layer | `front`, `behind`, `auto` (default auto: behind for top captions, front elsewhere) | `--caption-layer`. Behind draws captions under the person mask, like a behind title: any part over the head or hair is hidden, the rest stays fully visible. The mask runs over the caption spans, and top one-word captions are lifted so they sit on the highest point the head reaches (only the bottom of the letters tucks behind the hair). The legibility check measures only the visible part |
| panel-layer | `front`, `behind`, `auto` (default auto, which is behind) | `--panel-layer`, every screen card and b-roll panel in the reel (a card's own `layer` wins). Behind draws the panels on their own layer, then the top of your head over them: the person mask from the top of your hair down to about half a head width (above the eyes, `kit/headmask.py --crown`). A panel that reaches into the top of your head goes behind your hair; your face, chin, neck and body never cover a panel, so a card at chest or chin level stays fully in front. Where your hair never reaches a panel it looks the same as front. The mask runs over every card span |
| caption-entrance | `pop`, `unfurl`, `cascade`, `orbit`, `warp`, `crystallize`, `compute`, `levitate`, `undulate`, `typewriter` (default pop) | `--caption-entrance`, how kinetic hero words come in: pop springs the whole word; the others move letter by letter (unfurl opens each letter from its left edge, cascade drops them in, orbit swings them in on an arc, warp stretches and settles, crystallize gathers scattered blurred letters, compute decodes from random characters, levitate floats them up, undulate rides a wave that calms). A caption flip's own `entrance` wins |
| titles | `on` or `off` | `--no-titles` |
| title-layer | `front`, `behind`, `auto` | `--title-layer` |
| title-lockup | `two-line`, `one-line` | two-line draws the rest of the phrase small with the key word, in every caption style. A teardown sets it when the reference's titles are two lines |
| title-key-case, title-partner-case | `upper`, `lower`, `as-said` | the case of the key word and of the small partner line |
| title-key-color, title-partner-color | a `#rrggbb` colour, `accent` or `text` | their colours |
| title-outline | `none`, `thin` (default none) | a thin line round the letters of titles. A teardown writes `thin` only when the reference's frames show one |
| title-glow | `off`, `soft`, `strong` | a glow in the key word's colour on titles and kinetic key words |
| title-dim | `off`, or `0.05` to `0.8` | how much darker the picture goes while a title is up |
| title-effect | `type`, `slot-roll`, `count-up`, `stack-fade`, `decode`, `split-flap` | `--title-effect`, the effect of every title that names none |
| title-exit | `blow-up`, `polaroid`, `glitch-slice`, `dip-black` | `--title-exit`, how every title leaves. On a cut it is the transition there |
| title-entrance | a title entrance | the entrance of every title that names none (it may repeat). A teardown writes `blur-rise` when it could not read the entrance of an italic serif key word |
| caption-face | `display`, `partner` | one-word captions in the pairing's key face (default) or its partner face |
| finish | finish names, comma list, or `none` (on the whole reel) | `--finish` |
| finish-pool | finish names to vary across shots | the preset's `finishPool` |
| transition | a name from `kit/transitions.json` | segment `transition` |
| reframe | `on` (default) or `off` | with `--recut`: each shot is cropped to the reference's face size and eye line. `off` (or `--no-reframe`) keeps the punch by shot size |
| grade-match | `on` (default) or `off` | with `--recut`: your take's colour is matched to the reference per shot with a 3D LUT, skin kept. `off` (or `--no-grade-match`) leaves your colour as it is. The finish is separate and still applies |
| motion | `subtle`, `medium` (default) or `strong` | `--motion`: how big the camera moves in the shot list are drawn. Works on `--rebuild` too |
| punch | `on`, `off`, or a zoom such as `0.12` (12%) | `--no-punch`; a number sets `cut.json` `punch` (every other cut punches in by that much) |
| tighten | `off`, `on` (0.3) or the longest pause to keep in seconds | `--tighten` / `--no-tighten`: no dead air, a pause inside a line longer than this cuts to a jump (0.12 s of breath stays) |
| cards | `auto` or `off` | `--cards`: colour cards on short lines to land, chapter cards and the number-pop intro on a counted list |
| card-palette | card colours to use, in order: `olive`, `ivory`, `sage`, `clay`, `blush`, `forest`, `navy`, `cream`, `paper`, `blue`, `ink`, or `#rrggbb` | the preset's `cardPalette` (chapter cards alternate the first two) |
| title-places | places drafted titles take in turn: `left`, `right`, `above`, `chest`, `face`, `center` | the preset's `titlePlaces` |
| sfx-map | `on` or `off` | `cut.json` `sfxMap`: a whoosh on named transitions, a swipe on cards, a pop on titles, graphics and list numbers, typing under a typewriter title, a click on a big punch-in |
| sfx-cap | `off`, or `min gap / per 10 s`, for example `0.4/4` (default 0.25/6, on for every reel) | `cut.json` `sfxCap`, `--no-sfx-cap` |
| glitch | `on` or `off` | `off` drops the glitch shake on every seam (the magazine preset) |
| effects | effect ids for the optional `npm run fx` pass | the preset's `effectsFavourites` |

**Shots** (fenced `videomd-timeline`, optional): one line per shot, in order, times in seconds on the reel clock. Leave the block out and every segment keeps the default finish, punch and transition; `shots:` in the card then only describes the reference (the check warns, it does not fail).

| Key | Values | Maps to |
|---|---|---|
| story | free text (hook, beat, payoff, ...) | a note for people and agents |
| finish | finish names, comma list | that segment's `finish` |
| punch | `big` | that segment's `bigPunch` |
| transition | a transition name | the transition into that segment |
| src, in, out | a file and its in and out points | full segments (see below) |
| framing | the reference's shot size: `close-up`, `extreme close-up`, `medium close-up`, `medium shot`, `wide` | with `--recut` (Studio's Recreate), that shot's punch: close-up 1.16, extreme close-up 1.3, medium close-up 1.06, medium or wider 1, never the same two shots in a row |
| cutaway | `on`: the reference cut away from the speaker here (B-roll, a screen) | `cut.json` `refShots` marks the shot, for B-roll |
| broll | with `cutaway on`: what the reference shows there, in a few words (`a screen recording of OmniRoute`) | the B-roll spot's idea and search, and its length is the shot's (`refShots` `broll`) |
| face | where the speaker's face sits in the reference shot, written by a teardown when the speaker is on screen: `height@eye line` as shares of the frame, with an optional `@centre x` when the face is off centre (`0.16@0.32`, `0.16@0.32@0.46`). Measured with YuNet (`kit/framing.py`) | with `--recut`, that shot's crop: your take is measured the same way and each segment gets `zoom`, `punchX` and `punchY` so your face height and eye line match (see Reframe below). It replaces the `framing` punch for that shot |
| lab | the shot's colour in Lab, written by a teardown: `L,a,b~L,a,b` (mean, then spread; `42.4,1.9,9.9~22.1,4.9,6.7`). Black shots, shots under 2 s and the reference's own graphics are left out | with `--recut`, the colour your take is matched to in that shot (see Grade match below) |
| move | the camera inside the shot: `push` (a slow push-in), `pull` (a slow pull-out), `drift` (a gentle push, for a pan or a track) | that segment's `move` and `push` (the zoom gained over the segment), sized by the motion strength: Subtle 0.07, -0.07, 0.035; Medium (default) 0.12, -0.11, 0.08; Strong 0.18, -0.16, 0.12 |
| move-size | the zoom the reference's own move gained, as a share (`0.035`); a teardown measures it (`kit/camera_move.py`) | the push is this size times 1, 1.6 or 2.2 (Subtle, Medium, Strong), held between 4 and 10, 8 and 16, or 12 and 24 percent so it shows on a talking head; kept on the segment as `moveRef` |
| shake | `on`: a handheld or shaking camera, or a shake cut | a shake hit on the cut into that segment (`cut.json` `hits`) |
| any `key~` | a guess, written by a teardown (VIDEO.md marks inferred keys with `~`) | not used by the render |

**Recut** (`npm run reel -- --recipe <Reel.md> --recut`, and every Studio Recreate draft): your edit is re-cut to the shot list. The shot lengths are scaled to your edit's length, and each cut goes on a word boundary: a seam you already have when one is near, else the quiet between two words read from the audio (`kit/shotplan.cjs`, with `kit/cutpoints.cjs`). A cut never lands inside a word. With no quiet near a reference cut it goes between two words that run together. The audio runs on across a new cut with no fade, only the picture changes (no glitch hit on it), and each shot gets its line's settings and framing. When both sides of a cut would be framed the same, every second one gets a small zoom step so the cut shows. `cut.json` `refShots` lists the shots.

**plan.json** (`jobs/<job>/build/plan.json`, written by every draft from a recipe or a style look, with or without `--recut`): what the draft took from the recipe, on your edit's clock, for other tools to read. `{ version: 1, mode, look, goal, recipe, scale, shots, transitions, moves, shakes, sounds, scenes, broll, theme, accent }`: `mode` is `recreate` (a recipe with `--recut`), `look` (a style look, with `look` its name; see Copy the look below) or `recipe` (a recipe without `--recut`); `goal` is the `--goal` line when one was given; `recipe` is the Reel.md's path (the look's file in `look` mode); `scale` is your edit's length over the reference's (1 without `--recut`, where nothing is scaled); `shots` is the re-cut shot list, the same entries as `cut.json` `refShots` (`start`, `end`, `ref`, `zoom`, `framing`, `cutaway`, `broll`; empty without `--recut`). Since 1.28.0 a shot that was reframed also has `face` (`{ faceH, eyeY, cx }`: the face height, eye line and centre we get, as shares of the frame), `faceTarget` (the same three for the reference shot or the look), `crop` (`{ zoom, punchX, punchY }`, as set on the segments) `headTop` (where the top of your head ends up, a share of the frame), `clamped: true` when the zoom was held at the source's limit, `closer: true` when your take was already as close as the target and kept zoom 1, and `headroom: true` when the zoom was lowered to keep your head in frame; a shot that was graded has `grade` (`{ lut, strength }`: the .cube file under `build/` and how much of the transfer is applied); in `look` mode `cls` is the shot size class (`ECU`, `CU`, `MCU`, `MS`, `WS`). `framing` stays the shot size in words; `transitions` (`t`, `name`) and `moves` (`t`, `move`, `push`) are the ones set on segments; `shakes` (`t`, `strength`) are the reference's shaking cuts (one that a seam's own hit already covers is listed too) and `sounds` (`id`, `t`) its sound effects, as placed; `scenes` (`start`, `end`, `scene`, `name`) are the scenes on the reel; `theme` and `accent` are the theme used and the recipe colour put on it (or null). Studio reads `shots` for its B-roll spots and falls back to `cut.json` `refShots`, which stays as it is. A draft without a recipe removes the file. `kit/recreate.cjs` writes and reads it (`writePlan`, `readPlan`, `shotsOf`).

**Fast run** (1.28.0, `kit/fastrun.cjs`): a slot line can carry `run 5 | step 0.21`: the reference cut five pictures 0.21 s apart there (three or more full-frame cutaways under 0.6 s in a row are read as one slot). On a shorter edit the run keeps its own length. In `cut.json` an insert can be a run: `{ "run": ["../broll/a.png", "../broll/b.mp4"], "at": 12.3, "step": "half", "place": "top" }`. Every build makes one clip of the files (each whole, sharp over its own blur, a short push in), starts it on the bed's beat nearest `at` and gives each file one beat (`beat`), half a beat (`half`, the default) or a number of seconds; with no bed, 0.5 or 0.25 s. It plays as one insert. `"max"` caps its length. Any insert takes `"fit": "whole"` (shown whole over its blur) or `"fit": "fill"` (cropped to fill); left out, a clip in the split or framed panel is whole when filling would crop more than a fifth of it.

**B-roll slots** (1.28.0, `kit/broll-slots.cjs`): a teardown writes a `## B-roll` block (`reel-broll`), one line per moment the reference shows B-roll: `#01 3.33-17.79 | kind panel | layer front | y 0.678 | w 0.619 | h 0.21 | border #d87b5b | shows~ OmniRoute | shot screen recording | motion push | zoom 1.22 | shake off | glitch off | colour none | in pop | out fade`. `kind` is `full` (it covers the frame), `panel` (a framed window over the speaker), `split` (B-roll in the top half with the speaker below by default; `style.splitPlace` in a pack sets the layout, and `place top` or `place frame` on a slot overrides it) or `pip`. `motion` is `push`, `pull`, `drift` or `still`; `colour` is `none`, `bw`, `muted`, `vivid`, `warm` or `cool`; `in` and `out` are `cut`, `fade`, `pop`, `slide-up`, `slide-down`, `slide-left`, `slide-right`, `flash`, `zoom` or `glitch`. Add `src <file>` (a path next to the Reel.md) to give a slot your own clip. A recipe with no block gets its slots from its screen cards and the shots marked `cutaway on`. Every draft carries the slots into `plan.json` `broll`, on your edit's clock: `{ n, start, end, kind, layer, y, w, h, border, fx: { motion, zoom, shake, glitch, colour, in, out }, what, shot, line, ref: { n, start, end }, state, file }`. With `--recut` each slot sits at the reference's moment scaled to your edit, moved to start and end on your words; with a style look there are as many a minute as the reference had, of the same kinds, on your lines that fit. `line` is your words under the slot and `state` is `needs` (no clip yet), `filled` or `skipped`. A slot with no clip stays in the plan: a panel is drawn as a calm card that names the slot, and a full cutaway leaves you on screen. A panel is moved under your chin when it would sit on your face.

**Reframe** (1.28.0, with `--recut` and in Copy the look; `kit/reframe.cjs`, `kit/framing.py`): where the recipe's shot has a `face`, your take is measured the same way (YuNet, the model the face keep-out uses; a few frames per segment, on the frame the viewer sees after the 9:16 cover crop) and each segment gets a crop that puts your face on the reference's: `zoom` is their face height over yours, and `punchX` and `punchY` (the zoom centre) bring your eye line and face centre to theirs. The rules: we never zoom out of your take (zoom 1 at least); the zoom stops at what your source holds without obvious blur (the cover scale times the zoom stays under about 3.9, so a 1920x1080 take filmed sideways into 9:16 can zoom to 2.2 and a 1080x1920 take to 3; the log says when a shot is held there); up to 15% more zoom than the face height asks for is allowed when that is what the eye line needs; the face box always stays inside the frame. **A take that is already as close as the target is never pushed in**: when your face in a segment, or the middle face of the whole file, is at least the target height (within 2%), the zoom is 1, with no zoom for the eye line and so no shift, no punch by shot size on a segment where no face was found, and no camera move or big punch on top (the log says how many were left out, and the read-out says how far off the framing is). **Headroom**: the top of your head, taken as half a face height above the face box so hair or a cap is counted, stays 2% of the frame inside the top edge and the chin 3% inside the bottom one. A zoom that cannot hold both is lowered until it does, down to 1 (`clamped: true` and `held: "headroom"` on the shot, and a log line); a camera move or big punch on a reframed shot is shortened or dropped by the same rule (`capMoves`). A reference shot with no face of its own (a cutaway) uses the middle framing of the others. With no face on either side (an older teardown, a take with no face, Python without opencv) the shot keeps the `framing` punch. The face keep-out is measured after the crop, so captions and graphics follow the new framing.

**Grade match** (1.28.0, with `--recut` and in Copy the look; `kit/grade-match.cjs`, `kit/grade_match.py`): where the recipe's shots have `lab`, a few frames of your take are sampled per shot and a colour transfer is fitted from yours to the reference's, per channel in Lab: your mean moves to theirs and your spread is scaled to theirs (the scale held between 0.6 and 1.6). Skin is protected: on skin tones (a soft range in YCrCb) only 35% of the change is applied, so faces do not go orange or green. The strength (0.85 at most) drops until under 1% of your pixels would clip. The result is baked as a 33-point 3D LUT (`build/grade.cube`, `build/grade-shot-NN.cube`): one for all the shots whose targets agree (the same grade seen in different shots), one more for any shot that differs. Each segment's `lut` in `cut.json` names its file and `kit/assemble.cjs` applies it with ffmpeg `lut3d`, before the finish. The LUT is the base grade only: the finish choice is unchanged and still goes on top. A cutaway's colour is never used as a target. The log says what happened in one line (`grade: matched the reference per shot, skin kept at 35% of the change; colour distance 15.3 -> 5.0 (Lab)`).

**match.json** (`jobs/<job>/build/match.json`, 1.28.0, written by every Recreate and Copy the look draft; `kit/fidelity.cjs`): an estimate, from the plan and without rendering, of how close the draft is to what it copies. `{ version: 1, mode, against, overall, estimate: true, parts }`: `mode` is `recreate` or `look`, `against` the recipe's or the look's name, `overall` the mean of the scores that could be worked out. Each of `parts.framing`, `grade`, `captions`, `stickers`, `sfx` and `pace` has `score` (0 to 100, or null when it could not be measured) and a plain `note`, plus its numbers:

| Part | Numbers | Score |
|---|---|---|
| framing | `shots`: per shot `faceH` and `eyeY`, each `{ ours, target, diff }`; `faceHDiff` and `eyeYDiff` (the mean miss, shares of the frame) | per shot, the face height miss against the target times the eye line miss against a quarter of the frame |
| grade | `before` and `after` (the mean Lab distance between your sampled frames and the target, without and with the LUT), `single`, `shots` | 100 at no distance, 0 at 25 or more. The finish and the kit's base polish come after the LUT and are not in this number |
| captions | `fields`: `style`, `position`, `color`, `outline`, `shadow`, `case`, `layer`, each `{ ours, target, equal }` for the ones the recipe sets | the share that are equal |
| stickers | `count` and `shape`, each `{ ours, target }` | the smaller count over the larger, halved when the shape differs. On Recreate a sticker shows only on an ordinal you say, so a take without them scores low here |
| sfx | `count` and `per10` (per 10 s), each `{ ours, target }`, as placed | the smaller density over the larger. The density cap can still thin them in the render |
| pace | `shotMean` (`{ ours, target }`, seconds) and `shots` | the smaller mean shot length over the larger. The note says how many wanted cuts had no quiet between your words |

## Copy the look

Recreate (`--recipe` with `--recut`) is the same edit: the reference's timeline, re-cut onto your take. Copy the look is the same style on your own content: your script, your subject, your timing.

```
npm run teardown -- reference.mp4
npm run look -- save teardown/reference --name warm-list      # make a style look from the teardown and save it
npm run look -- list                                          # the saved looks (show <name>, remove <name>)
npm run reel -- --style-look warm-list --clip inbox/my-take.mp4
npm run reel -- --style-look warm-list --clip inbox/my-take.mp4 --goal "Show beginners they can build an app with AI in a weekend"
```

A **style look** is one JSON file, `looks/local/<name>/look.json` (out of git, kept across jobs and projects; `LOOKS_DIR` moves the folder). `--style-look` takes a saved name or a path to a look.json. `kit/stylelook.cjs` makes, saves, loads and lists them. Version 1 holds:

| Part | What it keeps |
|---|---|
| `framing` | `mix`: the share of the time at each shot size (`ECU`, `CU`, `MCU`, `MS`, `WS`, by face height); `classes`: per size the face height and eye line to reframe to (`faceH`, `eyeY`, `cx`), and its wider and closer framings (`lo`, `hi`); `changeRate`: how often the framing changes on a cut |
| `grade` | `target`: the colour to match (Lab mean and spread, pooled over the shots with the speaker); `shots`: each shot's own; `finish`; `skin` |
| `captions` | `style`, `look`, `position`, `color`, `outline`, `shadow`, `case`, `layer`, `entrance`, `wordsPerCue`, `size` (line height as a share of the frame, when read), `accent`, `font` (null: a teardown does not read fonts) |
| `titles` | `on`, `entrances` (in the order used), `layer`, `colors`, `perMin`, `seconds`, `font` and `size` (null) |
| `stickers` | `ordinal`: `shape` (starburst or seal), `spikes`, `color`, `layer`, `size`, `x`, `y`, `seconds`, `per10`; `appLabel`: `tiles`, `size`, `x`, `y`; `screenCard`: `border`, `y`, `w`, `seconds`, `share` |
| `transitions` | `default` and `mix` (the share of cuts per transition, `cut` for a hard cut), `glitch` |
| `moves` | the share of shots with a `push`, `pull` or `drift`, with a `shake` and with a big punch; `punch` |
| `pace` | `shotMean`, `shotSpread`, `shotMedian`, `shotMin`, `shotMax`, `quantiles`, `hook` (the first shot), `cutsPerMin`, `wordsPerSecond`, `cutOnPauses` |
| `broll` | `cutawayShare` (of the time), `cutaways`, `layout` (`card` when it shows screens in cards, else `full`) |
| `music` | `present`, `bed` (the library bed nearest in tempo), `bpm`, `energy`, `level`, `mood` (when the breakdown names it), `beatSync` |
| `sfx` | `types` (how many of each), `sounds` (the kit sound per type), `per10`, `on` (how many sit on stickers, titles, cuts, captions) |
| `loudness` | `voiceLufs` (the kit masters the voice to -16) and what was measured |
| `brand`, `style`, `musicKeys` | theme, colours and fonts, and the Reel.md Style and Music lines the draft reads |

It holds no shot list, no script, no title text and no times from the reference.

**Applying a look** (`kit/lookplan.cjs`): every time comes from your own words.

- **Cuts**: shot lengths are drawn from the look's pace (its quantiles, the hook first) until they fill your edit, then each wanted cut goes to the nearest quiet between two of your words, found on the audio as in a recut. With no quiet near, it goes between two words that run together. A cut never lands inside a word and never starts mid-word. The same take and look always give the same plan.
- **Framing**: each shot takes a shot size from the look's mix and is reframed to that size's face height and eye line (Reframe above). Where two shots in a row share a size, its wider and closer framings take turns as often as the reference's framing changed, a short shot taking the closer one.
- **Grade**: refitted on your take against the look's `grade.target` (Grade match above).
- **Stickers**: the look's sticker (shape, spikes, colour, layer, place, size) on your own key words, ranked: ordinals you say (first, second, third) first, then numbers and stats (3, 10x, 50%, $100), then the words of your goal (`--goal`, below), then other strong keywords (a brand name from the glossary, a word written with a capital inside a sentence, or a word you say more than once; six letters or more). Stopwords and generic words (`kit/goalwords.cjs`: time, people, idea, video, post, headline, carousel and the like) never get a sticker, and neither does a plain long word said once. The look's density is the most we place, never two within 2.5 s and never on a title; with too few good words we place fewer and the log says so. "The second I say it" is read as a length of time, not as the second point. A sticker follows your face where the reframe could not reach the target. App labels and screen cards keep their style in the look but are not placed: they need your own icons and screens.
- **Titles**: drafted from your hook and key claims as on any draft, then cut to the look's count per minute, with its entrances (each once) and layer. A look whose reference has phrase titles keeps their pattern (`titles.phrases`: when, how many lines, where the key word sits, build, effect, exit, and none of its words) and puts it on the phrases you say; `captions.running: false` draws no captions under them.
- **Sounds**: as many as the look's density asks for, shared between your stickers, titles and cuts the way the look shared them, each as the kit sound the look used for that job.
- **Transitions, moves, shakes, cutaways**: the look's share of each, spread evenly over your cuts. A shot marked as a cutaway becomes a B-roll spot in Studio.
- **Music**: the look's bed by tempo, else a library bed by its energy; none when the look has none.
- **Captions, brand colours**: as a recipe's Style and Brand kit lines.

**The goal** (`--goal "<one line>"`, optional): the point of this video in your words, for example `--goal "Show beginners they can build an app with AI in a weekend"`. We keep its content words (stopwords out, plurals and endings folded: beginner, build, app, ai, weekend) and use them in two places: the look's stickers (above), and the caption and title emphasis on any draft, where a word of the goal becomes the big word of its phrase ahead of a longer word (a number still wins; `kit/autocaption.mjs`). The line is stored as `goal` in `plan.json` and `cut.json`. `kit/goalwords.cjs` is the shared helper: `contentWords(text)`, `overlap(goal, line)` (0 to 1) and the stopword and generic word lists.

`--no-reframe` and `--no-grade-match` turn those two off. `--style-look` and `--recipe` cannot be used together. The draft writes `plan.json` (`mode: "look"`, `look: <name>`) and `match.json`, and the log says what it took from the look and what it decided.

**Sound effects** (fenced `reel-sfx`, optional, written by a teardown): the reference's sounds and when they play. With `--recut` the times are scaled to your edit and placed as `cut.json` `sfxHits` (the density cap still applies), instead of the default whoosh and boom.

```reel-sfx
#01 2-2.2 | type pop | sound 11-pop-sticker
#02 6-6.6 | type ding | sound 14-ui-notification | on~ cut
```

| Key | Values | Maps to |
|---|---|---|
| type | what the reference's sound is: `pop`, `ding`, `click`, `whoosh`, `swipe`, `boom`, `riser`, `typing`, `shutter`, `cash`, `shimmer`, `glitch`, `tick`, `sub` | the kit sound when `sound` is left out (anything else: `10-pop-bubble`) |
| sound | a kit sound id (`npm run menu`, `kit/sfx/sfx.json`) | the `sfxHits` id |

**Titles** (fenced `reel-titles`): one line per kinetic title.

| Key | Values | Maps to |
|---|---|---|
| entrance | `stagger-rise`, `slam`, `blur-rise`, `slide-left`, `elastic`, `flip`, `pop-zoom`, `drop`, `typewriter` (each once per reel; drop lets each letter fall in from above with a small bounce; typewriter types the letters on behind a blinking caret) | the title's `entrance` |
| place | `left`, `right`, `above`, `chest`, `face`, `center` (default center) | the title's `place`: beside your head at eye level, above it, across your chest, or big behind your head. `face` always sits behind your head (titles stay off faces, even with `layer front`), and moves above your head when the head would cover more than 22% of its letters. Your head is measured with the person mask |
| accent | `script`, or a word index | three faces in one phrase: one partner word in the pairing's italic serif (the `playfair` and `dmserif` pairings do this on every phrase) |
| layer | `front`, `behind`, `auto` | the title's `layer` |
| hero | word indexes, comma list | the title's `hero` |
| role | `hook`, `number`, `timer`, `brand` or `line` (a teardown writes it) | with `--recut`, your titles take the entrance, layer and place of the recipe title with the same role (the hook claim up front, a number, a time, a brand name), then the rest in order |
| text | the words | the title's `text`. In a phrase title, a slash with a space on each side breaks the lines: `THE ONLY / Question / YOU NEED`. A slash inside a word stays as written (`OPEN 24/7`) |
| lines | `1`, `2` or `3` | a phrase title: a designed title of that many lines, drawn as written, with the connective words small and one key word larger in the accent colour |
| key | the key word, as written in the text | the title's `key` |
| build | `word`, `letter`, `line`, `cluster`, `arc`, `pile`, `ring` | how a phrase title arrives when it has no effect: each word as it is said, typed letter by letter, a line at a time, each word as it is said in its own free spot round the head and shoulders, along a line over the head and shoulders, many words of mixed sizes piling up round you, or as a ring that turns round your head |
| effect | `type`, `slot-roll`, `count-up`, `stack-fade`, `decode`, `split-flap` | one title effect ([docs/effects.md](effects.md)) |
| exit | `blow-up`, `polaroid`, `glitch-slice`, `dip-black` | how the title leaves. When it ends on a cut, the exit is the transition at that cut |
| swap | words, comma list | `slot-roll`: the key word rolls through these while the rest of the line stays |
| count | `1-365 Days > 1 Year` | `count-up`: from, to, a unit, and after `>` the text it rolls to at the end |
| band | `top`, `middle`, `bottom` | where the reference set it. A draft puts a top title above your head and the others across your chest, never on your face |
| glow | `on`, `off` | a glow on this title's key word, whatever the Style says |
| on-cut, across-cut | `on` | a teardown writes them: the title starts on a cut, or stays up across one |

A teardown writes phrase titles when the reference's text is designed phrases (one to three lines, one key word each) and not running captions. A draft from that recipe does not reuse the reference's words: it puts one title on each matching phrase of what you say, in the reference's lines, build, effect and exit (`kit/phrase-titles.cjs`). A title starts on its first word and no word shows before you say it. With the Style line `running-captions: off` (written when the reference has no running captions) the draft draws no captions under them.

**Cards** (fenced `reel-cards`, optional): one line per colour card, times on the reel clock. The frame cuts to one flat colour while your voice runs on, and the caption words you are saying sit on it in the card's ink. With `chapter N` it is a numbered chapter card: a big serif numeral with your words under it, one per list item.

```reel-cards
#01 2.6-3.8 | bg olive | chapter 1
#02 7.6-8.8 | bg ivory | chapter 2
#03 21-22.4 | bg sage
```

| Key | Values | Maps to |
|---|---|---|
| bg | `olive`, `ivory`, `sage`, `clay`, `blush`, `forest`, `navy`, `cream`, `paper`, `blue`, `ink`, or `#rrggbb` | the card's colour (each named colour brings its own ink) |
| ink | `#rrggbb` | the word colour, when bg is a hex colour |
| chapter | a number | the numeral on a chapter card |

A card is at most 4 s. Titles that would start on a card are left off (the card is the headline). `- cards: auto` under Style proposes them from what you say instead (`kit/cards.cjs`), and `npm run plan -- <job> --cards` writes the proposals here for you to review.

**Graphics** (fenced `reel-graphics`, optional): one line per graphic, times on the reel clock. The kit's own generic designs, listed in `kit/graphics.json` and in `npm run menu`.

```reel-graphics
#01 2.5-3.5 | type ordinal-sticker | text FIRST | layer behind | color #f2e8a0
#02 2.8-4 | type app-label | text My App | icon my-icon.png
#03 4-9 | type screen-card | src my-screen.mp4 | border #d87b5b
#04 9.5-12 | type lower-third | text Will Gwyn | sub writes The AIgent
#05 12-15 | type checklist | text Ship it | items Record; Caption; Post
#06 15-17 | type stat-callout | text 10,000+ | sub readers
#07 17-19 | type versus | left Manual | right Agent
#08 19-21 | type highlight | shape arrow | text this part | x 0.62 | y 0.62
#09 21-24 | type cta-card | text Follow for more | sub @theaigent
```

| Key | Values | Maps to |
|---|---|---|
| type | `ordinal-sticker` (mode 9, entrance burst-pop), `app-label` (mode 10, tile-pop), `screen-card` (mode 11, card-rise), `lower-third` (12, bar-wipe), `stat-callout` (13, count-up), `checklist` (14, tick-in), `quote-card` (15, quote-unfold), `highlight` (16, draw-on), `step-counter` (17, step-tick), `versus` (18, split-slam), `icon-badge` (19, badge-spin), `sticker-pop` (20, scatter-pop), `price-tag` (21, chip-rise), `cta-card` (22, cta-rise), `code-card` (23, type-on), `data-chart` (24, bars-grow), `chapter-card` (25, chapter-wipe), `logo-bug` (26, bug-in), `channel-bug` (27, bug-in), `terminal-session` (28, term-rise), `news-strap` (29, strap-wipe), `ticker` (30, ticker-slide), `split-flap` (31, flap-in), `feature-cards` (32, cards-deal), `release-pill` (33, pill-pop), `cta-button` (34, button-press), `hud-callout` (35, lock-on), `flash-card` (36, flash-cut), `keyword-caption` (37, block-in), `number-pop` (38, num-pop) | the flip's `mode` |
| scene | with `type scene`: a scene id (`ref-...`) from `scenes.json` beside the Reel.md, else the scene library (`scenes/local/`, `SCENES_DIR`). A scene is HTML and CSS (no scripts, only `data:` URLs), `seconds`, and a `box` { x, y, w, h } as fractions of the frame; `{{text}}` in it shows the longest word you say from its start to a second later, and a scene that needs a word with none said there is left out. On `--recut` its time is scaled like the other graphics. Mode 39. | `scene`, `html`, `css`, `x`, `y`, `w`, `h` |
| text | the ordinal word, the label, the name, the number, the quote, the price, the line, or the code (`\n` for a new line; a code card keeps `/` as written, elsewhere ` / ` reads as a space) | the flip's `text` |
| sub | the small second line: lower third, stat label, quote attribution, old price (struck through), CTA handle | `sub` |
| items, at | checklist rows separated by `;`, and optional tick times in reel seconds (a recipe job sets them from when you say each row) | `items`, `at` |
| cues | words you say, separated by `;`, or seconds into the graphic: each beat lands when its word is said (chart bars, terminal commands, feature cards, the CTA button click, flash cards, the keyword caption, the screen card pointer). Repeated words land in order; a cue you never say is spread between its neighbours. A recipe job turns them into `at` times | `cues`, `at` |
| values, labels, kind | data chart: the numbers (`1.2k; 3.8k; 9k`, the format is kept as they count up), the label under each, and `bar` or `line` | the same keys |
| details | feature cards: a short line under each item, `;` between, in the same order (a line you never say is left blank) | `details` |
| tag, keyword, case | news strap, release pill, keyword caption: the small tag (BREAKING, NEW); the keyword caption's word on the accent block and `upper` or `as-said` | the same keys |
| corner, opacity, live, clock | logo bug and channel bug: `tl`, `tr`, `bl` or `br`; the bug's opacity (0 to 1); the LIVE pill word (default LIVE) and a clock start (`21:04` or `21:04:30`, `none` hides it; default counts up from the start) | the same keys |
| speed, bg | ticker scroll speed in px per second; flash cards: one ground colour (`#rrggbb`) for every card, else they alternate the accent and ink | the same keys |
| cursor, cam, style | screen card: pointer stops `x y; x y` (0 to 1 of the card, it clicks at each) and camera keys `zoom x y; zoom x y`; stat callout: `style odometer` rolls the digits instead of counting | the same keys |
| left, right | the two halves of a versus card (or `text A vs B`) | `left`, `right` |
| shape | highlight: `circle`, `arrow`, `underline` or `box` (the arrow's tip sits at x, y) | `shape` |
| glyph | icon badge, sticker pop, CTA card, feature cards: `check`, `star`, `bolt`, `heart`, `fire`, `play`, `bell`, `spark`, `plus`, `lock`, and outline only (not sticker pop) `arrow`, `rocket`, `terminal`, `chart`, `world`, `cpu`. Sticker pop and feature cards take several: `heart;star` | `glyph` |
| step, of, count, h, title | step counter: this step and how many; sticker pop: how many stickers; number pop: how many numbers (2 to 10); highlight: height (0 to 1); code card: the tab name | the same keys |
| layer | `front` or `behind` (ordinal sticker: the burst goes behind your head, with the person mask). Screen card and modes 12 to 38: `front`, `behind` or `auto`. Behind: the top of your head (hair and crown) goes over the graphic where it reaches into it; your face and body stay under it. Auto is behind for a screen card, and for the others behind when the graphic sits high in the frame (y below 0.45), else front | `layer` |
| color, ink | the graphic's colour (default the theme accent): the burst, bar, number, ticks, strokes, tag or button; ink is the word colour on an ordinal sticker or a price tag | `color`, `ink` |
| icon, tile | an image for the app tile or the icon badge (relative to the Reel.md), or leave it out for a generic glyph on a `tile` colour | `icon`, `tile` |
| src, border, in | an image or a video for the screen card (relative to the Reel.md), its border colour, and seconds into the video | `src`, `border`, `in` |
| x, y, w, size | position (0 to 1), card width (0 to 1), burst radius or tile side in pixels | the same keys |
| shape, spikes | ordinal sticker: `shape starburst` draws a flat spiky star (default colour a warm yellow, or `color`) with the word in white italic serif above it; `spikes` is how many points it has, 6 to 24 (default 12). `shape seal`, or no shape, is the round seal. With `layer behind` and the person mask the star sits behind your head, and only its word is kept off your face; in front, the whole sticker is. (A highlight has its own `shape`: circle, arrow, underline, box) | `shape`, `spikes` |
| head, head-y | ordinal sticker: burst width in head widths, and its centre below the head centre in head widths. The remake measures your head with the person mask and sets size and y from them | `size`, `y` |
| source | screen card: a public page (`https://github.com/owner/repo`, a site, a tool's docs) or a file. A page is captured by `npm run capture -- --recipe <Reel.md>` (or `npm run reel -- --capture-sources`) to a screenshot and a short scrolling recording, cached in `assets/web/` (gitignored) | `src` |
| subject~, source~ | written by a teardown: what the reference showed in that card, and a web address read in it. Guesses, never captured until you write `source` | not used by the render |

With no `icon`, `src` or captured `source` the graphic is drawn as a neutral placeholder (a monogram tile, a skeleton app window), so a teardown never copies someone else's screenshots or logos. Modes 12 to 38 are drawn in code in the theme's colours and fonts with Tabler icons (MIT), a shared card look (two-layer shadow, top-lit fill, fine grain, rim light), spring and emphasized easing and motion blur on fast moves (the AIgent theme keeps their cards square). Each has its own exit over its last 0.35 s. Graphics outside your clip's length are dropped. A teardown detects the first three; you add the rest.

**Aliases** (`## Aliases`, optional): how transcription hears names and brands you say, one bullet per word, `;` or `,` between spellings. Captions and titles are written the way you spell the word. Without a recipe, `npm run reel -- --aliases "Gwyn: Guinn, Gwin"` does the same (and adds to a recipe's list).

```
## Aliases
- aigent: agent, a gent
- Gwyn: Guinn, Gwen
```

The spoken check counts any listed spelling as the word, and `npm run plan` writes the word you mean (aigent) where the transcript has the heard one (agent).

**Script** (fenced `reel-script`, optional): `#NN start-end | say <words>`. Written by teardowns so you can see the reference's timing. Your remake uses your own words.

## Planned recipes

`npm run plan -- <job>` writes a recipe for a drafted job from what you said: a Graphics block of proposals (each with a `why` field) and, if you pass `--base <Reel.md>`, that recipe's style, music and shots. Run it again with `--fresh` to replace its own proposals; lines without `why` are yours and always stay. Render it with `npm run reel -- --recipe jobs/<job>/Reel.md --clips jobs/<job>/clips --name <job> --force`.

With cards on (`--cards`, or a base recipe that uses them, such as `examples/recipes/magazine.Reel.md`) it also writes a Cards block: a chapter card on each item of a list you count off (first, second, number three), an olive or cream card on a short line to land, and a `number-pop` graphic over the hook of a list. Each line says why.

## How a recipe is applied

`npm run reel -- --recipe Reel.md --clip <file>` drafts the reel from your clip as usual (Whisper, best takes, retakes skipped), then lays the recipe over it:

- Brand kit, music and style apply like a preset.
- Shot lines apply in order to the segments drafted from your clip: shot 1 to segment 1, and so on. Extra shots are ignored; extra segments keep the defaults.
- Caption position and colour apply to your captions; graphics apply at their times (those past the end of your clip are dropped).
- Titles apply their entrance and layer, in order, to the titles drafted from your words. Add `--recipe-titles` to use the recipe's title text and times instead; a recipe title is kept only if you say its words around its time, otherwise it is dropped.
- On-screen words come from what you say, never from the reference (`kit/spoken.cjs`). Ordinal stickers show the ordinals you say ("second" gives a SECOND sticker as you say it), styled like the recipe's stickers in turn; recipe stickers with no ordinal said are dropped. App labels stay only if you name the app, and move to when you say it. A last check drops any title, sticker or label whose text you do not say in its window, and the log lists what was dropped and why. The same check covers the worded fields of modes 12 to 38 (`spoken` in `kit/graphics.json`). A graphic whose `required` field you do not say is dropped (a lower third without the name, a stat without the number); any other field you do not say is left off and the graphic kept (a CTA button keeps its button when you never say the sub line, a lower third keeps the name without the title). A checklist, ticker or feature cards keep the rows you say and tick each as you say it. A word heard as a near-homophone counts ("aigent" heard as "agent", "Grok" as "grock": same consonants, one letter apart); numbers never match loosely. The log lists every drop, every field left off and every loose match. Numbers count when said as words ("ten thousand" for 10,000) and a handle counts when said as words run together ("the aigent" for @theaigent). A code card is your code and a sticker pop has no words, so neither is checked. Screen cards keep the recipe's times (your file, a confirmed source, or a placeholder).
- App labels stay up at least 1.2 s, and the name's reveal always finishes, so the full name shows.
- When every shot names a `src`, `npm run reelmd -- compile` writes a complete `cut.json` you can drop into `jobs/<name>/build/` and render with `--rebuild`.

## Precedence

From strongest to weakest:

1. Flags on the command line (`--finish`, `--bed`, `--title-layer`, `--style`, ...).
2. The Reel.md.
3. The preset the Reel.md names (or `--preset`).
4. Built-in defaults.

After a draft, `build/cut.json` and `build/captions.js` are the source of truth. Edit them and run `npm run reel -- --rebuild --name <job>`. Export again to share the edited version.

## Credit

The idea of a shareable Markdown recipe that an agent reads came from [OpenMotion](https://github.com/nexu-io/openmotion)'s Motion.md (Apache-2.0). The card and timeline syntax follow [VIDEO.md](https://github.com/videomd/videomd) (Apache-2.0). No text or code was copied from either; see THIRD_PARTY.md.
