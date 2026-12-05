# Motion match: proof that a render moves like its reference

When a draft copies a reel (Recreate), Studio checks that the text moves when the reference's text moves, within 0.08 seconds. It looks at each piece of text on its own box, so a different face or room never fails it. You see it as one row in the strict judge, "text motion", with a side by side sheet when a piece of text is off.

The workflow an agent follows is [skills/motion-match/SKILL.md](../skills/motion-match/SKILL.md). The code is in [kit/motion-match/](../kit/motion-match/README.md). The method, the 80 ms and 2 % limits, the activity curve, the easing fit and the sheet layout come from [reanimate](https://github.com/NiazMorshed2007/reanimate) (MIT, Copyright (c) 2026 Niaz Morshed). The compare is rewritten in Node, scores text boxes instead of whole frames, and fixes reanimate's issue #9 (a negative auto-align offset gave a wrong timing error).

A video that only copies the look has its own words at its own times, so it is held to something else: how its titles move. `manner` measures how many of a reel's big titles take three frames or more to come in, and how many do not stand above the head. A draft gets the same shares (`kit/title-moves.cjs`), and titles that all stand still are flagged on the storyboard and by the judge ("title motion").

## What it measures

For each of the reference's biggest pieces of text (the breakdown's `frames.json` knows where each is and from which frame to which), it watches the box and finds the stretch of motion where the text comes in and the one where it goes out, in the reference and in the render. Then, per move:

- the start error, the end error and the length error, in seconds, render minus reference (limit 0.08 s each)
- the whole render's offset, found by lining the motion curves up. The offset counts in the error, early or late alike: a render 3 frames early at 25 fps is 0.12 s early and fails

`--mode pixel` also fails a box with more than 2 % different pixels and a whole frame with more than 2 %. Use that for cards and plates, never for a talking head.

## Commands

```
npm run motion-match -- compare <reference.mp4> <render.mp4> --frames teardown/<name>/frames.json [--out dir] [--sheets] [--scale s] [--offset n|auto] [--mode motion|pixel] [--limit 0.08]
npm run motion-match -- easing --series "[[0,0],[100,0.4],[200,0.8],[300,1]]"
npm run motion-match -- timeline teardown/<name>/frames.json [--video reference.mp4] [--recipe recipe.json] [--out file.json]
```

`compare` exits 1 when it fails. Frames are read at 25 a second and 160 pixels wide with ffmpeg (on PATH, or `FFMPEG` and `FFPROBE`). Nothing else is needed: no Python, no browser, no npm packages, and every path is built with `path.join`, so it runs on Windows.

## How it plugs into the judge

`kit/studio/judge.mjs` imports `kit/motion-match/index.mjs` and, after its own checks, calls `MM.rows({ file, refs, dir, name, say })`. It adds at most one row to the list:

- Only when the lead reference is recreated (the same words at the same times) and its video is still on the computer. A "copy the look" render has its own words at its own times, so timing is not held against it, and no row is added.
- `ok: true` when every measured piece of text moves within the limit, `ok: false` with the list of pieces that are off (when, which, how early or late), the plain-words fix, and the path of the sheet, `ok: null` with a note when the frames could not be read. It never throws, so a render is never refused because it could not be judged.
- The numbers are saved in `jobs/<job>/review/motion-<video>.json`, and on a fail the sheets in `jobs/<job>/review/motion-<video>-sheets/`.

## The `motion_timeline` of a recipe (optional)

A recipe (the JSON per reel in the reference library, schema 1) may carry `motion_timeline`: one row per piece of text per move. `text_roles[].entrance` stays the short sentence; this is the measurable version.

```json
{ "id": "t3.in", "element": "t3", "role": "hero", "property": "ink", "trigger": "in",
  "from": 0, "to": 1, "start_ms": 840, "duration_ms": 280, "easing": "easeOutExpo",
  "overshoot_pct": 0, "stagger_ms": 120, "source": "easing_fit",
  "box_pct": [12, 38, 70, 9], "color_hex": "#ffffff", "place": "on the chest", "size": "big" }
```

- `property` is `ink`: how much of the word is drawn, 0 to 1, frame by frame.
- `trigger` is `in` or `out`. `start_ms` is when it starts, in the reference's own time.
- `source` is `easing_fit` (measured on the video's frames: has `duration_ms` and `easing`), `frames_log` (only the start, from the breakdown) or `read_by_eye` (a person or the agent read it). A row with "?" anywhere is not valid: the frames were not read yet.
- `stagger_ms` is the gap after the row before it, when a build of words comes in within 0.6 s of each other.

`kit/motion-match/timeline.mjs` writes and checks them (`fromFrames`, `validate`, `fillRecipe`). The reference library's `validate_recipe.py` checks the same rules when the key is there.

## What it does not do

It does not rebuild a page, trace WebGL, or judge the picture's look. It does not decide any color or font: those come from the look (`kit/look.cjs`). It does not say a render is good, only that its text moves when the reference's does.
