# HyperFrames: scenes you write in HTML, CSS and GSAP

Read this when a beat wants something you would rather design than pick: a kinetic type card, a chart that builds, a UI mockup, a diagram, a map, a lower third or a callout over the talking head. These are options, not a checklist. Studio designs none of it; the scene is yours.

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
