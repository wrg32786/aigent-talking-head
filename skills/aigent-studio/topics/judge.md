# The judge: every draft shown, with what is still off

Read this when a draft is ready, when a video has flags, or when they say something looks off.

`studio_judge` is measured, not felt. It looks at every frame of your video and of each reference, and says pass or fail with numbers and times. Nothing from memory, nothing from how it should look.

1. **After every draft:** `studio_judge`. When the draft changed it first makes a quick render: small, rough, one to three minutes.
2. **Fix every flag.** Each one has `at` (when), `ours`, `theirs` and `fix`. Most are fixed with `set_word_edits`:
   - **text you can read**: nothing else matters until this one passes. Each place has its own fix. Leave a word or an effect out before you let two things touch.
   - **names**: a name that is not written the way they write it. Type it letter for letter: [words.md](words.md).
   - **a title that is not in the plan**, **a brush word that covers what it lies on, or the head**: [words.md](words.md), Only the titles of the plan, and A brush word over a bold word.
   - **clean letters**: a word whose letters ran together, with what to change. Why: [font-pairing.md](font-pairing.md), Clean letters.
   - **missing words**: put them on screen, or take away what covers them. `"covered"` means a graphic or B-roll card lies on top.
   - **word timing**: pin the title to the word it says. Its `at` names each word, late or early, and the note Studio writes in the chat names them too ("Comment" comes up 0.33 s after you say it). A title already comes up on its first word by itself: after every draft and before every render one that something pushed later starts on that word and the title before it hands over, and the beat never moves a title past its first word (kit/word-onset, kit/beats.cjs; lap3). So a flag that stays is a title on other words than it says, or one with no times for its words: give it `say` on its own words.
   - **key words**: the word they are asked to write stands there 2 seconds, the biggest, with nothing over it.
   - **text density**, **no text**: `density: "dense"`, whole sentences in one `titleBuild:pile`.
   - **title size**, **colors**: set size or color on that word. A title that must stay where it is gets a `lock`.
   - **titles that stand still**: let some come in with a move, and under a kinetic reel put word clusters on as many lines as it says: [words.md](words.md), Word clusters from a kinetic reel.
   - **pace**, **transitions**, **cuts look right**: `cuts` on the words where the reference cuts, with the transition it uses there. Between the pace of two references is right.
   - It only asks for effects they picked (`studio_effect_pick`). Never add one to please a flag, and never tell them something they left out is missing.
   - What they picked stays in. A change that takes a picked effect out of the video (the line behind the head, the slow camera move) is refused: ask them first, with the reason, then send it again with `theySaid` and the id of their answer.
3. **Watch what moves.** `studio_watch` with a card's number gives every frame of it, before any render: a card that stretches in, words that fly past, a drawn cut. A thing that is wrong for a quarter of a second is on no still. Read the sheets frame by frame.
4. **Show them the draft** with what is still off, in plain words, and what you would change. Fix every flag in the next draft when they say go, all at once: one draft for each go, never a redraft they did not see. Change only what the flags name: each round is a version, and you can go back.
5. **The storyboard is ready** when nothing is open; after the render judge the render too. The numbers go on the video by themselves: one with open flags says so on the page.
6. **A flag you cannot fix** (the footage, a missing effect): tell them which one, in plain words, and why. Never hide it and never call the video done.

## When the quick preview cannot be made

- **How:** Studio counts it by itself. The first time `studio_judge` stops with the reason: read `get_task_log`, and fix it only when the cause is in the edit (a file that is gone, a clip that will not open).
- **When:** the second time in a row Studio tells the person in the chat, once, and `studio_judge` answers `preview: "failed"` with what to do. Your next draft is refused until they have written back.
- **Where:** the storyboard. Walk them through it as it stands: every card, the text problems that are still open, and that timing and sizes are not measured yet.
- **Avoid:** drafting again to get round it, leaving out an effect to see if it helps, and waiting in silence. A preview that fails is said, never worked round.

`checks` with `ok: null` are for your eyes only, such as where each cut of the reference falls on your own words. `studio_review_draft` and `studio_review_render` put your frames next to theirs: read every sheet, because numbers do not see everything.

`cut sense` is one of them: a cut the edit put in that lands inside a thought, a change of framing too small to read as a new shot, a line busier or flatter than it feels, a reel with more than one change a second. Each has `at`, `what` and `fix`. They are warnings from [the editing rules](../../../video-ai-skills/in-the-blink-of-an-eye/SKILL.md), never flags: fix one in your next draft when it makes the line better, and never hold the storyboard or a render for one.

`edit sense` is another, from [Edit Better](../../../video-ai-skills/edit-better/SKILL.md): a reel that opens late or on a warm-up, shots that all run as long, cuts that march on the beat, music too loud under the voice, a title that goes out a moment before or after a cut, words on screen that are not said while they talk, a caption over two lines, transitions on many cuts or in the middle of a line, a finish that changes mid-line. The same: `at`, `what` and `fix`, warnings only. What the person asked for, or a reference they copy, wins.

