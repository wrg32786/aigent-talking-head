# Where a reel's look comes from

One module decides the look of a reel: `kit/look.cjs`. Everything that draws asks it, and nothing that draws decides for itself. "Reference" below means a draft that copies a reel (Recreate, Copy the look, or a recipe a breakdown wrote).

## Who decides

`resolve()` takes four things and gives back one frozen look. Higher in the list wins:

1. What the person picked for this reel (the flags Studio or a person passes).
2. What they said yes to in the chat (`jobs/<job>/look-choices.json`). It counts only for the reference it was said about.
3. The reference's breakdown, on a plain neutral base (`kit/ref-look.cjs` reads it).
4. Our own pack, preset or theme, and only when there is no reference.

## Who may read what

| Module | Owns | May read |
| --- | --- | --- |
| `kit/look.cjs` | The look: who wins, keeping it with the build, handing it to renderers | The build's files, our presets and themes, `ref-look.cjs` |
| `kit/ref-look.cjs` | What a reference's breakdown says: its cuts, fonts, colors, which words it shows | The breakdown only |
| `kit/assemble.cjs` | The picture and the sound | `open()` |
| `kit/xfx.cjs` | Drawing a transition | The cut it is handed |
| `kit/text-ink.cjs` | What goes round letters: a soft shadow, and an outline or a glow only when the look has one | What the overlay hands it from the look |
| `kit/brush-title.cjs` | How a brush over bold title is put together | The same |
| `kit/overlay.html`, `kit/render.mjs` | Captions, titles and graphics on screen | `look.js`, which `open()` fills |
| `kit/rules.cjs` | Each title's entrance, effect, exit, flicker and layer, decided once | What the look and the title say |
| `kit/studio/broll-make.mjs` | Drawing a B-roll card | The colors and fonts it is handed (`paint()`) |
| `kit/page-card.mjs`, `kit/page_card.py` | Drawing the card of a web page: the top of the page, or its name | `open()`: the colors of its cards, its fonts, and the line of its captions |
| `kit/fx.cjs`, `effects/fx_runner.py` | Drawing the effects of the last pass | `open()` |
| `kit/autocaption.mjs` | Grouping the words into captions | Times from `open()`, its style as arguments |

`open(build)` is the only door for a renderer. It gives `{ look, cut, caps }`: a frozen look, and the edit (what is said and shown, and when) with every style setting taken out. So a renderer that tries to read style somewhere else finds nothing there.

B-roll cards, the frame round a framed clip and effects are drawn outside the overlay's page. `look.paint` is what they are drawn in: the reference's colors and fonts, or a color you chose (your title colors, or a recipe of your own). A color that cannot be read where it is drawn gives way to the next one, and the last ones are black and white. With neither, a card has plain colors, and a frame and an effect keep their own look, as before. A theme of ours is never put on either.

A reference's look stays in `build/look.json`. `keep()` writes it at the end of a draft, `adopt()` takes in what you changed by hand before a render, and `seal()` takes back, with a warning, anything one of our own steps changed. `cut.json`, `captions.js` and `theme.js` are still the files you edit. Undo, redo and reopening an earlier reel bring its `look.json` back with them.

## How it is checked

