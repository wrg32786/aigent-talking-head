# motion-match

Proves that a render moves the way its reference moves, frame by frame, on the places where the text is. Small modules, one job each, one door (`index.mjs`). Full notes: [docs/motion-match.md](../../docs/motion-match.md). The workflow an agent follows: [skills/motion-match/SKILL.md](../../skills/motion-match/SKILL.md).

| File | Job |
| --- | --- |
| `frames.mjs` | Video to small gray frames, one color frame (ffmpeg, ffprobe) |
| `compare.mjs` | Per piece of text: when it comes in and goes out, against the reference. Pass or fail, both directions of the auto-align offset |
| `easing.mjs` | Fit a measured series to a named easing; diff two series |
| `sheets.mjs`, `png.mjs` | Reference / render / difference contact sheets, no browser, no Python |
| `timeline.mjs` | Fill the optional `motion_timeline` of a recipe from `frames.json` (and the video's frames) |
| `manner.mjs` | How the big titles of a video come in and where they stand, whatever they say |
| `judge-rows.mjs` | The one call `kit/studio/judge.mjs` makes |
| `cli.mjs` | `npm run motion-match -- compare|easing|timeline` |

Rules: each file stays near 400 lines at most; nothing in here imports `server.mjs`, `reel.cjs`, `core.mjs` or `smoke.mjs`; code outside imports only `index.mjs`; no style (colors, fonts) is decided here, the reference's look comes from `kit/look.cjs`. `tests/motion-match-boundaries` checks all of it.

Parts adapted from [reanimate](https://github.com/NiazMorshed2007/reanimate) (MIT, Copyright (c) 2026 Niaz Morshed), notice in `LICENSE-reanimate.txt`. None of its example sites, fonts, images or shaders are included.
