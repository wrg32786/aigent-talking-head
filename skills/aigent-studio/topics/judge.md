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
- **A list** line: its items held together on their spoken beats. Spoken lists reserve separate shoulder zones at one type size and use the tracked counting hands when available. Studio samples the picture under the words and prefers a dark, quiet area with at least 3:1 contrast. Each item lands within two frames of its noun onset. Earlier items hold until the shared exit before the next headline. The judge measures onset, exit and horizontal spread. Use the title field `listLayout: "column"` for an explicit request such as “one under the other”. Check the handoff frame for incoming words on outgoing lettering. Keep the group, filling its area (half the frame wide or more, not small in a corner), with no lead-in or caption over it.
- **The words of every line** on screen while it is said: at least 60% of the words that say something, in a caption or a title. A look that shows only some words does not take a line's words away.
- **The camera**: no push-in the plan did not ask for (a turn's punch-in, a focus zoom, a zoom or whip into a line, the reference's own framing, the camera plan). Under a page on the split nothing pushes in on the face.
- **A page on the split** shows the head of the page (its bar, its whole name, its picture), the same crop for the whole span, never a zoomed slice or its byline.
- **Every planned element** (a title, a graphic, a page, a B-roll shot) is on at least one still of the storyboard; Studio adds a still where one falls between them.

What Studio puts right by itself after a draft, before you see the board: the full stop off a big word, a push-in nobody asked for, the words of a line with nothing on screen (as captions). How: read the flag's `fix`; most are a title edit (`set_word_edits`: keep the hero in the title, let it stand alone, a list as `titleBuild:built-list`). When: every draft. Where: `get_storyboard` cards (`problems`), `signoff.fixFirst`. When they ask for a line another way than the plan has it (no title there, another big word), change the plan for that line first (`studio_plan_video` with that beat's fires or `plain`): the board follows the plan, so the plan says what they asked. A line made `plain` loses its titles. Their yes can come in the same call (`beats` and `message`): Studio makes the change, then records the yes to it (lap4a: the change was dropped and only the yes kept, so a dropped title still counted as missing). Avoid: drafting again to clear a flag before you showed them the draft (one draft for each go), moving the gold off the line's big word, setting a list as whole sentences.

A drift they chose on purpose is waived, one flag at a time (lap4a and lap4d: "go with small letters for now", "keep AWAY as is"). What: `waive_flag { card, drift, why, message }` keeps that one flag with their message and why; it goes in the notes, the card shows it as kept, and it blocks neither their sign-off nor the render, also in later drafts. When: they said so in the chat about that very thing. Where: only `check: plan` flags; text nobody can read is fixed, never waived. Avoid: waiving on your own judgment, or waiving a line they want another way: change the plan for it instead, which clears its flag.