- `tests/look-boundary.test.mjs` fails when a renderer reads a style setting from anywhere but the resolved look. The B-roll cards and the effects pass are renderers too, and a card may not have a color or font of its own. It also checks who wins, and that the live preview, "your video so far", the storyboard and `choices.json` say the same of each title as the render and the page. The titles it uses are in `tests/fixtures/titles.mjs`. `tests/judge.test.mjs` checks a real quick preview.
- `tests/house-look.test.mjs` compares four house-style reels with a snapshot: the plan, every ffmpeg command, and every word drawn. `UPDATE_SNAPSHOTS=1` rewrites it when a change is meant.
- `tests/reference-only.test.mjs` changes every preset, pack, theme and default of ours, and expects a reference draft not to move, its B-roll cards and effects included. Every color with a hue on them has to be the reference's. It draws all 51 effects for that, and measures that every word on them can be read with a white, a yellow and a black key color (`tests/fixtures/fx-colors.py`).
- `tests/broll-make.test.mjs` knows every kind of plain card, byte for byte.
- `tests/module-boundaries.test.mjs` is for every module under `kit/`, also the ones that do not draw. It fails when one reads or sets the look by itself, has colors of its own, or uses a private part of another module. What did so before is listed in the test, file by file with the reason. That list can only get shorter. The rule for new modules is in [AGENTS.md](AGENTS.md#changing-the-kit).

`npm run check` runs all of them.

## What moved into the module

| Step | Moved | From |
| --- | --- | --- |
| 1 | The picture: grade, vignette, filters, punches, glitch, fades, B-roll treatments | `assemble.cjs` |
| 2 | What happens at each cut. The join check, the picture check and the sound map had worked it out again; they now use the same answer | `assemble.cjs`, `joins.cjs`, `picturecheck.cjs`, `sfx-map.cjs` |
| 3 | Captions, titles and theme, with the neutral defaults that were in the page. Studio's two previews use it too | `overlay.html`, `render.mjs` |
| 4 | The draft's decisions: caption style, titles, fonts, theme, opening glitch and fade, sounds on cuts, color cards | `reel.cjs` |
| 5 | Keeping a reference's look with the build | `ref-look.cjs` |
| 6 | Deleted: the half of `preset.cjs apply()` that styled captions, the overlay's own theme merging | |
| 7 | Each title's entrance, effect, exit, flicker and layer. They were worked out three times, and the page now gets the answer with the look | `overlay.html`, `choices.cjs` |
| 8 | The colors and fonts of B-roll cards, and the frame round a framed clip. They were a fixed yellow in Inter, and blue on cream | `studio/broll-make.mjs`, `split.cjs` |
| 9 | The colors and fonts of the effects pass, in the render and in the quick preview | `fx.cjs`, `studio/quick-render.mjs`, `effects/fx_runner.py` |

Four things were wrong before and are fixed. Under a reference, an edit to `build/theme.js` was lost at the next render. The "your video so far" preview drew a reference reel's captions in our own colors. The cutout of you was missing for a title set on your face, and made for nothing for a title on a card. And a B-roll card you made before you picked a reference kept its old colors. It is now drawn again after the next draft, unless the storyboard card it is on is locked.

## What still reads around the boundary

Most of these do not draw captions, titles, cuts or the picture. They are listed so the next step can start here.

- **Steps that plan or edit.** Locks, choices, card and word edits, beat sync, sections, `preset.cjs apply()`, `phrase-titles.cjs` and `title-mix.cjs` write style into `cut.json` and `captions.js`. `open()` reads it from there.
- **`word-cover.cjs`** reads three caption settings to know which words already show, because it writes captions.
- **Checks** (`verify.mjs`, `plan-check.mjs`, `check.mjs`, `legibility.py`, `studio/judge.mjs`, `studio/render-review.mjs`) read the two files to judge them. `export-frame.cjs` reads two settings to know if a picture can be reused.
- **Spoken effects** (`spoken_fx/`), **repo cards** (`repo-mockups.mjs`) and **motion tracks** (`motion/`) have colors of their own: an amber, a blue and a theme. None of them follows a reference yet.
- **A few colors of ours** are a last resort: the box of a reference's label and its confetti when their colors could not be read (`scenes.cjs`). The glow of a title whose color is not written as `#rrggbb` is white. A light leak is warm, like film. A reference broken down before this keeps the confetti it got.
- **Three effects** keep what they are: `pastel-word` and `timeline` tint the whole picture, and `messages` has its app's icon.
- **Colors changed after a draft** are on the titles at the next render. B-roll cards get them after the next draft. A card made before this step has no record of what it was drawn from, so it stays as it is until you make it again.
- **Studio's previews** (`studio/step-sample.mjs`) read a pack straight away when you pick a new Look, so you see it before the next draft. `studio/conflicts.mjs` has a copy of one rule because the page cannot load the module; `tests/studio-conflicts.test.mjs` compares the two.
- **Music, sounds and pace** come from the pack or preset in `reel.cjs`. They are not part of the look.

## Stage by stage, for a draft that copies a reference

Every place that decides the look, in the order they run. *Before* is before the reference won over our own style. *After* is now.

1. **The breakdown** (`kit/teardown.mjs`). *Before:* it wrote our style into every reference: the nearest of our themes, and a big punch on shot 2 and on the last shot, whatever the reel did. It dropped the font kind of each title. *After:* punches only when they were seen, each title keeps its font kind (script, brush, italic), and every frame is logged in `frames.json`. The theme line is ignored.
2. **The board in Studio** (`kit/studio/core.mjs`, `reference.mjs`). A new video starts on our Cinematic pack. Choosing a reference sets that aside, and only what the person picks afterwards counts. *After:* "Borrow a few parts" with no Look of your own sits on a plain base, where it used to sit on our house preset.
3. **What the person said yes to** (colors, effects, storyboard). *Before:* passed on as loose options. *After:* also written to `look-choices.json` with the chat message that says yes, and kept inside the look. The agent's plan (`kit/studio/beat-plan.mjs`) is one of them: by itself it proposes only what the references do and plain big words. Anything else is in it because the agent or the person chose it.
4. **Packs and presets** (`kit/packs.cjs`, `preset.cjs`). *Before:* a pack filled every gap the reference left: glitch on each cut, a finish per shot, a title layer, a transition for all cuts. *After:* not used under a reference. The log says so.
5. **The draft's own defaults** (in `kit/reel.cjs`, now decided in `kit/look.cjs`). *Before:* a glitch hit on the first frames and on every cut, a fade up from black, two big punches, a whoosh and a boom. With glitch off, a single shake from the reference switched the glitch bars back on for every cut. *After:* none of these under a reference.
6. **Cuts and transitions.** *Before:* a list of allowed transitions could put one on every cut. *After:* the reference's own log decides (what the agent noted by eye first, else the breakdown): as many as it has among its cuts, at the matching moments, the rest plain. Glitch is drawn only where the reference glitches, or where the person asks. A cut the person or the agent put on a word stays.
7. **Titles** (`phrase-titles.cjs`, `title-mix.cjs`). *Before:* key words flew in with our nine entrances and a flicker, in one font. *After:* they are there when they are said, unless the reference shows a build. Bold for key words, the matched script or italic for the words it sets that way, short titles where its titles are short. A reference that is never without text gets a title on every phrase, like its own.
8. **Captions** (`autocaption.mjs`, `word-cover.cjs`). *Before:* two clocks, words lost to titles and at cuts. *After:* one clock, and a word nothing shows gets a caption. A reference that shows only some of its words still does.
9. **Locks, card edits, word edits, hand changes.** Same order as before, and still the last word: they are the person's. The look keeps them.
10. **Theme and colors.** *Before:* one of our themes with one color swapped. *After:* a neutral theme in the reference's colors.
11. **Beat sync and the steps before a render.** *Before:* they could add shakes on the music and move things. *After:* the look is checked just before drawing. A change made by one of our steps is taken back with a warning. A change made by hand since the draft becomes part of the look.
12. **The renderers** (`overlay.html`, `assemble.cjs`). *Before:* our grade, grain and vignette on every picture, a title exit that flooded the next shot with the word's color, and a layout step that hid whole titles under any large graphic, even thin lines. It also took folded hands for a face and hid words to keep them off it. *After:* the picture keeps its own colors, transitions add only white or black, and words move or go on top instead of disappearing.
