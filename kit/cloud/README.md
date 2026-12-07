# Cloud boost (kit/cloud/)

The heavy steps of a render can run on the user's own [Modal](https://modal.com) account instead of this machine:
the person cut-out (BiRefNet keyframes for `kit/mask.py`), Whisper word timings (`kit/tx.py`,
`kit/studio/tx_chunks.py`), the final picture of a render in time chunks (`kit/assemble.cjs`'s last passes, see
"Final render" below), and, for builders, the test files spread over many containers. Everything else stays local,
and every cloud step falls back to running here on any error. Off by default, so nothing is billed unless someone
asks for it.

## How

1. `pip install modal` (any Python; Studio finds it, or set `STUDIO_CLOUD_PYTHON` to that Python).
2. `modal token new` (or `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`). A malformed token in the environment is ignored
   in favour of `~/.modal.toml`.
3. `STUDIO_CLOUD=modal` in the environment Studio, `npm run reel` or the agent runs in. `STUDIO_CLOUD=off` (the
   default) runs everything here; `auto` uses Modal whenever it is set up.
4. The first cloud call deploys the app `aigent-studio-cloud` (`kit/cloud/modal_app.py`; a few minutes the very first
   time, seconds after). It deploys again by itself when `modal_app.py`, `kit/mask_refine.py` or
   `kit/studio/tx_chunks.py` change.

Studio's setup page shows the state (`kit/setup.mjs`, check `cloud`); `node -e "console.log(require('./kit/cloud/index.cjs').status())"` prints it.

## When

- The person mask: titles or captions behind the head, split screens with the head in front, HEAD IN FRONT spans.
  On this 8-core box a BiRefNet keyframe takes 6.6 to 8.8 s and needs about 7 GB free; on an L4 it is under a second,
  four GPUs at once, and this machine needs under 1 GB for the whole mask step. With the cloud on, **the default quality is
  best** (birefnet-portrait on every frame, about 0.66 s a frame on an L4, so a 12 s title window is about 300 frames, 3 minutes of
  GPU split over up to 4 containers, a few cents); on a plain CPU it stays fast (lite, every 7th frame). `--mask`, `MASK_MODEL` and
  `"maskModel"` still win. The 928 MB portrait file is put in the `aigent-studio-weights` Volume once, by `modal_app.ensure_weights`
  on a CPU container before the GPUs start, so no job downloads it again and four containers never fetch it at once. If the
  cloud call fails and best was only the default, `kit/mask.py` starts over as fast on this machine.
- Transcripts of takes longer than about 30 s, or while the machine is busy (a 68 s take: 2 min 20 s here under load,
  12 s on Modal with a cold start).
- The final picture of a reel of 20 s or more (every `npm run reel` render and Studio render that starts from the
  graded picture, `base.mp4`), when this machine is busy or slow. Numbers under "Final render".
- `STUDIO_CLOUD=modal node kit/cloud/shards.mjs --retry-local` for a fast lap over `tests/` while building.

## Where

| Step | Hook (thin) | Cloud part |
| --- | --- | --- |
| person mask | `kit/mask.py`: `CLOUD.prefetch()` before the frame loop, `CLOUD.session()` for single frames | `cloud_matte.py` -> `modal_app.matte` (L4/A10, max 4) |
| word timings | `kit/tx.py` (`CW.plain`), `kit/studio/tx_chunks.py` (`cloud_chunks`) | `cloud_whisper.py` -> `modal_app.whisper` (L4/A10, max 4) |
| test shards | `kit/cloud/shards.mjs` | `modal_app.shard` (4 CPU, 8 GB, max 16) |
| final picture | `kit/assemble.cjs`: one line, `renderChunks(out)` in `index.cjs` | `render-chunks.mjs` -> `modal_bridge.run_render` -> `modal_app.render_chunk` (4 CPU, 4 GiB, max 20) |
| setup page | `kit/setup.mjs` | `index.cjs` -> `cloud_env.py` |

`providers.py` is the backend interface (`Provider.run(task, job_dir)`); Modal is one entry in `REGISTRY`, so RunPod
or a home GPU box is one more class. `modal_bridge.py` is the only file that imports `modal`; it runs in whatever
Python has it, so the effects venv needs nothing new.

