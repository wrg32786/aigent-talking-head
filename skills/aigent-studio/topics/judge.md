# The judge: every flag fixed before they see it

Read this when a draft is ready, when a video has flags, or when they say something looks off.

`studio_judge` is measured, not felt. It looks at every frame of your video and of each reference, and says pass or fail with numbers and times. Nothing from memory, nothing from how it should look.

1. **After every draft:** `studio_judge`. When the draft changed it first makes a quick render: small, rough, one to three minutes.
2. **Fix every flag.** Each one has `at` (when), `ours`, `theirs` and `fix`. Most are fixed with `set_word_edits`:
   - **missing words**: put them on screen, or take away what covers them. `"covered"` means a graphic or B-roll card lies on top.
   - **word timing**: pin the title to the word it says.
   - **key words**: the word they are asked to write stands there 2 seconds, the biggest, with nothing over it.
   - **text density**, **no text**: `density: "dense"`, whole sentences in one `titleBuild:pile`.
   - **title size**, **colors**, **text on the face**, **text on text**: set size, color or place on that word.
   - **pace**, **transitions**, **cuts look right**: `cuts` on the words where the reference cuts, with the transition it uses there.
3. **Draft and judge again** until `verdict` is `pass`. Change only what the flags name: each round is a version, and you can go back.
4. **Then** show the storyboard, and after the render judge the render too. The numbers go on the video by themselves: one with open flags says so on the page.
5. **A flag you cannot fix** (the footage, a missing effect): tell them which one, in plain words, and why. Never hide it and never call the video done.

`checks` with `ok: null` are for your eyes only, such as where each cut of the reference falls on your own words. `studio_review_draft` and `studio_review_render` put your frames next to theirs: read every sheet, because numbers do not see everything.

The quick render leaves out the effects the last pass adds, and its cutout is rough. Judge those on the real render.
