---
name: pick-moments
description: "Pick the best short clips out of a long talk, interview or podcast for AIgent Studio: read the talk as numbered sentences, choose whole thoughts (a question and its finished answer), skip duplicates, and offer the best few first. Use when someone wants clips, highlights, moments or shorts from a recording over about 3 minutes, or says a clip starts or ends in the wrong place. Fires on its own once the transcript is signed off; the person never has to name it."
---

# Pick moments

Studio can already find highlight moments in a long talk (`find_highlights`, `get_highlights`, `score_highlights`, `pick_highlights`). This skill is how to use them well. It comes from studying how AutoClip picks and cuts clips, and keeps only the parts that held up. The main lesson from that study: **the moment you choose matters far more than the effects you put on it.** Choose the right sentence to start on and the right one to end on, and the reel is half made.

Do this work quietly. Do not list these rules in the chat. Say what you picked and why, in plain words.

## When to use it

- A take longer than about 3 minutes is in, the transcript is signed off, and the person wants clips, highlights, moments, shorts or "the best parts" from it.
- The person says a clip "starts too late", "cuts off", "ends on a question", or "stops before the answer".
- A long recording is dropped in and the reel is meant to be one moment from it (they asked for that, not just a long take).
- Not for a short take (under about 3 minutes) that is already the reel. Use the normal Cut step.
- Not for raw takes of the same script with retakes. That is `skills/clip-raw-footage`.

## How

1. **Find.** `find_highlights` with no `n`, `min` or `max`. Studio sizes the job by the length of the talk: a take under 6 minutes gets about 4 clips of 15 to 45 s, up to 25 minutes about 8 clips of 20 to 60 s, and anything longer scales with the hours (10 to 20 clips of 20 to 75 s). Only pass sizes when the person asked for them ("three clips, under 30 seconds"). Say that transcribing a long talk takes a while.
2. **Read as sentences.** `get_highlights` returns `rows`: one line per sentence, `row|m:ss|text`. Read the whole talk this way. A talk over about 25 minutes comes in `windows` that share two minutes; read each with `window: 0`, `1`, and so on, and keep your picks from every window. Send them all in one `score_highlights` call at the end, because each call replaces the list. Do not skip the opening or the last minutes.
3. **Choose whole thoughts.** A good clip is one complete idea:
   - It opens on the question, claim or story start, not on "and", "so" or "because".
   - It ends when the answer is finished, on a sentence that could stand as an ending. Never end on the next topic's question.
   - It holds a reason to care: a surprising number, a strong opinion, a hook, a clear lesson, a quotable line.
   - It makes sense with no context. If a listener needs the three minutes before it, pick a different moment.
4. **Score by rows.** `score_highlights` with `{ startRow, endRow, score, reason }` for a new moment, or `{ id, score, reason }` for a candidate Studio already found. Rows can only land on a sentence edge, so a cut never splits a word. Score 0 to 100 on four things together: how much it teaches or reveals, how much feeling or conviction it carries, whether it is easy to share (a line people repeat), and whether it is complete. Write the reason as one plain line a person would say.
5. **Let the tool finish the thought.** A new moment is finished for you: the question just before an answer comes in (not a tag like "right?"), a question followed only by the cut-off start of its answer is treated as the next topic and stays out, and an unfinished last sentence runs on. The result says what it did in `finished`. Check the clip still reads well. If a finishing step went the wrong way, resend every pick in one `score_highlights` call (each call replaces the list): the corrected clip with its `id` and the `startRow` and `endRow` you want, and the other picks too (leave `score` off to keep the last one). For a new moment add `exact: true` to skip the finishing step.
6. **Offer the recommended few first.** Candidates carry `recommended` (the strongest ones, always at least a few, never a wall of them) and `overlaps` (a better pick of the same moment: leave the weaker one alone). Show the person the recommended clips with a time and one line each, and let them tick. Never tick for them, and never post anything.
7. **Take it into the reel.** `pick_highlights` extracts the ticked clips as the take and moves to the Cut step. Carry on as normal from there.

## Where

- Tools: `find_highlights`, `get_highlights`, `score_highlights`, `pick_highlights` (`kit/mcp.mjs`).
- Local rules and scoring: `kit/highlights.mjs`. The pure helpers (`profileFor`, `completeThought`, `rowsText`, `windows`, `dedupe`, `recommend`) are in `kit/moments.mjs`, with tests in `tests/moments.test.mjs`.
- Command line, no Studio: `npm run highlights -- <video>`.

## Avoid

- Do not hand-write times when rows will do. Times from memory drift and land mid-sentence.
- Do not pick by loudness or energy alone. A loud moment is a place to look, not a highlight; read the words before you pick it.
- Do not stretch a short answer to hit a length, and do not pad a clip with the next question to reach it. A 20 second complete answer beats a 45 second one that wanders. If nothing fits the length, say so.
- Do not pick two clips of the same moment. If a pick has `overlaps`, drop the weaker.
- Do not judge a clip by its edit. Effects, zooms and captions did not separate the clips that did well from those that did not in the AutoClip study (158 clips across six kinds of content, compared within the same account). Who or what is in the clip and where it starts did.
- Do not claim a clip will go viral. Say what makes it a strong, complete moment.
- Do not assume the voices are two people. Studio has no speaker labels, so a question mark may be a host or a hook. Read it in context.

## Where this came from

Ideas read from [zhouxiaoka/autoclip](https://github.com/zhouxiaoka/autoclip) (MIT): size the job by the length of the source; read a long transcript in overlapping windows; let the model choose whole rows, not times; a clip is a complete question and answer; a floor and a cap on how many picks to offer; mark duplicate picks; pick the moment, not the effect. The code in `kit/moments.mjs` is our own JavaScript for Studio's sentences, but a few parameters and rules are adapted from theirs, so their MIT notice is in `THIRD_PARTY.md`.
