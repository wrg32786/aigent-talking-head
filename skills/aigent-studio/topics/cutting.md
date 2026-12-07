# Choosing lines, clips and highlights

Read this when they talk about what to keep, how long it should be, pacing or clips. These are the steps of the older page (/classic); on the chat page you do them with the same tools.

## The Cut step

The Cut page has three layers and uses only these words: **Raw take** (the full take), **Best lines** (every line, the ones we recommend marked Best) and **Clips** (lines stitched into the full edit and the short clips, each with Play and a tick to keep it; the kept clips move on). Use those words with the user. The tools keep their names: a line is a piece in `get_pieces`, the user's own clip is the Combo, our suggested clips are the candidates or cuts, and a clip you stitch from lines is a bite.

**Highlights on Start.** When the user drops a long talk or podcast (about 3 minutes or longer), find complete moments with `find_highlights` (it transcribes locally if needed), read them with `get_highlights`, and send your scores with `score_highlights` (`id` or `start` and `end`, a 0 to 100 score and a short reason). Times snap to sentence ends. `pick_highlights` extracts the ticked ones as the take and moves on to Cut. Do not post anything. The local rules are the fallback when you do not score them.

**The point of the video.** The user can write one line in "What's the point of this video?" at the top of Cut (and on Start when they pick Copy the look). `get_edit`, `get_cuts`, `get_pieces` and `studio_get_state` return it as `point` (empty when they left it blank); set it with `studio_set_selections` and `point` when they tell you in chat. Use it whenever you pick lines, clips or a hook: prefer the parts that serve it, and say so in your reason. `fits: true` in `get_pieces` marks the lines our rules think serve it ("Fits your point" on the page).

**Pacing** is one control on Clips: Natural, Tight or Very tight. It takes out quiet between words and never cuts a word. `get_cuts` returns it as `pacing`; set it with `studio_set_selections` and `pace: { tighten: "off" | 0.45 | 0.25 }`.

**Where to cut, and how much.** A cut lands where a thought ends, the framing changes clearly or not at all, calm lines hold and heated ones move: [In the Blink of an Eye](../../../video-ai-skills/in-the-blink-of-an-eye/SKILL.md) has the rules and why. Studio ends each storyboard line at the end of a thought by itself, and `studio_judge` says where a cut breaks one (`cut sense`).

**How intense, and when.** The picture's intensity follows the argument: a hook may spike, then a calm setup, a build, a peak at the payoff, and a quiet close. [The Visual Story](../../../video-ai-skills/the-visual-story/SKILL.md) has the graph, the seven components and the list to walk before you render.

**A reason for every cut.** Each join needs a cue and new information; jump cuts are a style when they are clearly meant, J and L cuts let sound lead or linger, and a dissolve or fade is a choice with a meaning, not a rescue: [Grammar of the Edit](../../../video-ai-skills/grammar-of-the-edit/SKILL.md). Where a cut lands, and how many to use, stay with In the Blink of an Eye and Edit Better.

**Motion in the frame, and on the card.** Ease every title and card move (linear feels mechanical); type can keep its own rhythm over cuts beneath it; stills gain depth from layered planes and a slow camera drift, with a faster move only at the change: [Motion Design Toolkit](../../../video-ai-skills/motion-design-toolkit/SKILL.md). Where to cut, and J and L cuts, stay with In the Blink of an Eye, Edit Better and Grammar of the Edit. Sound planned with the motion, including a visible rhythm with the sound off, is in that skill too; the mix under the voice stays with Edit Better.