`type sense` is the third, from [Designing with Type](../../../video-ai-skills/designing-with-type/SKILL.md): two faces that are near twins, an accent too close to the big word, a face set for a job it is not drawn for, more than two fonts and one accent, a word almost as big as the big one in its colour, a title hardly bigger than the captions, big letters set tight or spread, small capitals run together, the lines of a title that drift apart or crowd, a line too long for a phone, and a moment still hard to read on the picture after Studio darkened it. The same: `at`, `what` and `fix`, warnings only, read from what the draft drew (`shown.json`, `lockups.json`) and a render's contrast (`legibility.json`). The same note carries four more, from [Typography Principle](../../../video-ai-skills/typography-principle/SKILL.md) and [Visual Design](../../../video-ai-skills/visual-design/SKILL.md): `two leads` (a title and a graphic, or two titles, up together with big words a small step apart), `near colours` (two colours of the words that almost match, such as two golds), `many colours` (more colours with a hue than a key colour and one accent) and `same lightness` (two touching words of a title in colours of about one lightness). Fix them as those skills say: bring the second thing in after the first, draw the near colours in one, keep one key colour and one accent.

The quick preview has the same cuts, B-roll, effects and words as the render, small and with a rough cutout. Only the edge of the cutout is left for the real render.

## The plan check: the board follows the plan

What: after every draft, and again in every render, Studio holds what is drawn to what the plan says for each line (kit/plan-fidelity). It reads the words as they are really drawn, frame by frame, and the cut, the B-roll and the stills. A drift is a flag on its card (`check: plan`, with `drift`, `what` and `fix`): the storyboard is not ready and nothing renders while one is open.

- **The big word** of a line with a title: on screen while it is said, at least 5.5% of the frame high and bigger than the words round it (its brush word laid over it, and letters still coming in, are no words round it: lap4a, AWAY over TWO WEEKS kept the board from being ready), in the free area above the head or beside it (never low on the chest; the ask may stand on the chest), in capitals when the reel's hero style is capitals (also a name: the hero style wins over how the name is written, and a name they write in capitals in their own title stays so), once (no second copy above it), and without the full stop of the sentence.
- **A list** line: its items together, one under the other, filling its area (half the frame wide or more, not small in a corner), with no lead-in or caption over it.
- **The words of every line** on screen while it is said: at least 60% of the words that say something, in a caption or a title. A look that shows only some words does not take a line's words away.
- **The camera**: no push-in the plan did not ask for (a turn's punch-in, a focus zoom, a zoom or whip into a line, the reference's own framing, the camera plan). Under a page on the split nothing pushes in on the face.
- **A page on the split** shows the head of the page (its bar, its whole name, its picture), the same crop for the whole span, never a zoomed slice or its byline.
- **Every planned element** (a title, a graphic, a page, a B-roll shot) is on at least one still of the storyboard; Studio adds a still where one falls between them.

What Studio puts right by itself after a draft, before you see the board: the full stop off a big word, a push-in nobody asked for, the words of a line with nothing on screen (as captions). How: read the flag's `fix`; most are a title edit (`set_word_edits`: keep the hero in the title, let it stand alone, a list as `titleBuild:line`). When: every draft. Where: `get_storyboard` cards (`problems`), `signoff.fixFirst`. When they ask for a line another way than the plan has it (no title there, another big word), change the plan for that line first (`studio_plan_video` with that beat's fires or `plain`): the board follows the plan, so the plan says what they asked. A line made `plain` loses its titles. Their yes can come in the same call (`beats` and `message`): Studio makes the change, then records the yes to it (lap4a: the change was dropped and only the yes kept, so a dropped title still counted as missing). Avoid: drafting again to clear a flag before you showed them the draft (one draft for each go), moving the gold off the line's big word, setting a list as whole sentences.

A drift they chose on purpose is waived, one flag at a time (lap4a and lap4d: "go with small letters for now", "keep AWAY as is"). What: `waive_flag { card, drift, why, message }` keeps that one flag with their message and why; it goes in the notes, the card shows it as kept, and it blocks neither their sign-off nor the render, also in later drafts. When: they said so in the chat about that very thing. Where: only `check: plan` flags; text nobody can read is fixed, never waived. Avoid: waiving on your own judgment, or waiving a line they want another way: change the plan for it instead, which clears its flag.

The camera leaves the plan's big word its room (kit/camera-plan, lap3b). How: after every draft and before every render, a push-in under a line whose big word stands above the head is held back until the top of the head is about a fifth of the frame under the app's top bar; the take is never zoomed out past itself. When: by itself. Avoid: pushing in on such a line by hand to match a reference; give the title the room instead.
