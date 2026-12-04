# Where a reel's look comes from

A map of every place that decides the look of a reel, in the order they run, before and after this change. "Reference" means a draft that copies a reel (Recreate, Copy the look, or a recipe a breakdown wrote). A draft with no reference works as it did.

## In one line

**Before:** the reference was one voice among about fifteen, and whatever it did not mention was filled in with our own style. **After:** the breakdown plus what the person said yes to make one look, `build/look.json` (made in `kit/ref-look.cjs`), and the renderers follow only that.

## Stage by stage

1. **The breakdown** (`kit/teardown.mjs`). *Before:* it wrote our style into every reference: the nearest of our themes, and a big punch on shot 2 and on the last shot, whatever the reel did. It dropped the font kind of each title. *After:* punches only when they were seen, each title keeps its font kind (script, brush, italic), and every frame is logged in `frames.json`. The theme line is ignored.
2. **The board in Studio** (`kit/studio/core.mjs`, `reference.mjs`). A new video starts on our Cinematic pack. Choosing a reference sets that aside, and only what the person picks afterwards counts. *After:* "Borrow a few parts" with no Look of your own sits on a plain base, where it used to sit on our house preset.
3. **What the person said yes to** (colors, effects, storyboard). *Before:* passed on as loose options. *After:* also written to `look-choices.json` with the chat message that says yes, and kept inside the look. The agent's plan (`kit/studio/beat-plan.mjs`) is one of them: by itself it proposes only what the references do and plain big words. Anything else is in it because the agent or the person chose it.
4. **Packs and presets** (`kit/packs.cjs`, `preset.cjs`). *Before:* a pack filled every gap the reference left: glitch on each cut, a finish per shot, a title layer, a transition for all cuts. *After:* not used under a reference. The log says so.
5. **The draft's own defaults** (`kit/reel.cjs`). *Before:* a glitch hit on the first frames and on every cut, a fade up from black, two big punches, a whoosh and a boom. With glitch off, a single shake from the reference switched the glitch bars back on for every cut. *After:* none of these under a reference.
6. **Cuts and transitions.** *Before:* a list of allowed transitions could put one on every cut. *After:* the reference's own log decides (what the agent noted by eye first, else the breakdown): as many as it has among its cuts, at the matching moments, the rest plain. Glitch is drawn only where the reference glitches, or where the person asks. A cut the person or the agent put on a word stays.
7. **Titles** (`phrase-titles.cjs`, `title-mix.cjs`). *Before:* key words flew in with our nine entrances and a flicker, in one font. *After:* they are there when they are said, unless the reference shows a build. Bold for key words, the matched script or italic for the words it sets that way, short titles where its titles are short. A reference that is never without text gets a title on every phrase, like its own.
8. **Captions** (`autocaption.mjs`, `word-cover.cjs`). *Before:* two clocks, words lost to titles and at cuts. *After:* one clock, and a word nothing shows gets a caption. A reference that shows only some of its words still does.
9. **Locks, card edits, word edits, hand changes.** Same order as before, and still the last word: they are the person's. The look keeps them.
10. **Theme and colors.** *Before:* one of our themes with one color swapped. *After:* a neutral theme in the reference's colors.
11. **Beat sync and the steps before a render.** *Before:* they could add shakes on the music and move things. *After:* the look is checked just before drawing. A change made by one of our steps is taken back with a warning. A change made by hand since the draft becomes part of the look.
12. **The renderers** (`overlay.html`, `assemble.cjs`). *Before:* our grade, grain and vignette on every picture, a title exit that flooded the next shot with the word's color, and a layout step that hid whole titles under any large graphic, even thin lines. It also took folded hands for a face and hid words to keep them off it. *After:* the picture keeps its own colors, transitions add only white or black, and words move or go on top instead of disappearing.

## Who wins now, under a reference

The person's own edits, then what they picked and said yes to, then the reference, then a plain neutral base. Our house style is not in the list.

## How it is checked

`tests/reference-only.test.mjs` changes every preset, pack, theme, title entrance order and default cut, drafts the same take from the same reference, and expects the same plan to the letter.
