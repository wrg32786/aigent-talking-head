# HyperFrames: scenes you write in HTML, CSS and GSAP

Read this when a beat wants something you would rather design than pick: a kinetic type card, a chart that builds, a UI mockup, a diagram, a map, a lower third or a callout over the talking head. These are options, not a checklist. Studio designs none of it; the scene is yours.

## Animated B-roll during a talking-head edit

The person asks for the outcome. Handle the timing, design, checks and placement yourself. “Add animated B-roll” covers the edit. “Animate this line” limits you to that storyboard card. Keep their voice and their look. Never ask them for code, frame numbers or a separate video export.

1. Follow the usual transcript and draft steps. Read the latest storyboard and the brief. Choose a line where a change is easier to see than explain. Stay on the speaker for personal moments. Respect locked cards, existing shots and the person's instructions.
2. Call `get_animation_cues` for the draft canvas, edited words and timings. Follow `next` for longer takes. The time is measured from the start of **the edit**, after cuts. Save the first word's start as `at`. Choose an end before the next thought or existing shot. For one card, stay within that card. If there's too little time, simplify the visual.
3. Read `hyperframes_guide`. If the engine is missing, handle the local setup below. Search the project's footage and Vault. Use approved brand artwork, the draft's fonts and colors and the real inputs the person supplied. Follow the existing page confirmation and media rights rules. When no real example exists, make a clear illustration. Never invent research, testimonials, performance figures or a completed action.
4. Build a short, silent scene with `hyperframes_compose`. Use the exact canvas returned in step 2. Match the action to the spoken words. Keep the area for captions clear. Let the result sit long enough to read. Call `hyperframes_check` with `full: true` and `at` times for the start, change and result. Inspect these pictures, including at phone size, and fix the scene before placing it.
5. Use `place_animated_broll` with `job`, `revision` from the cue sheet, the scene's `name`, `at` and `why`. This checks and renders the entire animation locally, saves it to the Vault and inserts it over the speaker. No extra upload or second placement is needed. Refresh the cue sheet after each change. For a requested revision, read the scene with `hyperframes_read`, edit it, then pass the original animation's clip ID in `replace` at its original time. Never clear an unrelated shot to make room.
6. Include the returned source, time, clip ID, relevant skill and reason in the video plan. Check `get_storyboard` again. Inspect the words, captions and both cuts in the combined preview. Show that version for approval. Use Studio's usual final render so the speaker, animation, captions and sound arrive in one file. A full video already assembled with `hyperframes_cut` uses its own timeline. In that case put the animation over the talking video inside the affected composition, keep the voice track and re-render that part. Never replace the whole cut with a silent insert.

Use `cleanPicture: true` on `place_animated_broll` only when the full-frame scene carries its own words. This keeps generated captions, titles and stickers out for that exact shot. Check that ordinary captions return with the presenter. Leave it off for shots that need captions.

## One voice across several scenes

When the speaker moves into a phone, a product example takes over the screen and the speaker comes back mid-sentence, keep one audio timeline. A full cut also lets the end card stay on screen after the last word. For a single cutaway inside a normal draft, use the simpler steps above.

1. Listen to the opening and the presenter separately. Mark the first and last spoken word on each. If a demo opens with recorded speech, let it finish. Offset the second take to the right moment, accounting for silence at its head. Time lip movement to the same offset. Confirm the actual frame rate. Never stretch the speaker to fit a graphic.
2. Split the story into editable compositions at useful changes of shot. Keep one size, encoding and frame rate. Use the real screen and the person's own media. Make a transition carry one object from the first shot to the next. Hold the result long enough to see it.
3. Use your agent's file tools to copy approved audio or a presenter MP4 into this job's `assets/`. Use `hyperframes_compose`, `hyperframes_check` and `hyperframes_render` for each scene. For canvas artwork, register a promise in `window.__hf.buildReady[sceneId]` that waits for image decoding, fonts and the first draw. Inspect consecutive frames 0 and 1 and both sides of every seam.
4. Call `hyperframes_cut` with the complete ordered list and `audioTracks` on the finished video clock. This replaces all sound in the individual scenes. Include each desired voice, opening or approved bed once. Leave out `audioTracks` when all sound belongs to the parts. Keep the tracks when revising a scene. Example for a ten-second cut with a two-second native opening and an eight-second presenter take:

