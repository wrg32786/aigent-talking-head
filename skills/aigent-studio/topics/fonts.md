# Match the fonts and colors of a reel

Read this when a reference is broken down, and when they say a font or a title color is wrong. Which fonts go together and why is [font-pairing.md](font-pairing.md).

Nobody names a font. You see the words in the frames, Studio measures them, and you decide. Do it for every reference of every video, before the first draft.

## 1. Find the words

Go through the frames and note each kind of title word. Pick two or three words of each kind, on frames where they stand still.

| Role | What it is |
| --- | --- |
| `hero` | the big heavy word |
| `accent` | the brush, script, marker or italic word, alone or laid over the big one |
| `sub` | a clean line under the brush word |
| `small` | the other words of a title |
| a name of your own | another kind of word: `condensed`, `italic` |

One font to a role. A brush word and a rounded italic are two roles, not one.

**Where a brush word lies on the big word, give both words from one frame that has both.** Sample the interior of each face separately so the brush and its edge do not tint the big word.

## 2. Match them

`studio_match_font { ref, words: [{ t, box, text, color, role }] }`. The box is tight round one word. The text is exactly what is written, with the same capitals. Do what `fix` says, and call again for that role.

Then **Read the picture in `look`**. Each row has the reel's word and our four nearest, drawn with the same letters. The numbers measure stroke weight, width, x-height, slant and how ragged the edges are. Your eyes have the last word. Look at:

- How heavy it is, and how wide.
- Smooth or rough. A dry brush has torn ends and streaks. A smooth round marker is never a match for it.
- Upright or slanted.

Another one is closer: `pick: { accent: "kristi" }`. None of ours is near: name two or three open fonts of Google Fonts that look like it, `fetch: ["Mansalva"]`. Studio gets them with their license and compares them too. Say honestly how near it is: `matched` is the same or nearly, `close` is the same kind, `guess` is not near.

## 3. Show it

The pair is in the next draft by itself, in every title of the video. `leftOut` lists what else the reel has: a video has two fonts and one accent.

When every reel is matched, call `studio_color_pick` with nothing. It puts one question in the chat: the reel's title next to theirs, why the pair works, other pairs to swap it for, and the colors to choose from. Wait for the click or the answer. The same picture is on the storyboard.

**The colors are always in that question.**

- **What happens:** the swatches are there in every mode of the reference: copied (Recreate, Copy the look) or borrowed from (a few parts, which is how a new video starts its references), from each reel, their saved styles and their own footage (`kit/studio/palettes.mjs`). Their pick is taken in both modes and the next draft has those title colors (`--title-colors`). lap5d and lap5e: on a borrowed reference the question went out as the fonts alone, twice, a pick was refused, and the agent was told their colors were picked already.
- **When:** by itself, every `studio_color_pick` with nothing; until they pick, `studio_match_font` says the question asks them.
- **Where:** one chat message, the fonts as a picture and the colors as swatches under it.
- **Avoid:** asking the same question again for the colors (it already has them), and calling `studio_color_pick` again after "keep those fonts": pass their answer with `message`.

**A pair has a name people can say.**

- **How:** the question calls each pair by its fonts and by where it is from: "Poppins Italic + Kristi (from DfcnXbpOozx)", "Oswald + Protest Revolution (Trail map)".
- **When:** they answer in words ("the trail map one", "the ones from the first reel"): pass what the question calls that pair as `fonts` ("Trail map", "DfcnXbpOozx"), with `message`. The name of the reel, the name of the pair and the fonts themselves all work, and so does the id in the tool's answer.
- **Where:** the chat, and every answer of yours about fonts.
- **Avoid:** an id in anything they read (`reel:...-mp4`, `rugged`). Say the fonts, or the name.

Two reels: the pair comes from the one that lays its brush word over its big word. The other reel's pair is the first one they can swap to. A reel that lays a brush word over a big one gives its pair also when the reference only guides the video and its look is not copied: that pairing is what people pick it for (lap1 led with a pair picked from the words). What the person chose still comes first.

## When they say a font is off

Match that role again from a better frame, or `pick` another one from the picture. Draft, and look at the storyboard preview next to the reel before you answer.

## A font that was fetched

- **What happens:** a font you had fetched is in the list of picks with all the others, as `fontFace:` and its name, and says when and where to use it like every other one: its kind, the role it fits, what goes with it, what to avoid and the reel it was fetched for. `studio_effect_catalog { kind: "fontFace" }` has it.
- **When:** a reel they copy has letters none of ours comes near, and the picture in `look` shows the fetched one is nearer. Only then.
- **Where:** one role of that video. A brush or a script is the accent word, never more. A plain heavy face is the big word or the line under it. The pair it makes is in the next draft by itself.
- **Avoid:** a video that copies no reel with such letters: our own pairs are measured and each has a reason ([font-pairing.md](font-pairing.md)). Fetching one to have more to choose from. And counting on it elsewhere: it is on this computer only, so a look or a style saved with it needs it fetched again on another one.

The trained eye also keeps a few look-alikes in the kit, so you do not have to fetch them: Instrument Serif Regular for upright newspaper headlines (pair it with Instrument Serif Italic and Inter Tight: `editorial-page`), Plus Jakarta Sans Italic for a heavy slanted hook (pair it with Plus Jakarta Sans upright: `jakarta-italic`), and Hanken Grotesk for a clean mid-weight grotesk next to either of those. They are in `kit/fonts/faces.json` with the others.


## A thin brush is drawn as heavy as the reel's

