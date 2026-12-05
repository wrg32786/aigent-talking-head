# The judge: every flag fixed before they see it

Read this when a draft is ready, when a video has flags, or when they say something looks off.

`studio_judge` is measured, not felt. It looks at every frame of your video and of each reference, and says pass or fail with numbers and times. Nothing from memory, nothing from how it should look.

1. **After every draft:** `studio_judge`. When the draft changed it first makes a quick render: small, rough, one to three minutes.
2. **Fix every flag.** Each one has `at` (when), `ours`, `theirs` and `fix`. Most are fixed with `set_word_edits`:
   - **text you can read**: nothing else matters until this one passes. Each place has its own fix. Leave a word or an effect out before you let two things touch.
   - **names**: a name that is not written the way they write it. Type it letter for letter: [words.md](words.md).
   - **clean letters**: a word whose letters ran together, with what to change. Why: [font-pairing.md](font-pairing.md), Clean letters.
   - **missing words**: put them on screen, or take away what covers them. `"covered"` means a graphic or B-roll card lies on top.
   - **word timing**: pin the title to the word it says.
   - **key words**: the word they are asked to write stands there 2 seconds, the biggest, with nothing over it.
   - **text density**, **no text**: `density: "dense"`, whole sentences in one `titleBuild:pile`.
   - **title size**, **colors**: set size or color on that word. A title that must stay where it is gets a `lock`.
   - **pace**, **transitions**, **cuts look right**: `cuts` on the words where the reference cuts, with the transition it uses there. Between the pace of two references is right.
   - It only asks for effects they picked (`studio_effect_pick`). Never add one to please a flag, and never tell them something they left out is missing.
3. **Watch what moves.** `studio_watch` with a card's number gives every frame of it, before any render: a card that stretches in, words that fly past, a drawn cut. A thing that is wrong for a quarter of a second is on no still. Read the sheets frame by frame.
4. **Draft and judge again** until `verdict` is `pass`. Change only what the flags name: each round is a version, and you can go back.
5. **Then** show the storyboard, and after the render judge the render too. The numbers go on the video by themselves: one with open flags says so on the page.
6. **A flag you cannot fix** (the footage, a missing effect): tell them which one, in plain words, and why. Never hide it and never call the video done.

`checks` with `ok: null` are for your eyes only, such as where each cut of the reference falls on your own words. `studio_review_draft` and `studio_review_render` put your frames next to theirs: read every sheet, because numbers do not see everything.

The quick preview has the same cuts, B-roll, effects and words as the render, small and with a rough cutout. Only the edge of the cutout is left for the real render.