The plan is checked on the render's own frames too (kit/plan-fidelity/rendered.cjs, lap5c: the board looked right, and the render had the page over his eyes, the name title half on the page and its stars still up over the next face shot). What: after every render the judge reads the finished reel, the person's face on frames across every page on the split and every title as the render drew it, and gives one row, `plan on the render`: `page-face` (the face rises into the panel or is gone under it), `title-edge` (a title across the panel's lower edge or the page's own top or foot), `title-ink` (a title on the page that reads under 3 to 1 against it on the frames), `linger` (a title that came with a page or a B-roll shot still up after that shot's cut). How: by itself; then the last step of the render (kit/plan-fidelity/refix.mjs) puts right what Studio can (the title ends at its shot's cut, every camera move leaves the page's span) and makes the render again once, so the person gets the fixed one as the newest version. When: every render, in Studio; `node kit/studio/judge.mjs --name <job> --on render` by hand. Where: `studio_judge_render` flags, `jobs/<job>/review/judge-<reel>.json`. Avoid: calling a render done while that row is open, and placing a title on a page by hand across its edge; when a flag stays after the second render, tell them what is left and fix it in the next draft.

Every cut the plan keeps plain is checked against what the render draws (kit/plan-fidelity/rendered.cjs, lap5d: a title's exit shrank the picture into a tilted card on two plain cuts, the board showed a slight shrink of the title only and the check of the render called it a cut). What: `cut-swap` (a title's exit of the whole reel took a plain cut; the render's log says "leaves by ..., which is the transition there") and `cut-moves` (on the render's own frames the whole picture moves on 4 frames or more round a cut planned plain; kit/judge_frames.py `moving`, a plain cut has none). How: by itself on every judge of a render and of the quick preview; before a render is handed over Studio takes that title's exit off (`exit: false`, so the cut is plain as planned) and renders again once. The quick preview draws every move the render draws at a cut (kit/studio/quick-render.mjs keeps such a cut inside one piece, with its titles), and the storyboard names the cut by that move with a still in the middle of it (kit/studio/board-preview.mjs cutsOf with the captions). Where: scene cuts whose own transition is a hard cut; a title's own exit, a glitch seam and a drawn transition the plan has are planned moves and no flag. Avoid: calling a render done while a `cut-moves` row is open; look at the frames round that cut and take off what moves there.

The camera leaves the plan's big word its room (kit/camera-plan, lap3b). How: after every draft and before every render, a push-in under a line whose big word stands above the head is held back until the top of the head is about a fifth of the frame under the app's top bar; the take is never zoomed out past itself. When: by itself. Avoid: pushing in on such a line by hand to match a reference; give the title the room instead.
A camera effect never pushes in under such a big word either (lap5c d8; kit/camera-plan keepOff). What: an effect that moves the picture (slow-push, lean-in, any effect the catalog marks camera) runs after the words were placed for the head as it was, so the head rose into DIRECTION and crossed it at the eyes; draft 9 was right only because the agent cut the push short by hand. How: the effects pass of every render and the storyboard keep each camera effect off the lines whose planned big word stands above the head, and off a page on the split: the longer part of its window stays, or it goes, with a line in the log saying so. A push-in held back by the camera plan is held back for real (it is rounded down, never back up to what it was). When: by itself. Where: `set_word_edits` effects and the effects Studio spreads. Avoid: a push on the line of a big word above the head; put it on a line whose title stands elsewhere, or on none, and tell them when one they asked for is left out.

## A sound ask covers every sound, and the render check hears the mix

- **What happens:** the person's sound ask ("no whooshes", "no sounds": Studio's sounds off; "only on cuts": sounds on cuts) is kept in the edit (cut.json `locks.sfx` false, `sfxClicks` false), and the mixer that makes every copy of the reel (`kit/assemble.cjs`: the plain reel, the effects copy, each size, the cloud's sound) leaves out every cue it does not allow, whatever brought it: the cuts' and words' own sounds, a copied look's, a reference's, the sound map's, and the cues of the effects pass, which come to the mix in their own file and are never written into cut.json any more (lap5f: after "no whooshes" the moody effect added two sparkles at 0:00 and 0:07, and the copied look's whoosh at 0:06 was in the plain reel). Each mix keeps a record beside the video (`reel-vN.sounds.json`: what went in, what was left out and why), and after every render the judge's `sounds` row reads it: an added sound the ask does not allow is flagged with its time and where it came from, and the chat says "a sound you did not ask for". `kit/sound-rule.cjs`, `kit/fx.cjs`.
- **When:** by itself, on every mix and after every render.
- **Where:** every added sound. The voice, the music bed and a clip's own sound (a testimonial) are not added sounds; "music low" is the bed's level, the same in every copy.
- **Avoid:** handing over a render whose `sounds` row fails: render again (the mixer leaves those sounds out now) and say so in plain words. Never tell them a sound is good: you cannot hear it. Never call the effects copy free of sounds without its record.

## One right file: the reel of a version is its effects copy

- **What happens:** when a render runs the effects pass, the reel of that version is `reel-fx-vN.mp4` (the reel with the effects on, the complete one), and it takes the version of the reel it adds them to (`reel-v2.mp4` gets `reel-fx-v2.mp4`; before, the effects pass counted on its own, so `reel-fx-v1` could sit beside a newer `reel-v2`). Wherever files are listed (the Render step, the Outputs library and `list_outputs` `reel`, Post) the plain copy beside it is "Without effects", never the reel. A Studio reply that names the plain copy beside its effects copy is refused with the one file to name, unless the person named that file themselves (lap5f: the agent handed over both, one darker than the other). `kit/studio/sizes.mjs` (reelOf, labelIn, plainNamed), `kit/exports.cjs` fxFileOf.
- **When:** by itself, on every render with effects, and on every reply.
- **Where:** every list of finished files, and the Studio chat. The 4:5 and square sizes are made from the edit, without the effects pass.
- **Avoid:** naming two files for one reel. Since the grade and the sound ask are the same in every copy, the effects copy differs from the plain one only by its effects: say "your reel" and give its one name.

### Caption reading size

At 1080 × 1920, Studio keeps a caption’s lowercase **x** at least **28 px** high. Reference 2’s gold lowercase letters measured about 22 px at 12, 30 and 40 seconds. The borrowed caption at 8.6 seconds in lap5f measured 20–21 px. These are heights of the gold letter bodies on decoded frames scaled to reel size, excluding ascenders, descenders and shadows. The 28 px floor keeps the reference’s compact style with some room for phone reading.

Classic, pill, bold and karaoke captions wrap at whole words and move clear of the face at reading size. For single-word, kinetic and custom text captions, Studio measures the fonts used by the spoken words and reserves enough space for the smallest one. The storyboard’s text check measures the drawn font after layout scales it. A sustained undersized caption is flagged with its words, time and measured x-height.

The title safe-area row checks the drawn words on every sampled frame, including entrances and titles moved by the planner. The final layout fits the measured title as one block within the export margins, opening grid crop and button rail. Older renders are checked using their saved word boxes.

For a teal grade selected directly or supplied by a saved reference look, the look carries the source mean luma and shadow tint. Studio tests grade strengths on cropped take frames and adjusts darkness toward the reference. The judge compares the rendered frame log against the chosen grade and flags a picture more than 15% brighter.

For continuous word piles, Studio counts simultaneous groups on frames with title ink and compares their average with the selected kinetic reference. Each group arrives on speech and stays through the sentence or cut, with at most four visible. The placement pass tests the face, preceding groups, captions and the posting rail.

For a contained landscape insert, Studio keeps the sharp source low over a darkened, blurred cover of the whole clip. A narrow feather joins the sharp panel to the extension. The landscape extension streaks row measures sustained directional edges in the top, foot and side bands on decoded frames. Small captions use the lower third of the sharp image. The contrast reader samples that same part of the source. The render judge measures detail in the bottom 30% on each encoded insert frame, excluding caption ink, and checks the caption against the sharp panel and its surrounding pixels.

### Brush payoff

A phrase with one brush emphasis reserves its setup, brush word and completion together. The brush lands on the rise into the strongest sustained syllable at least 1.6 times the supporting ink height. An article lands with its noun. A preceding name in the same section stays smaller. The judge checks the hierarchy and ink clearance on drawn frames, and reads list contrast and texture from the encoded picture.

### Talking-head framing

On a Studio speech edit, the camera planner looks inside sentences for a turn and cuts to a face-centered closer view. It measures the source face, limits the crop to available resolution, and opens back out for a list or stack. The graded base contains these crops before Studio tracks the face and places the text. The cloud worker uses this same base. The framing judge measures scale and scene changes in decoded frames and reports the longest uninterrupted talking-head view in seconds, excluding inserts and the end card. The target is 3.5 seconds.

### Caption bands and the final ask

Studio samples the graded picture beneath small captions and fits consecutive phrases from the same take and section to a common baseline. It checks contrast and texture alongside the tracked face, hands, page panels and other lettering. The encoded-picture judge reports the words on busy patches. The baseline row reports changes in height.

When a timed brush payoff continues into a short article-and-noun caption, the title takes ownership of those exact transcript words. The completion shares the headline’s case and sits directly below the accent. The grouping row checks its size and distance. Studio gives the CTA key first choice of clear space and fits the opening claim and named labels beneath its measured height. The judge compares the settled word heights and checks the ground behind the headlines.

### Placement edits

Use a native title for a replacement on a card. A replacement inherits matching word treatments, including the accent face and hero size. A card title can supply `size` in pixels and `lock: {at: [x, y], width}` in frame fractions. Per-word placements and sizes in a word edit follow the same precedence. An HTML title can use `data-role="hero"` or `data-role="brush"` to inherit the current look. Explicit CSS takes precedence.

The layout reserves authored lettering before placing other words. The **authored placement disagreements** row reports conflicts with the face, another title or a posting margin. Change the saved placement when the editor requests a move.

### Caption handoffs and readable words

At a new headline, the outgoing caption clears on the change frame. A short
prefix left by a title edit reads together before that cut. Words spoken during
the new headline can use a separate band above or below its ink, clear of the
presenter. A quiet baseline is a preference within that available space.
An automatic brush payoff keeps its setup, emphasis and completion close.

The judge checks the exported picture against each frame's lettering. It
reports the count of frames where small captions share a headline band, the
shortest consecutive run of readable frames, and the fraction of transcript
occurrences with visible ink. The targets are zero, eight frames at 24 fps,
and 100% respectively. A disagreement with an authored position stays in the
report for the editor to resolve.