The cut-out on the cloud is the same BiRefNet ONNX the kit uses locally (MIT), run by the same `kit/mask_refine.py`, so
cloud mattes land in the same cache (`maskcache/<model>/`) and the optical flow, cleanup and person layer after them
are unchanged. Whisper on the cloud runs `tx_chunks.read_chunk()`, the same VAD, second listen and dense re-read.

## Avoid

- Robust Video Matting. It is GPL-3.0 and the kit is Apache-2.0, which is why `kit/mask.py` never used it; BiRefNet on
  a GPU is fast enough that it is not needed.
- A GPU for the final picture. x264 and ffmpeg's filters run on the processor; a GPU encoder (NVENC) would make a
  different picture from a local render, and the chunks already finish in seconds on CPUs.
- Changing what `kit/assemble.cjs` reads of `cut.json` or of its environment without saying in `KEYS` or `ENV` of
  `render-chunks.mjs` what a chunk does with it: `tests/cloud-render.test.mjs` fails until it is said, because a time a
  chunk does not move would land in the wrong place.
- Long scale-down windows or `min_containers`: every function stops 15 s after its last call, with short timeouts and
  container caps, so an idle Studio never bills.
- Turning it on in CI or in tests: tests set `STUDIO_CLOUD=off`, and the shard containers do too.
- Sending footage you may not upload: the frames (JPEG, quality 95) and 16 kHz audio go to Modal while a job runs, and
  for the final render the whole graded picture, its masks, B-roll and overlay frames do too (taken off the Volume
  when the render ends). Say so when you offer the cloud boost to someone.
- Printing tokens. Nothing here prints one; `cloud_env.py` only checks their shape.

## Cost (Modal list prices, December 2026; L4 about $0.80 an hour)

Measured on the office take (December 2026). A 12 s title window (289 frames, 43 keyframes): the keyframes took 21 s
on four L4s, the whole mask step 2 min 31 s, against 10 min for the same size of window on this box's processor
(55 keyframes at 8.8 s each); what is left is the local flow and cleanup. A 6 s window: 22 keyframes in 19 to 24 s. A
full lap (a 60 s reel with around 60 keyframes, plus a transcript) is about 2 to 3 GPU-minutes with cold starts,
roughly 3 to 5 cents. Whisper on a 68 s take is a few GPU-seconds. A 167-file test shard run across 12 containers
took 303 s wall (2,199 s of test time), roughly 10 to 20 cents.

The final picture (`modal billing rates`, Dec 5, 2026: $0.0473 a core-hour, $0.008 a GiB-hour, $0.04 a GiB sent back):
a 60 s reel is 10 containers of 4 cores and 4 GiB for 230 to 260 container-seconds (each one's work plus its 15 s
scale-down), about $0.016, and 137 MB of chunks back, about $0.005: $0.02 to $0.022 a pass, measured, so about $0.04
for a render that assembles twice. `build/cloud-render.json` keeps each render's figure. The cap of 20 containers
keeps even a 10-minute reel under $0.50.

## Final render (kit/cloud/render-chunks.mjs)

**What was long.** A synthetic 60 s reel (12 clips, kinetic captions and titles, shake hits, no mask) on this 8-core
box, load 5 to 20 from other agents: the graded picture (`base.mp4`, assemble.cjs BASEONLY) 77 to 121 s, the overlay
(`kit/render.mjs`) 44 to 55 s, of which drawing frames 39 to 50 s, the final picture (assemble.cjs from `base.mp4`)
67 to 120 s, the legibility check 49 to 54 s. A render whose captions were too faint draws and assembles once more.
Inside the final picture, 43 of its 70 s second pass were decoding and filtering, not x264: ffmpeg's filters run one
frame after another. So chunks that only stop the encoder before their range would still filter from the start;
each chunk has to begin every input at its own start.

