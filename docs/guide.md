# Guide

The depth behind the [README](../README.md) quick start.

**See every option move:** the [effects menu](effects.md) shows each transition, title entrance, caption entrance and caption style as a looping preview with its exact name. `npm run list -- <kind>` prints the same list.

## Your first video in Studio

No commands needed. Open Studio and follow these steps.

1. **Film a take.** On the **Recording** tab, read your script from the teleprompter and stop. Your take waits there. Pick **Use in a new video** on it.

   ![A take waiting in Recording, with Use in a new video](studio/first-run-recording.png)

2. **Start, then fine-tune.** Studio opens the Start step with your take in it. Say what the video is about (a GitHub repo gets its link box here) and pick a look, or keep ours. For one choice per screen, press **Fine-tune one choice at a time** at the bottom: it opens the builder. Pick a pace first (Steady is a good start). Each step after that is one choice: the words on screen, transitions, effects on you, filters, extras, a repo if your video features one, music, then your notes for the agent. Press **Next** to keep the choice Studio made for you.

   ![Pacing, the first step](studio/first-run-pacing.png)

3. **Make it.** The last step shows your plan. If we did not hear a call to action in your take (like "follow for more"), it says so here, with a link to change the timing or turn the call to action off. Press **Make a draft**. A draft is a quick plan of your video, not the video itself: you check it on Review, and Render makes the video.

   ![Make it, with the note about a missing call to action](studio/first-run-make.png)

4. **Review.** Your draft plays here. **Check the plan** compares the draft with what you picked and points at anything that does not match. If your agent is connected, **Ask the agent to fix this** sends it the list. Render when you are happy.

   ![Review with the Plan check](studio/first-run-review.png)

Like a look you saw somewhere? Break it down on the **Teardowns** tab and save it as a template. It keeps a picture from that video, and you can use it for your next one.

## What you get

Record yourself on your phone, drop the file in `inbox/`, and ask Claude (or any coding agent) to make the reel:

- clean clips cut on sentence boundaries, with flubbed retakes flagged and skipped, and the best take of each sentence picked when you record several takes
- tight cuts with a glitch seam and a 10% zoom punch on every cut, a bigger punch after the hook and into the payoff, and a few sounds on the key cuts only
- every spoken word animated (kinetic type, key words bigger in the accent colour), drafted from the transcript, in a theme and font pairing you pick
- one kinetic title per beat, in front of you by default, or behind your head when you choose (the person is cut out with a segmentation mask)
- a music bed from the library (`kit/music/`, 11 tracks, [CC0 1.0](../kit/music/LICENSE.md)) or your own track, ducked under the voice
- a numbered version (`reel-v1.mp4`, `reel-v2.mp4`, ...) every time you rebuild

HeyGen cinematic takes are an optional second source; they cut in the same way as phone clips.

Agents must offer the menu of finishes, looks, caption styles, fonts, themes, title entrances, transitions, 51 effects, SFX, music beds and brand presets before drafting and again before the final render, suggest 2 or 3 options per category, and vary finishes across scenes rather than one look on the whole reel.

## Phone clip to reel, in detail