```json
{
  "parts": [{"composition":"open","at":0},{"composition":"demonstration","at":2},{"composition":"result","at":7}],
  "audioTracks": [{"file":"assets/open.mp4","seconds":2},{"file":"assets/presenter.mp4","at":2,"seconds":8}]
}
```

5. To move imported footage into a composition without shell access, use `hyperframes_compose` with the approved take as the asset source and `assets/presenter.mp4` as its destination. The track path from the job is then `assets/hyperframes/demonstration/assets/presenter.mp4` for a scene named `demonstration`.
6. Show the combined storyboard for approval. Check the review copy and master for duplicate words, missing first frames, drift and extra captions. Run `npm run verify -- <job>` on a standalone master. Review the actual artwork at phone size because its text is drawn inside the composition.

### Two ways to show the work

- During a call recap, scan the transcript and highlight a decision and the promises. Keep the decision at the top. Move each promise and its date together. Sort by deadline so the most urgent task comes first, then open a draft that uses the decision. Leave it unsent.
- During an ad comparison, show verified excerpts from the approved sources. Highlight what they have in common. Turn two different ideas into two finished options using the person's own ads. Let the viewer see both options and leave the choice to the person.

Use these as patterns. The content always comes from the current video. Keep a saved source editable and never bring another customer's assets into the project.

## What is on offer

