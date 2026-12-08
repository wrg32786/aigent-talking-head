# Cloud and rented GPU

## Modal in three steps

1. Install the Modal SDK in a Python environment and authenticate using the Modal CLI. Set `STUDIO_CLOUD_PYTHON` if Studio needs a specific interpreter.
2. Run `STUDIO_CLOUD=modal npm run cloud:setup`. Setup builds the separate `aigent-studio-stages` app remotely, checks connectivity and verifies 240 frames from a ten-second synthetic clip. Set `STUDIO_STAGES_APP=aigent-studio-stages-dev` to isolate development.
3. Start Studio normally. Check the saved choice and stage placement with `npm run cloud:setup -- --check`. The check skips deployment and the smoke render. The local config stores the backend and app name or endpoint.

## Rented machine in three steps

1. Check out the same revision on the worker. Install Node, Python, ffmpeg/ffprobe and Chromium, then run `npm install` and `npm run cloud:worker:setup` in that checkout.
2. Enable key-authenticated SSH and verify the host key, or start `npm run cloud:worker` with a shared bearer secret supplied by your secret manager as `STUDIO_REMOTE_TOKEN` on both machines. The HTTP worker listens on loopback port 4758. Expose it through an HTTPS reverse proxy or an SSH tunnel.
3. On the editing machine run `npm run cloud:setup -- --remote ssh://editor@host:22/absolute/kit` or `npm run cloud:setup -- --remote https://worker.example`. Setup checks worker software, CPU availability and NVIDIA tooling, verifies the synthetic clip, then saves the endpoint. SSH uses the installed OpenSSH client and the same worker over standard input/output.

## Placement

An explicit `STUDIO_CLOUD=modal|remote|off` overrides the saved choice. Without either, Studio probes for configured Modal and then a configured rented endpoint. A failed remote stage reports the reason for returning to the local implementation. Local fallback requires that stage’s local dependencies. The thresholds below are conservative dispatch rules measured on short inputs. Network speed, content and machine load affect the crossover.

| Stage | Studio hook | Where the work runs |
| --- | --- | --- |
| Reference teardown | `kit/teardown.mjs` | Modal runs whole-reference OCR alongside upstream decompose. A rented machine runs the same reader. Studio restores the package before mapping it. Explicit VLM stays local. |
| Base grade | `kit/assemble.cjs` | Worker grades independent chains of source segments, preserving transition handles, on one machine. |
| Graded picture and samples | `kit/cloud/render-chunks.mjs` | Parallel time chunks from 20 s, keeping the requested sample size, quality and mute setting. |
| Studio quick preview | `kit/studio/quick-render.mjs` | From 24 s, parallel overlay composites and one continuous audio mux. |
| Overlay capture | `kit/render.mjs`, `kit/framecap.mjs` | Batched Chromium capture from 192 layer-frames. The prepared local page supplies resources and visual comparison frames. A failed comparison triggers local capture. |
| Storyboard thumbnails | `kit/studio/storyboard.mjs` | Single local ffmpeg seek. A measured local still took 0.17 s against 4.82 s on warm Modal. |
| Judge, frame log, book-gate inputs and review | `kit/studio/judge.mjs`, `kit/studio/render-review.mjs` | From 24 s, worker decodes the picture and returns scores, frame log and requested JPEGs. Sheet layout, cache misses and independent grade probes run locally. |
| Final sound | `kit/cloud/render-chunks.mjs` | Worker runs the original mix alongside picture chunks from 20 s. Short mixes run here. |
| Person mask, Whisper and test shards | `kit/mask.py`, `kit/tx.py`, `kit/studio/tx_chunks.py`, `kit/cloud/shards.mjs` | Existing Modal integrations. These stages have separate workers and setup. |

Modal caches source files and the tracked render runtime by content hash in its Volume. Repeated parts reuse the same upload. Rented workers stream inputs per request. Adjustable Modal resources include `STUDIO_CLOUD_CPU`, `STUDIO_CLOUD_GPU` (default preference T4, L4, A10) and optional `STUDIO_REA_CUDA=1` at deployment. CPU is the default for teardown. The 20 s reference took 73.69 s locally, 67.85 s on the first parallel Modal call and 70.36 s on repeat. The GPU diagnostic took 73.68 s warm.

## Runner choices

OpenSSH supplies authentication, host verification and transport for a single rented machine. The optional Node worker shares its fixed set of media commands with SSH. Ray and Dask provide cluster scheduling and SkyPilot adds infrastructure provisioning. The Studio integration targets an already rented host or a managed Modal app and needs neither an additional scheduler nor a cluster control plane. [OpenSSH](https://www.openssh.org/) · [Ray](https://docs.ray.io/en/latest/cluster/key-concepts.html) · [Dask](https://distributed.dask.org/en/stable/) · [SkyPilot](https://docs.skypilot.ai/en/latest/overview.html)

## Earlier Modal render benchmarks

The following historical measurements describe the original Modal render app. Use the placement table above for the current pipeline.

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