- **What happens:** the brush word of a title (the red word laid over the big one) is drawn as heavy as the brush of the reels it is from, in its own color: its strokes are made thicker until they measure about a sixth of its capital height, never more than a tenth of the capital height thicker, so the shape and the rough edge of the face stay. A brush that is heavy already stays as it is, and a script (a joined handwriting face) is never made heavier (kit/brush-title.cjs).
- **When:** by itself, on every draft, quick preview and render, for any brush face of the video. Loop 4e: KEPT, MISSED and AWAY in a dry brush drew strokes of 10 to 16 px where the second reel draws 19 to 23.
- **Where:** every word set in that brush face, titles and captions alike.
- **Avoid:** an outline, a glow or a darker edge to make a brush word stand out: it is weight, in the word's own color. Do not swap the brush face for a heavier one only to make it thicker: the face was matched to the reel's shape.

## A capital I as the font draws it

- **What happens:** every capital I is drawn as its font has it. Studio adds nothing to a letter by itself (fleet 28: "the I in AIgent is fine as the font prints it"). Two short serifs on an I inside a word, so AIgent cannot read as Algent in a sans face, come only when the person asks: `studio_set_selections` with `serifI: "on"` (the reel flag `--serif-i on`, captions.js `serifI: true`); `"off"` or `null` takes them away again, on the draft and on the render.
- **When:** only on their ask, on every draft and render after it. Even then a face whose I is no plain bar gets none: the I is measured, and one whose ink fills less of its box than a plain bar (the slab serifs of Red Hat Mono, a script loop such as Mr Dafoe, an italic) is left as it is (kit/overlay.html `bar()`).
- **Where:** captions and titles of that video, in any face whose I is a plain bar. A word that starts with I, a word of four or more capitals, and a capital before the I in the title face stay plain.
- **Avoid:** turning it on for a brand word without being asked, or to fix a face that looks wrong (change the face instead). Never draw the serifs by hand in a scene.

## One font pair per video

- **What happens:** a video is set in one font pair. A pair picked on Text and graphics (or with `studio_set_selections` picks `font:<id>`) replaces the one picked before, and the draft carries only that pair, so the titles and captions keep one type system from the first second to the last (fleet 6: with several picked, every title took the next pair and the look changed section by section). A video saved with several still drafts in one: the newest.
- **When:** every draft. The pair the agent chooses (`fontPair`) works the same way.
- **Where:** all titles and captions. A cycle of pairs (`window.FONTSETS`) is drawn only when a look asks for it by itself, as the one-word look does with its three.
- **Avoid:** picking a second pair to "add variety": change the accent word's face (`fontRoles`) or the title effect instead.

## A script keeps the room between its words

- **What happens:** a script whose letters reach past its own space gets more room between words, set per face in kit/fonts/faces.json as `wordSpace` (in em). Mr Dafoe has 0.36 em (fleet 57: its own 0.25 em packed "Start for just" into "Startforjust"; Higgsfield's v4 measured about 0.4 em). The room is the face's own space or that, whichever is wider, wherever the face is the script of a lockup.
- **When:** every draft and render, by itself, for a face that has it.
- **Where:** the partner and accent words of lockups set in that face.
- **Avoid:** adding spaces to the text to spread a script: the words are said that way and the subtitles keep them. Give a new script face its own `wordSpace` when its words run together.

## A script whose capital I is a loop

- **What happens:** a script face whose capital I is a loop (faces.json `capitalI: "loop"`: Mr Dafoe and Pinyon Script) never sets a word with a capital I. The partner line that has one is set in the pair's other face instead, the whole line, so it reads as one (fleet 29: "AI" read "AQ", "Mike and I" read "and 9").
- **When:** every draft and render, by itself, for kinetic caption lines and titles drawn as lockups.
- **Where:** the small words of the lockup set in that script. Other lines keep the script.
- **Avoid:** spelling the word another way to dodge the I. When a new script face draws its I as a loop, mark it in faces.json.

## A pairing of your own

- **What happens:** a font pairing the person keeps in kit/fonts/local/pairings.json is in Studio's menu beside ours, its label ending in "(yours)", and can be picked like any other (fleet 13: the pick was refused as "no such effect", so it was set by hand in captions.js). The draft and the render use it as `--fonts <its name>`.
- **When:** as soon as the file is there; nothing to restart but the page's menu.
- **Where:** Text and graphics, Fonts, and `studio_set_selections` picks `font:<name>`.
- **Avoid:** copying it into kit/fonts/pairings.json (that file is the kit's own and is replaced on an update).

A reference title uses one median color from inside the letter strokes. Older three-band font matches use their middle sample. The judge reads the fills and shadows recorded for the drawn words. A failed contrast check adds a small shadow only for the affected moment.

A brush accent is measured against the capitals of its headline. The default target is 90%, with an 80% floor even on a compact stack. A long accent can occupy its own row. It keeps the face’s spacing and gains weight in its own ink. A matched brush uses synthetic italic only when its measured slant supports it.

Small words attached to a headline use the reference caption ink throughout the reel. A different supporting ink requires a separate small-word or subtitle sample from the reference. The editor’s per-word color choices still apply.

Studio reserves ten percent of picture height for the opening headline. It measures later headlines in the same tier and stacks the claim when its words cannot share a line at that size.

Supporting headline words use the hero face. A separately measured supporting face or a word-specific font choice takes precedence. A heavy upright caps slide translates without shearing the letters. Studio checks their axes on the drawn frames.

An opening phrase placed together above the head stays one headline. The frame check measures settled words, cap height and horizontal center by 0.3 seconds, including titles saved as placed piles.

Ordinary headline words share a cap height. An explicit hero can use a different size. Each word lands at full opacity and size on its onset, and the frame judge measures the drawn cap height through the entrance.

A supporting caption that crosses the mouth or a hand moves as one line to the lowest safe band that stays clear for its full duration. The hand regions follow the same crop and split as the face.