1. **Install once** (see [Install](../README.md#install)), then check it works: `npm run smoke` should end with `SMOKE PASS`.
2. **Record** on your phone, upright (9:16) or sideways (it gets cropped to the centre). Say each line once; if you flub, pause and say the whole sentence again. The clipper keeps the last take.
3. **Drop** the file into `inbox/`.
4. **Make the reel.** Either ask your agent:

   > Make a reel from the newest clip in my inbox.

   or run it yourself:

   ```
   npm run reel                          # newest video in inbox/, AIgent theme
   npm run reel -- inbox/my-take.mov --theme neutral --cropx 0.4 --bed vinyl-sunrise --bed-start 0
   npm run reel -- inbox/my-take.mov --bed vinyl-sunrise --finish grain,vignette
   npm run music                         # list the music beds
   npm run reel -- inbox/take1.mov inbox/take2.mov --hook take2.mov --fonts druk
   ```

   Several takes of the same script? Drop them all in. `npm run reel` with no path uses every video from the newest recording session (files within 2 hours of the newest; `--newest` for just one), lines up the sentences across takes and keeps the best take of each. `--hook <file>` forces the first sentence from one take, for example the one you shot from your most extreme angle.

5. **Verify**: `npm run verify -- <clip-name>` checks size, frame rate, codecs, loudness, the person mask and the copy, and writes stills of every title plus a contact sheet to `jobs/<clip-name>/verify/`. Look at the contact sheet before you share the reel.
6. **Review** `jobs/<clip-name>/reel-v1.mp4`. To change anything, edit `jobs/<clip-name>/build/captions.js` (words, timing, hero words, stickers) or `build/cut.json` (which clips, trims), then `npm run reel -- --rebuild --name <clip-name>`.

The first run downloads the Whisper model (small.en, about 0.5 GB). Pass `--model large-v3` (about 3 GB) for the most accurate pass. Your footage, `jobs/` and `.env*` files are gitignored.

## Effects (optional)

After the reel is made, ask your agent to "add effects". It reads the transcript, finds the hook, claims, numbers, lists and CTA, and offers 2 or 3 effects for each from a menu of 51 (spotlight, backdrop word, checklist, glass graph, stamps, countdowns and more). Then it renders `jobs/<clip-name>/reel-fx-v1.mp4`, with your captions kept on top and the same audio.

```
npm run effects:setup                                     # once: Python venv with OpenCV + MediaPipe (~150 MB) and rembg + onnxruntime (~390 MB more, for the BiRefNet mask)
npm run effects:setup -- --birefnet                       # also download the mask weights into rembg's cache: birefnet-lite (~214 MB, fast, the default) and birefnet-portrait (~928 MB, best)
npm run fx -- --list                                      # the menu, by moment
npm run fx -- --name <clip-name> --plan fx.json --still 1.2,6.5   # check frames
npm run fx -- --name <clip-name> --plan fx.json           # render
```

The effects come from [claude-video-effects](https://github.com/Vibha-Ramprakash/claude-video-effects) by Vibha Ramprakash (MIT), vendored at a pinned commit. See [effects/README.md](../effects/README.md) for the catalog, the caption-safety rule and `npm run effects:update`. Labelled stills for every effect are in the [contact sheet](../showcase/sheets/effects.jpg) and the [gallery](../showcase/GALLERY.md).

## Looks, caption styles and fonts

`--look` picks the whole edit (`kinetic` default, `oneword`, `muse`, `classic`, `one-word`); `--style`, `--fonts`, `--no-titles`, `--title-layer front|behind|auto`, `--title-effect` and `--title-exit` (one effect and one exit for every title, [docs/effects.md](effects.md#title-effects-and-exits)), `--no-punch`, `--no-mask`, `--mask fast|best|video|birefnet-portrait|birefnet-general|birefnet-lite|mediapipe` (`video`: cloud GPU only, SAM 2.1 tracking with ViTMatte edges), `--no-face-safe` and `--no-face-zone` override single parts. `oneword` is the full one-word-at-a-time look (type cards, cycling pairings, kit/looks/oneword.md); `--style one-word` is the simple version, one big word at a time. The same `--mask` on `npm run fx` (or `"maskModel"` in `cut.json`) gives the effects that cut-out too. With `"maskNear": true` in `cut.json` (or a margin such as `0.08`), things nearer than you, such as a mic or a product you hold out, cover the titles too; it takes depth from Depth Anything 3 on the cloud GPU (`kit/near.py`), and without the cloud the titles stay behind you only.

| Look | Captions | Titles | Notes |
|---|---|---|---|
| `kinetic` (default) | `kinetic`: every phrase is a two-font lockup, the hero word slamming in big in the display face and the other words writing or rising in, each on its own word time, in the partner face | one per beat, in front by default | |
| `muse` | `pill`: 3 to 5 words in a lower-third pill | one per beat, in front by default | |
| `classic` | the original phrase captions + spray-painted hero word | none | the pre-1.2 look |

Caption styles: `kinetic` (font lockups), `pill`, `hormozi` (bold caps with a cyan active word), `karaoke` (colour wipe as each word is said), `classic`. Set `"captionStyle"` in `captions.js` to change one job.

Titles use 8 entrances (stagger rise, slam, blur rise, slide left, elastic, flip, pop zoom, drop), never the same one twice in a video, with a flicker only on the hook and the payoff. Set them by hand as mode 7 flips in `captions.js` (`"entrance"` to pick one, `"hero"` for the big word, `"layer": "front"|"behind"|"auto"` for whether the hero word sits in front or behind the head), or leave them to `autocaption.mjs --titles`. The job default is in front (`"titleLayer": "front"`). Auto puts only the strongest 1 or 2 punch titles behind, never consecutive ones. Titles rest high so the word stays readable (`"titleY"`, default 345); a behind slam lands lower, then rises to that height (`"titleSlamY"`, default 600; `"titleRise": false` to skip the rise). The smaller partner words of a behind title draw in front of the person. The person mask that puts those titles behind the head is `kit/mask.py`; see **Face keep-out and the person mask** below. Optional `"person": "person.mkv"` writes an edge-decontaminated person layer.

**`--look oneword`** is the high bar: one word on screen at a time, each word's size and face picked by its role (small filler, body words, a big italic-serif hero with the rest of the phrase building under it), flat-colour type cards cutting in as text-only b-roll, a key word as a title on the first and last beat (in front by default, or behind the head), and, with `--broll <folder>`, cutaways to your own clips while the voice runs on. Rules and numbers: [kit/looks/oneword.md](../kit/looks/oneword.md).

Font pairings (`--fonts`, or `"fonts"` in `captions.js`): `theme` (default), `modern`, `druk`, `elegant`, `editorial`, plus `literata`, `bricolage`, `pirata`, `michroma`, `redhat`, `jakarta`, `grotesk-times`, `avantgarde`, `recoleta`, `haas`, `wabbit`, `instrument`, `playfair`, `dmserif`, `anton` (see [kit/fonts/README.md](../kit/fonts/README.md)). List several to cycle them, one pairing per title: `--fonts literata,bricolage,michroma`. A pairing is two faces set together: every title and kinetic line is a lockup with the hero word big in the display face and the rest of the phrase in the partner face (script or sans/serif) beside, under or across it. `"hero"` on a phrase picks the hero word. `playfair` and `dmserif` add a third face: one word of the partner line in the italic serif (`"accent"` on a title picks it). All shipped fonts are SIL OFL Google Fonts; your own licensed fonts go in `kit/fonts/local/` (gitignored). See [kit/fonts/README.md](../kit/fonts/README.md).

Words and titles stay out of the way of effects: where an effect's catalog entry says `captions: off` they hide, and where it says `check` the caption track moves to the top of the frame.

## Face keep-out and the person mask

**No text on the face.** Before the overlay is drawn, `kit/facezone.py` finds the face 8 times a second in the cut picture (`base.mp4`) with YuNet (MIT, already in the repo, needs only OpenCV) and builds a keep-out zone from the eyebrows to below the chin, plus 18% of the face height on every side, smoothed over time with no lag and restarted at cuts. The layout pass in `kit/overlay.html` checks every caption, title and kinetic word against the zone at every moment it is on screen, entrance and exit included, and moves it above the face (onto the hair or cap, which text may cover, in front or behind) or below it, or beside it when it is narrow, shrinking to no less than 60%. Only if nothing fits does it hide the word for the moments the face is under it. Graphics keep their place: a card may cover the chin, and a split-screen panel goes behind the top of the head only (`kit/headmask.py`). `render.mjs` then counts every letter pixel still inside the zone into `facecheck.json` and prints `face check: N of M moments with text on the face zone`; `npm run verify` fails on any. `--no-face-safe` keeps the count but moves nothing (for a before and after); `--no-face-zone` skips it all.

**The person mask** (`kit/mask.py`) is what puts titles, captions and panels behind the head. Two quality settings cover most renders:

- **fast** (the default on a plain CPU): birefnet-lite on every 7th frame, the frames between filled by optical flow from the two nearest keyframes, then the usual cleanup and temporal smoothing. Measured on an 8-core CPU with no GPU, on a 2 s talking-head clip with a lot of hand movement: 63 s of compute per second of video (11 of 49 frames through BiRefNet). `MASK_FAST_EXTRA=0` turns the extra pass off: 51 s per second, with hands a little softer on fast moves.
- **best** (`--mask best`, and **the default whenever the job runs on the cloud GPU**, `STUDIO_CLOUD=modal` and set up): birefnet-portrait on every frame, the cleanest hair. On a rented Modal L4 it is about 0.66 s a frame (a few cents a reel, the weights sit in a Modal Volume, fetched once), and it has none of fast's soft flow between keyframes. If the cloud call fails and best was only the default, the mask starts over as fast on this computer. Naming a quality (`--mask`, `MASK_MODEL`, `"maskModel"`) always wins. On a CPU: 366 s per second of video on the same clip and CPU (14.9 s a frame), about 6x slower. Against it, fast kept a mask overlap (IoU) of 0.997 or better on every frame. Use it for a final render when you can wait, or on a GPU.

BiRefNet comes in three tiers (all MIT, ZhengPeng7/BiRefNet; the ONNX files are hosted by rembg):

| Tier | Model | Input | CPU time per frame (8 cores, no GPU) | Peak memory on CPU | Used |
|---|---|---|---|---|---|
| 1, best and slowest | BiRefNet_HR / HR-matting | 2048x2048 | about 4x tier 2 | more than tier 2 | no |
| 2 | **birefnet-portrait** (`best`), birefnet-general | 1024x1024, Swin-L | 9.0 s | 7.5 GB a frame, 8.0 GB a whole run | yes |
| 3 | birefnet-lite (birefnet-general-lite) | 1024x1024, Swin-T | 6.6 s | 6.6 GB a frame | **`fast`** (keyframes), `--mask birefnet-lite` |
| preview | MediaPipe Selfie Segmenter | 360x640 | 0.01 s | about 0.3 GB | `--mask mediapipe` |

birefnet-portrait is trained on people and gave the cleanest hair edge on real footage; birefnet-lite kept a chair back as part of the person. On a GPU (CUDA, DirectML or CoreML through ONNX Runtime) tier 2 is about 2 s per frame. The memory numbers are with the kit's ONNX Runtime settings (no memory arena, no prepacked weight copies, batch size 1); with ONNX Runtime's defaults, which rembg uses, one frame grew past 15 GB and was killed on a 16 GB machine.

To keep a render quick:
- only frames inside a behind-the-head window are masked;
- BiRefNet runs on every 7th frame (fast; every third with a named model like birefnet-portrait, every frame with best) and on the first and last frame of each window; the frames between are the two nearest mattes moved onto them with optical flow. With a named model, a frame that moved too much gets its own BiRefNet pass; at every third frame, on a clip where the speaker leans in and out, this matched BiRefNet on every frame to an IoU of 0.989 at a third of the time. Fast allows only one extra pass per gap, on its worst frame, so a fast hand can smear a little between keyframes;
- every matte is cached in `build/maskcache/<model>/` by a hash of the frame, so a rebuild with new captions, titles or windows reuses it (a 2 s title window: 284 s the first time, 19 s after);
- `base.mp4` is made once per picture and reused by the face zone and the mask.

The cleanup (`kit/mask_refine.py`) fills holes, removes specks, refines the edge against the picture, smooths over time with optical flow plus an average on the solid inside (no flicker), and keeps hair strands soft instead of eroding them. Before loading the portrait mask, `kit/mask.py` checks for about 8.8 GB of free memory on the processor or 25.8 GB on the graphics chip (DirectML). If the graphics chip does not fit and the processor does, the kit uses the processor (slower, same quality). With less than the processor needs, the default falls back to the MediaPipe preview with a warning, and an explicit `--mask birefnet-portrait` stops. Studio shows a preflight warning on Render and in Setup check, and offers **Titles in front**, **Lighter mask** or **Try anyway**.

## Edit rules

These are defaults in `cut.json`; `npm run check -- <job>` flags anything that breaks them.

- **Zoom punch.** `"punch": 0.1` scales every other segment 10% so each cut lands as a jump; `false` turns it off. `"bigPunch": true` on a segment eases in another 12% over 0.3 s; `npm run reel` puts it on the cut after the hook and the cut into the payoff. `"zoom"` and `"punchY"` per segment override the amount and the vertical centre.
- **Transitions.** The glitch seam stays the default. `"transition": "crossfade"` on a segment (or at the top level for all of them) uses an ffmpeg xfade instead; `"transitionDur"` sets the length. The 63 names (crossfade, dip, flash, whip, iris, zoom, pixelate, ...) are in `kit/transitions.json`, `effects/CATALOG.md` and, with an animated preview of each, the [effects menu](effects.md#transitions). Six are drawn by the kit as xfade expressions (`kit/xfx.cjs`): `slats`, `checkerboard` (in the theme accent), `light-leak`, `zoom-blur`, `news-ribbon` and its alias `breaking-news`. `"transition": "gl:<Name>"` takes any of the 480 MIT or BSD shaders in [gl-transitions](https://gl-transitions.com/) (`gl:CrossWarp`, `gl:DirectionalWipe`, `gl:BookFlip`, ...), drawn on this machine's GPU in headless Chrome (`kit/gl-seams.cjs`). A name in the catalog that the licence fence refuses (another licence, none, or one that needs extra pictures) plays the fade with a note; a name not in the catalog is an unknown transition, an error like any misspelt one. Where it cannot draw (no WebGL2, only a software renderer, a quick sample, a cloud assembly, any failure) that cut plays the fade and says so, and the render goes on.
- **Sounds.** Fewer and deeper. The locked cut-seam set is `whoosh`, `swipe`, `boom`, `click`, `typing` (mono 48 kHz WAV, CC0), used as `"sfx": {"whoosh": [3.2], "boom": [[12.4, 0.55]]}`. Never a sound on every cut, and the key moment (the payoff) gets the loudest one. A 31-sound cinematic pack in `kit/sfx/` (see `kit/sfx/sfx.json`) is auto-picked on `npm run fx` for each effect hit: category mapping, no-repeat rotation, the hit point aligned to the effect, risers ending on the hit, releases after heavy hits, ducked under the voice. Override per effect with `"sfx": "01-cinematic-hit-a"` or `"sfx": false`, or turn the pack off with `--sfx off`. You still pick sounds by ear.
- **Beat-sync.** When a bed is set, `kit/beats.py` analyses it from `bedStart` for the reel length and writes `build/beat-grid.json` (tempo, beats, onsets, energy, strong drops). `"beatSync": true` (the default with a bed; `--no-beat-sync` or `"beatSync": false` to turn it off) snaps zoom punches, SFX, fx hit points and title entrances to the nearest beat or onset within 120 ms (`"beatWindow"`), and adds a short camera shake on strong drops, at most two per shot. Speech cuts and lip sync do not move. Needs `librosa` (`pip install -r requirements.txt`).
- **Film finish.** `"finish": "grain"` (or a list, or `{ "grain": { "intensity": 0.4 } }`) applies an ffmpeg look to the picture, before titles and captions, so the type stays clean. Names: `grain`, `vignette`, `chroma`, `scan-lines`, `warm`, `cool`, `teal`, `crushed`, `mono`, `bleach`. Set it on the whole cut or on one segment. No LUT files or light-leak overlays. `--finish grain,vignette` on `npm run reel`.
- **Copy.** No em or en dashes, no "not X, but Y", no staged run-ups ("Here's the thing:"), no dramatic closers, no hype words. `npm run check` lints the captions, titles and card copy.
- **Script shape.** A hook, one reveal per beat, a payoff: 40 to 55 words, 15 to 20 s. Over 25 s, cut a middle sentence.

## Themes

The look of the captions lives in a theme file: colours, fonts, an optional web-font stylesheet and an optional logo.

| Theme | Look |
|---|---|
| `kit/themes/aigent.js` | Default. AIgent brand guide: cyan `#5cf9e2`, Hanken Grotesk and Sofia Sans Extra Condensed (Google Fonts). |
| `kit/themes/neutral.js` | Unbranded opt-out (`--theme neutral`). White captions, yellow accent, system fonts, no logo, works offline. |

The default is AIgent. Pass `--theme neutral` (or `THEME=neutral` for `render.mjs`) for an unbranded offline look, or add your own `kit/themes/<yours>.js`. The chosen file is copied into the job as `build/theme.js`, so you can edit colours for one job. A `"theme": {...}` block in `captions.js` overrides single fields, and `"logo": "file.svg"` there puts a logo on the logo-plate flips.

## Step by step (manual control)

`npm run reel` chains these. Run them yourself when you need finer control, or when mixing in HeyGen takes:

```
python3 kit/clip.py raw.mov --out clips --vertical  # 1. clips + clips.md + clips-sheet.png; pick the keepers
mkdir build && cd build                             # 2. job folder
cp ../kit/example/cut.real-footage.json cut.json    #    then edit the segs
python3 ../kit/tx.py ../seg1.mp4                    #    words.json for takes that didn't come from clip.py
node ../kit/timeline.mjs                            # 3. every word on the output clock
node ../kit/autocaption.mjs --out captions.js       # 4. draft captions from the word times, then hand-edit
node ../kit/render.mjs 0 "2.5,10,20"                # 5. caption stills first (copies overlay.html + theme.js in)
node ../kit/render.mjs 36.4                         #    full overlay frames
node ../kit/assemble.cjs ad-v1.mp4                  # 6. the cut
```

Hand-written `captions.js` still works exactly as before: skip step 4 and copy `kit/example/captions.awakening-hero.js` instead. Two skills sit on this kit:

| Skill | Use it when |
|---|---|
| [`skills/talking-head-ad`](../skills/talking-head-ad/SKILL.md) | You want the reel: phone clips (main path), HeyGen takes (optional), or both |
| [`skills/clip-raw-footage`](../skills/clip-raw-footage/SKILL.md) | You only want a long raw recording cut into clean, transcribed clips |

Agents: start at [AGENTS.md](../AGENTS.md).

## What's in the kit

| File | Does |
|---|---|
| `kit/reel.cjs` | `npm run reel`: inbox clip (or several takes) to draft reel in one command (clip, cut, captions, check, render, mask, assemble), plus `--draft` and `--rebuild`. |
| `kit/reelmd.cjs` | `npm run reelmd -- check\|compile\|export\|package`: Reel.md recipes ([spec](reel-md.md)), applied by `npm run reel -- --recipe`. Examples in `examples/recipes/`. |
| `kit/teardown.mjs`, `kit/videomd2reel.cjs`, `kit/teardown.py`, `kit/ig_fetch.py` | `npm run teardown -- <file>`: rea-video breakdown to Reel.md, report and contact sheet; built-in fallback analyzer the front/behind and vignette extras, and the optional single-post Instagram fetch ([docs](teardown.md)). |
| `INSTALL.md`, `skills/` | One-line agent install, and skills for `npx skills add wrg32786/aigent-talking-head`. |
| `kit/autocaption.mjs` | Drafts `captions.js` from Whisper word times (`words.json` or `clips.json`), in any caption style, with `--titles`. Never overwrites without `--force`. |
| `kit/menu.mjs`, `kit/render-menu.mjs`, `kit/effects-doc.mjs` | `npm run menu` (every option), `npm run list -- transitions\|titles\|captions\|graphics\|effects [--json]` (one part, with exact names), and `npm run menu:render` (the looping previews in `docs/menu/` and [effects.md](effects.md)). |
| `kit/check.mjs` | `npm run check [job]`: copy lint, titles, transitions, sounds, punches and script shape. |
| `kit/verify.mjs` | `npm run verify -- <job>`: ffprobe, loudness, title and punch stills, contact sheet, mask alpha, copy lint. Run it before every delivery. It also measures the picture (1.29.0): a picture frozen for half a second or more, or black frames, outside what the edit does on purpose (the fade in, a dip to black, a card or an insert, the hold at the end) is a FAIL; flicker, clipping, a soft picture and more hard cuts than planned are notes. Every cut is looked at as a pair of frames: a cut that hardly changes the picture, or a colour jump the plan does not declare, is a note with both frames in `verify/join-*.png` (`verify/joins.json`), never a FAIL. When these numbers and your read of the stills disagree about motion, a freeze or black, the numbers win. |
| `kit/picturecheck.cjs`, `kit/joins.cjs` | The measured picture checks and the join check behind verify (ffmpeg filters only). |
| `kit/phrase-group.cjs` | Words into phrases with a look-ahead (no stranded last word), and `reel-vN.srt`, the subtitle file written beside every reel. |
| `kit/title-effects.json` | One row per title entrance, effect and exit: what it needs, what is drawn when it cannot be, and for an exit the picture's move and sound at the cut. |
| `kit/rules.cjs` | The shared edit rules: sounds, entrances, punch amounts, transitions, copy lint, script shape. |
| `kit/mask.py` | Person mask for anything behind the head. Default fast on a CPU (birefnet-lite on every 7th frame, optical flow between) and best on the cloud GPU (`--model best` is birefnet-portrait on every frame), cached per frame in `build/maskcache/`, with a free-memory check; `--model birefnet-general`, `birefnet-lite` or `mediapipe` (fast preview). `kit/mask_refine.py` is the shared cleanup and model loader. |
| `kit/facezone.py` | The face keep-out zone per moment (YuNet landmarks, eyebrows to chin plus a margin, smoothed), into `captions.js` `faceTrack` for the layout pass; `facecheck.json` is what render.mjs measured against it. |
| `kit/memcheck.cjs` | Free memory against the mask model's measured need, for reel.cjs and Studio's Render. |
| `kit/fonts/`, `kit/fonts.mjs` | Font pairings, their licence files and example stills (`npm run fonts:examples`). |
| `kit/transitions.json` | Transition names mapped to ffmpeg xfade modes. |
| `kit/themes/` | Theme presets: `aigent.js` (default) and `neutral.js`. |
| `kit/chrome.mjs` | Finds Chrome on Mac, Linux or Windows; `CHROME_PATH` overrides. |
| `kit/star.cjs` | After a successful render, may print a one-line star reminder on the first render and once more after five renders, or a one-line AIgent Academy invitation on a run that does not print the star line (at most twice, same spacing). At most one prompt per run. Skipped with `--json`, a non-TTY stdout, or `CI`. `AIGENT_NO_STAR=1` and `AIGENT_NO_SKOOL=1` turn off each line. |
| `kit/smoke.mjs` | `npm run smoke`: synthetic end-to-end test (includes the effects pass once `npm run effects:setup` has run). |
| `kit/fx.cjs` | `npm run fx`: the effects pass over a job's reel (check frames, render, captions kept on top). |
| `effects/` | Effect catalog, vendored claude-video-effects, setup, update and check scripts. |
| `kit/clip.py` | Raw footage (one file or several takes) to sentence clips. Best take per sentence, retakes flagged, ends set from the audio, voice at -16 LUFS, optional vertical crop, contact sheet. |
| `kit/tx.py` | Word timings for each take; flags repeated words. |
| `kit/timeline.mjs` | Maps segment word times onto the output clock and prints the seams. |
| `kit/overlay.html` | Caption layer, driven by `captions.js` and styled by `theme.js`. |
| `kit/render.mjs` | Renders the overlay to PNG frames (24 fps) or to stills. Run it from `build/`. Chrome encodes the frames itself, up to 3 pages at once ([rendering.md](rendering.md)). |
| `kit/framecap.mjs`, `kit/render-bench.mjs` | The fast frame capture, and its bench: `node kit/render-bench.mjs --assemble` times both captures on a 30 s reel and checks the frames match. |
| `kit/assemble.cjs` | The cut. Any number of segments from any source, cover-cropped to 1080x1920, zoom punch, glitch seams or named transitions, titles behind the person, overlay, locked-set and pack sounds (both ducked under the voice), ducked bed, -14 LUFS. |
| `kit/sfx-plan.cjs` | Pack manifest, validation, and effect-hit auto-pick. |
| `kit/fs.mjs` | Freesound search, CC0 only. |
| `kit/sfx/` | Locked cut-seam set (WAV + legacy woosh MP3s) and the 31-sound cinematic pack (`sfx.json`). |
| `kit/music/` | Our music beds (MP3, all at -13 LUFS) and `beds.json`. `npm run music` lists them, `npm run music:add -- <file>` adds one. See [kit/music/README.md](../kit/music/README.md). |
| `kit/example/` | The Awakening ad's real `cut.json` and `captions.js`, a real-footage cut, the HeyGen retake prompt, and the Skool mark used only by that ad. `demo-reel/` holds a finished reel, a before/after loop, and the plan files that built it. |
| `showcase/` | Labelled contact sheets, a [full gallery](../showcase/GALLERY.md), and [index.html](../showcase/index.html) (open from a full clone or zip). `npm run showcase` rebuilds them. |

## Rules the pipeline carries

- No clip of about 3 s or less. No dead air at the head of a clip. Never start a clip mid-sentence.
- Listen for repeated words in every raw take before cutting. Cut words at fricative edges so the next word survives.
- Text never covers the presenter's face. A lone floating word with nothing behind it is a fail.
- Use only the theme's faces and colours. On the AIgent theme the one cyan is `#5cf9e2`. Cards are square.
- Only real sounds, picked by a human ear. An agent can't judge audio, so give the human an audition.
- Re-transcribe the full render with the music in. It must match the script.
- `npm run verify` passes and someone has looked at the contact sheet before the reel goes out.

## Editing principles built in

Common short-form editing advice, built into the engine as plain options. Each works on its own. `--preset magazine` (or `- preset: magazine` under Brand kit in a Reel.md) turns on all of them at once; the AIgent look stays the default. [examples/recipes/magazine.Reel.md](../examples/recipes/magazine.Reel.md) shows every line, and `npm run list -- editing` prints the names.

- **Pair a serif with a sans, and place the words.** Two faces read as designed; one face reads as subtitles. The `playfair` (Playfair Display, Inter Tight) and `dmserif` (DM Serif Display, Manrope) pairings set three faces in one phrase: a serif numeral or hero word, one italic serif word, sans for the rest ("5 *easy* edits"). Words can sit beside your head, above it, across your chest, or big over your face, where they go behind your head so your face stays clear (`place` on a title or caption, `| place left |` in a Reel.md, or the preset's `titlePlaces` for drafted titles). Captions over the face always go behind; only a title you mark `layer front` sits in front. A word behind your head has to stay readable: after the person mask is made, `npm run reel` measures how much of each behind-the-head title the head covers (`kit/cover.py`), and over 22% of its letters (`"behindMax"` in `cut.json`) the title moves in front, a face title to the slot above your head. Left and right words keep a 6.5% margin from the frame edge and shrink to fit the space beside your head.
- **Cut to a solid colour card on the line that matters.** A flat olive or cream frame for a beat breaks the talking-head rhythm and makes the line you are saying read like a headline. Your caption words sit on the card in its ink. `reel-cards` in a Reel.md, `{ "mode": 8, "bg": "olive" }` in `captions.js`, or `cards: auto` to have them proposed on short lines that land.
- **Number the chapters of a list.** When you count off a list (first, second, number three), each item gets a chapter card with a big serif numeral, and the hook gets a `number-pop` intro: the numbers 1 to N pop in around your head, each with a pop. Viewers see how long the video is and stay for the last one.
- **Match the music to the energy.** Every library bed is tagged low, mid or high. `--music-energy high`, `- energy: high` under Music, or `auto`, which reads how fast you talk. `--bed` still wins.
- **Tie each sound to a kind of move, and keep them sparse.** A whoosh on a transition, a pop when text lands, a click on a key move, typing under a typewriter title (`sfxMap`, on in the magazine preset). A density cap keeps sounds at least 0.25 s apart and at most 6 in any 10 s, the bigger move winning; it is on for every reel (`--no-sfx-cap` turns it off).
- **Keep the effects simple.** Every other cut punches in 10% (12% in the magazine preset; `"punch": 0.12`), the `typewriter` entrance types a title on behind a caret, and soft transitions (`crossfade`, `dissolve`, `blur-cross`) replace the glitch seam when `glitch: off`.
- **No dead air.** `--tighten 0.3` (on in the magazine preset) cuts every pause inside a line longer than 0.3 s to a jump, keeping a 0.12 s breath, so the pace never sags. Each jump takes the punch toggle, so the cut reads as a reframe rather than a skip. `--no-tighten` keeps every pause. Studio's clean-up pass writes a `--cleanup <file>` for you: the exact pauses, filler words and retakes you chose to remove (docs/studio.md, Review your edit).
- **Every word readable.** After the reel is assembled, `kit/legibility.py` measures each caption against the picture right behind it. A moment under 3:1 gets one soft patch behind its words (dark behind light letters, light behind dark ones; `"boost"` spans in `captions.js`) and the reel is drawn once more and measured again. `--no-boost` skips it and clears the moments an earlier build marked; in Studio it is the switch "Make hard-to-read words easier to read" on Text and graphics. Titles and captions have no outline unless the look has one (`titleOutline`, `captionOutline`). Names transcription mishears are written your way with `--aliases "Gwyn: Guinn, Gwin"` or a recipe's `## Aliases`.
- **Nothing under a title.** With one-word captions the bar shows nothing while a title is up: a word that started before the title leaves when it starts, and a fast phrase gives up time before the title instead of running into it. `npm run verify` reads every frame from two before a title's start to five after, and the same at its end, on the drawn text layer, and fails when a word is there. A caption moment under 3:1 gets a soft shadow behind that word even in a style with no shadow. When beat-sync moves a title the build log says so (`title 'for it' 12.84 to 12.77, on the beat`); `"snap": false` on a title in captions.js keeps it in place.

- **Clean ends.** The last piece ends with the sentence that holds your closing line: a word or two said after it ("Like,") is left out. A piece with quiet before its first word starts on the first frame you look at the lens (head pose, `kit/piece-edges.cjs`). Only quiet goes, never a word. `--keep-ends` leaves every piece as cut.
- **Every word readable.** After the reel is assembled, `kit/legibility.py` measures each caption against the picture right behind it. A moment under 3:1 gets one soft patch behind its words (dark behind light letters, light behind dark ones; `"boost"` spans in `captions.js`) and the reel is drawn once more and measured again. `--no-boost` skips it. Names transcription mishears are written your way with `--aliases "Gwyn: Guinn, Gwin"` or a recipe's `## Aliases`.

## Brand presets

A preset is a saved mix of theme, look, caption style, fonts, finishes (including a per-scene variety pool), transitions, effect favourites, and optional bed or SFX prefs.

Shipped styles, all built from existing options: `aigent` (default), `one-word` (one big word at a time, punchy), `hormozi-bold`, `karaoke`, `minimal-clean`, `cinematic`, `editorial`, `magazine` (every [editing principle](#editing-principles-built-in) at once), `muse-pill`, `retro-scan-lines`, and `neutral`. Each has a labelled tile in the [presets sheet](../showcase/sheets/presets.jpg) and appears in `npm run menu`.

```
npm run preset -- --list
npm run reel -- inbox/take.mov --preset one-word
npm run reel -- inbox/take.mov --preset auto          # picks one and prints what it chose
npm run reel -- inbox/take.mov --preset cinematic --finish grain   # any flag wins over the preset
npm run preset -- --save my-style --from <job>        # user-saved, gitignored under kit/presets/local/
npm run brand:import -- brand-guide/guide.pdf         # optional; draft preset for the human to confirm
```

Three modes: use a saved preset, customize (flags and `cut.json` fields override the preset), or let the agent choose (`--preset auto`). A brand guide (PDF, image or markdown) is optional; drop it in `brand-guide/` or pass the file. Import extracts a colour palette, named fonts (mapped to shipped OFL pairings or `kit/fonts/local/`), tone notes, and a nearby logo if there is one. If `pdftoppm` or `pdftotext` are missing, the command says so and still accepts images and markdown.

## Get guidance

Want help putting this to work? The AIgent Academy on Skool offers guidance, courses and a community of builders. Membership comes with a guarantee: you have a business in 90 days or your money back. See the [terms](https://theaigent.co/terms). The full walkthrough is in [The AIgent Academy](https://www.skool.com/the-aigent-academy/about?ref=gh-aigent-talking-head).