The user picks what to make from a take: format, length, full edit or clips or both, organic or ad. `set_output` changes it when they ask in words ("make five 30 second clips for an ad"). When a Studio message says "Pick the cuts for ...", read `get_cuts` (the transcript as numbered sentences with times, and the rules' candidates), pick the strongest parts for that goal (a hook in the first 1 to 2 s; for ads a clear call to action at the end; for organic shorts an ending that loops), and send them with `set_cuts`: time ranges in seconds, a 0 to 100 score and a short plain reason each. Sentence times are enough: Studio moves each edge to the quiet in the audio after the last word (or before the first), so no word is clipped and no breath is left hanging. They show on Clips, where the user plays, ticks and trims them; `render_cuts` renders the kept ones when they ask (`file: true` only saves plain clips). In the page nothing renders on Cut: Draft on the Review step makes one reel from the kept clips (cuts in order, then bites), and Render on the Render step can also make each clip its own reel (`studio_run` with `exports: { clips: true }`) or a plain clip (`plain: true`). Read `get_edit` first to see what the next draft uses. For a long recording, when they ask you to pick clips from the lines, read `get_lines` (every line with its number, times, text, keep and a retake or fragment hint), mark retakes with `keep: { n: false }`, and send `set_bites` with named bites of line numbers in the order they should play: one complete thought each, a strong first line, the call to action last for an ad. Add `clean: true` for one clean take of every kept line. Your bites show on Clips with your name, and `render_bites` renders them. A message that says "Adapt the script" asks you to rewrite it for their topic in the same structure, run script-craft and the humanizer on it, and save it with `write_script` as a new script.

## Lines and the user's clip (pieces and the Combo in the tools)

On Best lines every transcript line has a group: hook, story, tip, proof, list, cta, aside or retake. The tools call a line a piece and the user's own clip the Combo; the page says "lines" and "Your clip", so say those to the user. Read them with `get_pieces`, which also returns the topics (a few themes of two or more words that filter the lines) and `best` (the lines we would pick). When the user asks you to build the reel, `set_combo` with the ids in play order and one short reason each (no em dashes), or `choose_combo` for Studio's pick. The user's own clip drafts and renders ahead of the other kept clips. Lines are whole, with edges on the audio's quiet, so a clip never cuts a word: tighten by dropping or reordering lines or by changing Pacing, never by trimming one. `list_outputs` lists every rendered version with the look, length, pieces and files that made it; `reopen_reel` edits one again.

## The planned ending is never cut away

- **What happens:** the first cut keeps every line of the plan and, in a take of up to two minutes, the last line said (lap4a and lap5c: "Comment SUCCESS", the planned ending, is half a second long, so it was read as a fragment and fell under the shortest line Best lines kept; the cut stopped at 13.3 s). A whole ask said fast is no fragment, the ask is in Best lines however short it is, the full edit ends on the last line, and a line of the plan that the kept part left out is added back in its place (kit/studio/kept-lines.mjs, on the pieces of every draft).
- **When:** by itself, on the Cut step and on every draft.
- **Where:** the full edit and the pieces a draft is made from; the plan and the storyboard follow.
- **Avoid:** working round a lost ending with `keepEnds`; and a line they set aside or marked a retake on Best lines stays out, so when they want the ending gone, set it aside there.

## Dead air

- **What happens:** after every draft Studio looks for pauses of a second or more with nobody talking, where a take ends or between two words. It tells the person where they are, once, in plain words, and offers to trim them. `get_storyboard` has the same as each card's `deadAir`.
- **When they say yes** ("trim the pauses"): a pause between words goes with Pacing, `studio_set_selections` `pace: { tighten: 0.45 }`. A pause where a take ends is footage after its last word: end that take there (`set_cuts`, or `keepEnds: false` when they had asked to keep the ends and now say otherwise). Then draft again and say how much shorter the video is.
- **Where:** nowhere on screen. A pause the person keeps on purpose (a beat before the ask) stays: ask when it is the only one.
- **Avoid:** trimming without their yes, cutting into a word, and bringing it up again when Studio said it and nothing changed.

## The last seconds

- **What happens:** the closing title stands for two seconds. The picture behind it is the take running on after the last word, without its sound. It is never one frame held still.
- **When:** on every render, quick preview and storyboard. Where a take really ends is measured when it is dropped in.
- **A file that is damaged or stands still at its end:** the reel ends on its last good frame. `get_transcript` then has `tellThem`: say it in your next answer and ask if they have the original file, because the closing title has less time.
- **Avoid:** holding the last frame, slowing the end down or adding seconds (`tail`) to get more time.

## Every take is read by itself

- **What happens:** every take that lands is transcribed in the background, one at a time: the take the clips come from first, then the others in the order they were added (kit/studio/tx-queue.mjs). A take that waits its turn behind another read, a draft or a reference shows as `queued` in `get_transcript`.
- **When:** as soon as footage lands, and again when a read, a draft or a reference read ends. Not for footage marked already trimmed, and not for a video opened again with its draft.
- **Where:** nothing on screen but the Transcript panel and the chat line that the words are being read.
- **Avoid:** switching the take to cut (`set_output source`) or asking for clips only to start a read: a take that says `queued` is already in line. In Loop 4d two of three takes were read only after the agent did that, twenty minutes in.

## Blends at a cut are real frames, or a hard cut

- **What happens:** a blend at a cut (crossfade, dissolve and the other named transitions) is made of real frames: the shot before goes on past its out point, read from its own file, for as long as the blend plays after the cut (kit/handles.cjs). It never holds its last frame still while the voice runs on (fleet 12: for 0.3 s after each cut the mouth was a frozen frame over new words). A shot whose file ends at the cut has no such frames: that cut is hard, and the build log says so ("cut at 2.40 s: no picture past the shot before for a crossfade, so a hard cut").
- **When:** every draft, preview and render. By itself Studio blends a single take only where the hook and the call to action meet the rest, and two or more takes where the topic or the take changes (between two pieces of one take a blend would show what was cut out). A pace or a timing the person picks (`transitionsWhen`: every-cut, topic, hook-cta; null hands it back) wins, and a reel copied from a reference keeps its own seams. A timing taken back brings every seam back, and the log names the seams it made plain.
- **Where:** cuts between pieces of the take. A title's exit keeps its own way, and B-roll has its own entrances.
- **Avoid:** adding seconds (`tail`) or slowing a clip to make room for a blend, or turning on every cut to get blends back on a single take: a hard cut with the punch is what the reels we copy do between pieces of one take.

## A cut that moves them in the frame

- **What happens:** a cut pinned to a word (`set_word_edits` cuts) can frame the shot that starts there: `zoom` (1 is the take as filmed, up to 1.6) and `punchX`, `punchY` (0 to 1, where the window sits), with or without a transition (fleet 24: Will wanted cuts that move him to different places in the frame, with the words on the open side). With no cut near the word, the shot is cut there. Taking the edit back puts the shot as it was, and it stays on its words after a new cut (kit/cut-frames.cjs, kit/word-edits.cjs).
- **When:** when they ask for the person on one side so a title or graphic has room on the other, or for a punch on a line.
- **Where:** the shot after the cut, until the next cut.
- **Avoid:** two cuts in a row with the same frame (it looks like a glitch), and more zoom than the take holds sharp. Check the face stays in the frame on the storyboard.

Studio measures the picked references in seconds per shot. In a continuous take it alternates the framing on phrase starts, protects the headroom of titles and the page split, and checks for a view held longer than twice the chosen reference average.

On a captured page, Studio measures the text rows after the crop and checks them alongside the moving title on every frame. It keeps one caption position through the phrase and reports any remaining touch.

When the person picks plain cuts, or selects reference effects without a transition, Studio carries hard cuts through the draft and export. The judge checks the selected seams and their encoded frames for transient transition ink.