**How.** Each chunk is a short reel of its own: `chunkCut()` moves every output time of `cut.json` (the segments cut
to the range with their seams and transitions where they were, B-roll that starts in it, the shake hits in it and up
to 2 s before it), the container cuts the graded picture (x264 lossless) and the masks (FFV1) to the range with an
exact `-ss`, the overlay frames go up as one tar per chunk, numbered from 0, and the kit's own `assemble.cjs` makes
the chunk. Chunks start on a 1/4 s (the face track's rows, exact float sums, and the glitch windows assemble.cjs
rounds to 1/100 s land the same, checked hit by hit), never inside B-roll or within 0.25 s of a hit. They join with
the concat demuxer and `-c copy`; the sound is made once here on a small black picture, the way Studio's quick
preview makes it, and goes on whole, so no seam has an AAC join. The joined file must have every frame, starting at
0, or the picture is made here. `assemble.cjs` hands over in one line, only for a render that starts from
`base.mp4` (not a sample, the base pass, a 4:5 or 1:1 version, or Effort best) of 20 s or more; on any cloud error
it makes the picture itself as before. Each render adds a line to `build/cloud-render.json`, saved with the reel's
snapshot: chunks, seconds, megabytes up, container-seconds and the cost at list price.

**Measured** (Dec 5, 2026). The final picture of the 60 s reel, 10 chunks: 67.6 s here (load 3) against 25.9 to
31.1 s on Modal with cold containers (547 MB up in 3.5 to 5 s, containers up 3 to 6 s after the call, each chunk 7 to
15 s: cutting about 2 s, assemble.cjs 4 to 7 s), about $0.02 each. Under load the local pass took 88 to 120 s. A whole
`npm run reel -- --rebuild` of that reel, back to back: 163.6 s here (overlay 39 s, final picture 75 s, legibility
47 s) and 142.0 s with the cloud (overlay 43 s, final picture 28 s, legibility 69 s). The legibility check is the same
code both times; run again back to back it took 45 s on either reel, so the 69 s was other agents' load, and the
rebuild with the cloud is about 116 s on an even box. A render whose captions were too faint assembles twice, so the
cloud saves its 45 to 90 s twice, for about $0.04 a render. The 547 MB took 5 s from this box; on a 50 Mbit/s home
line it would take about 90 s, and then the cloud pays only on a slow or busy computer.

**The chunks match a local render** (`tests/cloud-render.test.mjs` here, `tests/cloud-render-live.mjs` on Modal): a
synthetic 9 s reel in 3 chunks, every frame its own (min PSNR 46.5 dB, min SSIM 0.997 against the whole render),
each click of its sound within 0.13 ms of its flash, the same as the whole render, and no gap or pop at a seam.
What can differ: the random grain of the glitch flash at a shake hit (ffmpeg's noise filter draws it from where it
stopped, and a chunk starts it afresh), and the last seconds of the sound, which differ between two local renders
too (by -47 dB at most).

**Looked at, and why this design** (licences in `THIRD_PARTY.md`):
- Remotion Lambda splits frames over functions and joins AAC chunks with extra packets each side and the encoder's
  priming trimmed (its "seamless AAC", after Wistia's libfdk_aac demo). The Remotion License does not allow copying
  its code into this kit, and its AAC method needs libfdk_aac, so here the sound is never cut at all.
- Revideo (MIT) and shepherd (MIT or Apache-2.0) render the picture in parts, join them with the concat demuxer and
  `-c copy`, and put the sound on once. That is the approach taken.
- Av1an and dve are GPL-3.0; editly, timecut, puppeteer-capture and Motion Canvas capture in one process.
- Chrome in the containers: the overlay frames are read here after `render.mjs` (`kit/cover.py`, `kit/legibility.py`),
  so they are drawn here anyway. Drawing them again in the cloud would only trade a 300 MB upload for a second draw,
  and a Linux Chrome draws letters a little differently from a Mac's, which the checks did not see. The frames go up
  as they were checked.
- Returning each chunk as a function result: 10 chunks of 14 MB came back one by one in about two minutes. They go
  through the render Volume instead and come down in parallel.

## Not on the cloud yet (and why)

- The graded picture (`base.mp4`): it is made before the face track, the mask and the overlay, which read it here,
  so it stays here; chunking it would mean cutting the segments, whose punch, fade and colour follow their place in
  the reel. A background upload of it while `render.mjs` runs would save the 2 to 4 s it takes to send.
- The overlay render (`kit/render.mjs`) and the legibility check: their results are read here (see above).
- The flow and cleanup half of the mask (local, about 0.5 s a frame): the next step is running the whole of
  `kit/mask.py` in a CPU+GPU container on the uploaded `base.mp4`, returning `mask.mkv`.
