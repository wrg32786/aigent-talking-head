# Title fonts and colors

Read this when a reference is broken down, and when they say a font or a title color is wrong.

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

**Where a brush word lies on the big word, give both words from one frame that has both.** The big word is darker near the brush, and that run of color is what people see as the gradient.

## 2. Match them

`studio_match_font { ref, words: [{ t, box, text, color, role }] }`. The box is tight round one word. The text is exactly what is written, with the same capitals. Do what `fix` says, and call again for that role.

Then **Read the picture in `look`**. Each row has the reel's word and our four nearest, drawn with the same letters. The numbers measure stroke weight, width, x-height, slant and how ragged the edges are. Your eyes have the last word. Look at:

- How heavy it is, and how wide.
- Smooth or rough. A dry brush has torn ends and streaks. A smooth round marker is never a match for it.
- Upright or slanted.

Another one is closer: `pick: { accent: "kristi-bold" }`. Say honestly how near it is: `matched` is the same or nearly, `close` is the same kind, `guess` is not near.

## 3. Set it and show it

1. `studio_set_selections` with `use`. It holds for the whole video. Put a font in `wordFonts` on single words, with `words` in `set_word_edits`.
2. `studio_reply { text, picture }`: the reel's words next to theirs, with one line on what you matched. The same picture is on the storyboard.

When two reels are copied, the brush over bold titles keep the fonts of the reel they come from. You set nothing for that.

## 4. Whose colors, asked once

The answer has `ask` when their title colors are others than the reel's. Ask it in the same message as the picture: the reel's colors on its bold and brush titles, or theirs? Then `studio_set_selections { reference: { pair: "reel" or "mine", message } }`. Their other titles keep their own colors either way.

There is no question when they said to match the reel ("make it look like these"). Those titles get the reel's colors. Say so in one line.

## When they say a font is off

Match that role again from a better frame, or `pick` another one from the picture. Draft, and look at the storyboard preview next to the reel before you answer.