[HyperFrames](https://github.com/heygen-com/hyperframes) (HeyGen, Apache-2.0) renders an HTML page to video by seeking a paused GSAP timeline frame by frame, so the same composition renders the same way every time. Anything a web page can draw can be a clip: CSS, SVG, canvas, GSAP, Lottie, Tailwind, web fonts. Studio runs the real `hyperframes` CLI (the version in `kit/hyperframes/pin.json`); it does not copy or rebuild it.

| Tool | What it does |
| --- | --- |
| `hyperframes_guide` | The render contract, a blank 1080 x 1920 skeleton, whether the engine is installed here, where renders run, the official skills and docs, your compositions so far. `topic` reads a page of the CLI's own docs (`gsap`, `data-attributes`, `compositions`, `rendering`, `examples`, `troubleshooting`). |
| `hyperframes_compose` | Writes or replaces one composition for the open video: `name`, the root `html`, optional `files` (sub-compositions under `compositions/`, css or js under `assets/`) and `assets` (copies of local pictures, footage or fonts into `assets/`). Returns homework notes from the contract. They are hints, never a block. |
| `hyperframes_read` | Reads a composition back, yours or an earlier session's, so you change what is there instead of writing it again from memory: `file` (`index.html` by default, or any text file in it; the answer lists them), `offset` (first line, from 1) and `limit` (lines, 400 by default, 2000 at most, about 100,000 characters an answer). `next_offset` says where to read on. Then `hyperframes_compose` under the same name with `index.html` and the files you change; the others stay. |
| `hyperframes_add` | Adds a ready-made block or component from the official HyperFrames registry (at the engine's own version) to a composition: its files land in it, GSAP plugins it names are copied into `assets/gsap/`, and its licences go into the composition's `blocks.json`. A block that loads anything from the internet, brings a licence that is not clearly permissive, brings a font, model, picture, video or sound with no licence covering it, or would replace a different file of yours, is refused. Returns the snippet that mounts it from `index.html`. |
| `hyperframes_check` | The engine's own linter (each error has a Fix line). `full: true` runs its whole check in headless Chrome (runtime, layout, motion, contrast). `at: [seconds]` or `frames` writes stills you Read before you render. |
| `hyperframes_render` | Renders it: `mp4` for a full-frame clip, `webm` or `mov` for a see-through overlay, `gif` for a small loop. `fps`, `quality` (`draft`, `looks`, `delivery`), `start`, `end` and `resolution` (supersampling) are optional. `track` renders it see-through into a motion track and returns a frame layer for `build_scene`. |
| `hyperframes_cut` | Says which compositions make the video's cut, in order, and the second of the video each starts at (`parts: [{ composition, at }]`, saved as `cut.json` beside them). A cut longer than one composition is several parts. The storyboard then shows each card's pictures from the newest render of the part playing then, in the cut's own frame (960x540 at 16:9), so the person sees the cut as rendered and not a 9:16 draft. Render every part first; a part changed after its render is said on the board. `parts: []` goes back to the draft's own pictures. |
| `hyperframes_cutout` | Cuts the person out of a video in a composition's `assets/` for words behind the head: `assets/<clip>-cutout.webm`, VP9 with alpha, the clip's own size and frame count (`best`: BiRefNet-portrait on every frame on the cloud GPU; `video`: SAM 2.1 with ViTMatte). Stack the clip, the words, then the cutout on a higher track with the clip's own timing. Never trace a person with clip-path shapes. It is slow, about 1.6 s a frame with start-up (a 10 s clip at 25 fps is about 7 minutes), so call it first with `estimate: true`, which runs nothing and answers from the cutouts already timed for this video, and tell the person how long. `clips` (up to 8) cuts several in one call, one after another; one that fails does not stop the others, and each says how long it took. |
| `send_to_review` | Sends the video as it stands to be looked at: `jobs/<job>/review-out/vN/` with `video.mp4` (the cut's parts joined, or the newest reel; at most 1280 wide, under 30 MB, -14 LUFS), `poster.jpg` and `review.json` (`title`, `version`, `date`, `seconds`, `changes`, `question`), written last so whoever watches for it finds the set complete. Each send is a new version; no reel is made. `STUDIO_REVIEW_NOTIFY` names a program to run with `review.json`'s path. |

The effect library lists the same options as `hyperframes-engine:scene`, `hyperframes-engine:overlay` and `hyperframes-engine:layer`.

## Where it runs

`hyperframes_render` runs on Modal when Studio's cloud is set up (`STUDIO_CLOUD=modal`, `npm run cloud:setup`), in the `hyperframes` stage with Node 22, the pinned CLI and its headless Chrome. Without the cloud it runs on this computer, which needs Node 22.19 or newer and `npm run hyperframes:setup` (the pinned CLI into `kit/hyperframes/runtime`, about 120 MB, plus its Chrome). If Modal fails and the engine is installed here, the render falls back to this computer and says why. `hyperframes_check` and its stills always run on this computer. `HYPERFRAMES_BIN` points Studio at another copy of the CLI. Studio turns off the CLI's usage reports and update checks.

## The contract in short

- The root element carries `data-composition-id`, `data-start="0"`, `data-duration`, `data-width` and `data-height`.
- Every timed element has `class="clip"`, `data-start` and `data-duration`.
- One paused GSAP timeline per composition, registered as `window.__timelines["<id>"] = tl`.
- Nothing random or clocked: no `Date.now()`, unseeded `Math.random()`, timers, fetches or `repeat: -1`.
- Media and fonts in `assets/`. A see-through overlay leaves `html` and `body` without a background.
- GSAP plugins (SplitText, MorphSVGPlugin, DrawSVGPlugin and the rest of gsap 3.15.0) are named at the same `gsap@3.15.0/dist/` address as GSAP itself; Studio copies them into `assets/gsap/` with GSAP's notice, so a render needs no network.
- A Lottie animation (`.lottie`, or a Lottie `.json`) goes in `assets/` with a `licence` line (where it came from and its terms), which Studio records in the composition's `blocks.json`. It plays in the dotLottie player named at `@lottiefiles/dotlottie-web@0.83.2/dist/`: import `index.js`, call `DotLottie.setWasmUrl` with `dotlottie-player.wasm` at the same address first (a scene that does not is refused: the player would fetch it from the internet), set `autoplay: false`, and push the player to `window.__hfLottie`. Studio copies both files into `assets/dotlottie-web/` with their licence. Studio ships no Lottie files of its own.

The official skills hold the craft and the full contract: [heygen-com/hyperframes/skills](https://github.com/heygen-com/hyperframes/tree/main/skills) (`hyperframes` first, `hyperframes-registry` for ready-made blocks). The docs index is [hyperframes.heygen.com/llms.txt](https://hyperframes.heygen.com/llms.txt).

## Choosing

- Words first: say what the beat means, then decide whether a written scene says it better than footage, a card or a page capture.
- Size it for the phone: check the stills at the size the clip will have, and keep text inside the title-safe area and off the face.
- Match the reel: take colors, faces and the grade from the look, not from a template.
- A draft render is fast for timing; render `looks` or `delivery` for the final.

## Placing and credit

Place an mp4 with `add_broll { file, title, beat, place }`. A see-through webm or mov goes over the picture. A `track` render goes into a scene's `layers`. Every use is credited on the storyboard placement like any other source: `source: "hyperframes:<name>"` (several: `hyperframes:hook,outro`). The card shows it as `HyperFrames: <name>`, and homework asks you to look at its stills with `hyperframes_check` before you settle on it.
