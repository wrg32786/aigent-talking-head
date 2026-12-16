# Cloud and rented GPU

## Modal in three steps

1. Install the Modal SDK in a Python environment and authenticate using the Modal CLI. Set `STUDIO_CLOUD_PYTHON` if Studio needs a specific interpreter.
2. Run `STUDIO_CLOUD=modal npm run cloud:setup`. Setup builds the separate `aigent-studio-stages` app remotely, checks connectivity, verifies 240 synthetic frames, and compares the cue counts from a three-caption clip locally and remotely. Both readers must find at least two cues and differ by at most one. Set `STUDIO_STAGES_APP=aigent-studio-stages-dev` to isolate development.
3. Start Studio normally. Check the saved choice and stage placement with `npm run cloud:setup -- --check`. The check skips deployment and the smoke render. The local config stores the backend and app name or endpoint.

## Rented machine in three steps

1. Check out the same revision on the worker. Install Node, Python, ffmpeg/ffprobe and Chromium, then run `npm install` and `npm run cloud:worker:setup` in that checkout.
2. Enable key-authenticated SSH and verify the host key, or start `npm run cloud:worker` with a shared bearer secret supplied by your secret manager as `STUDIO_REMOTE_TOKEN` on both machines. The HTTP worker listens on loopback port 4758. Expose it through an HTTPS reverse proxy or an SSH tunnel.
3. On the editing machine run `npm run cloud:setup -- --remote ssh://editor@host:22/absolute/kit` or `npm run cloud:setup -- --remote https://worker.example`. Setup checks worker software, CPU availability and NVIDIA tooling, verifies the synthetic clip, then saves the endpoint. SSH uses the installed OpenSSH client and the same worker over standard input/output.

## Placement

An explicit `STUDIO_CLOUD=modal|remote|off` overrides the saved choice. Without either, Studio probes for configured Modal and then a configured rented endpoint. A failed remote stage reports the reason for returning to the local implementation. Local fallback requires that stage’s local dependencies. The thresholds below are conservative dispatch rules measured on short inputs. Network speed, content and machine load affect the crossover.

| Stage | Studio placement | Round 2 local / Modal first / repeat (seconds) |
| --- | --- | ---: |
| Reference decompose with OCR, 20.1 s excerpt | Four OCR workers share the global sample grid while the main CPU worker runs rea-video. Studio restores the original package layout. Rented workers use their installed reader. | 82.79 / 89.05 / 85.49 |
| Reference Whisper | Modal GPU runs the existing Whisper reader. The frame log and reference-memory OCR start alongside decompose. The reference bank's three transcript cross-checks run concurrently on GPU with a local fallback. | Full-reference measurements below |
| Reference shot text, framing, camera, colour and graphics | Modal splits shot groups on original timestamps. Camera and colour groups include a neighbouring shot at either edge. The merge retains original shot order. Studio keeps the final recipe, B-roll measurements and title sheets local. | Full-reference measurements below |
| Four-segment base, 16 s | One worker grades independent segment chains and preserves transition handles. | 24.25 / 20.18 / 19.25 |
| Graded picture, two-second part | Parallel time chunks from 20 s of timeline. | 1.33 / 17.34 / 6.91 |
| Muted reduced sample, 16 s | A worker receives the original sample settings. The idle cutoff is 20 s. | 16.20 / 26.15 / 20.00 |
| Quick overlay composite, 20 s | Parallel overlay chunks from 24 s. Audio mux stays continuous. | 3.41 / 11.76 / 7.08 |
| Browser capture, 64 layer-frames | From 144 layer-frames. The capture image includes shipped fonts and compatible host fallback faces. A representative pixel check still runs for each batch and layer. | 5.18 / 28.25 / 9.35 |
| Single storyboard JPEG | Local seek. | 0.15 / 6.55 / 5.00 |
| Every-frame log, 20 s | Worker from 24 s. | 16.11 / 32.09 / 27.34 |
| Judge only, 20 s | Worker from 24 s. | 0.58 / 7.74 / 8.23 |
| Judge, frame log and six review JPEGs, 20 s | One shared worker request. Contact-sheet layout stays local. | 32.89 / 28.22 / 23.60 |
| Final sound, 16 s | Alongside picture from 20 s. | 4.83 / 10.94 / 13.93 |
| Person mask, take transcription and test sharding | Existing independent integrations. | Outside the stage benchmark |
| HyperFrames composition, 1 s at 1080 x 1920 | The `hyperframes` stage: Node 22, the CLI version in `kit/hyperframes/pin.json` and its headless Chrome; the project goes up as one tar.gz. Without Modal it runs here after `npm run hyperframes:setup`. | Modal 8.8 (mp4) and 6.0 (see-through mov) on a warm image; outside the stage benchmark |

When one-minute load average exceeds one runnable task per available CPU, configured workers also receive short jobs in the duration- and frame-limited stages. The capture benchmark matched all 64 decoded RGBA frames, including the 32 with visible content. The idle capture cutoff moved from 192 to 144 layer-frames. This is a routing heuristic. The short fixture still favours local capture.

The Modal Volume caches input files and the tracked render runtime by digest. Reference uploads share input bytes across workers. Studio can read two queued references at once on a configured worker backend. On enqueue it makes one best-effort warm-up request to the selected Modal OCR pool, throttled to one per ten seconds. Stage workers use a ten-second scaledown window. Rented workers stream inputs per request.

To repeat the full-reference timing, supply a fresh output directory per run. The benchmark records elapsed milestones and initial load averages in `timings.jsonl`, uses isolated Studio state and read caches, and exercises the normal-effort readers. VLM is off. It uses the stages development app for Modal.

```sh
node kit/cloud/benchmark-reference.mjs local /tmp/cloud-scratch-local ref1.mp4 ref2.mp4
node kit/cloud/benchmark-reference.mjs modal /tmp/cloud-scratch-modal ref1.mp4 ref2.mp4
```

### Full-reference timing

Both references completed in **934.99 s locally and 423.31 s with Modal**, a **2.21× speedup** including the bank, memory and all six transcript cross-checks. Both teardown packages were ready at 810.41 s locally and 404.04 s with Modal (2.01×). The 53 s reference reached teardown-ready in 440.31 s locally and 207.66 s through Modal. The 40 s reference took 370.07 s locally and 404.04 s through Modal. The queue and background-reader overlap account for much of the overall gain.

| Reference | Decompose local / Modal | Whisper local / Modal | Graphics, camera and colour extras local / Modal | Memory text local / Modal |
| --- | ---: | ---: | ---: | ---: |
| DfcnXbpOozx | 193.88 / 237.84 | 8.25 / 13.39 | 56.45 / 76.21 | 125.24 / 59.34 |
| DgX1p06g24W | 297.82 / 131.69 | 11.23 / 20.33 | 54.78 / 61.70 | 85.43 / 67.67 |

Times are wall seconds, including worker transport. The two real sources retained identical shot boundaries and package filenames. OCR produced 123/123 and 66/67 cues locally/on Modal. The former 27/39-cue excerpt returned 27/27. Synthetic setup returned 3/3. GPU OCR alone produced zero cues in the optional diagnostic. Use CPU OCR and GPU Whisper for the measured configuration.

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

The video cut-out (`--mask video`, kit/cloud/modal_video_matte.py, its own app `aigent-studio-video-matte`). SAM 2.1
small tracks the person from a birefnet-portrait matte of each track's first frame, and ViTMatte small makes every
frame's soft edge. Measured 12-12 on a 30 s 1080x1920 take (720 frames, one track, L4, 4 cores, 16 GiB): cold 131 s in
the function (SAM 27 s, ViTMatte 90 s, 117 MB of 16-bit PNGs back), 150 s wall; warm 123 s, 131 s wall. GPU peak 19
GB. One pass costs about $0.049 cold and $0.045 warm: L4 $0.74/h, cores $0.0473/h, memory $0.008/GiB-h with the 15 s
scale-down, and $0.04/GiB to send the alphas back. birefnet-portrait on every frame costs about 0.66 s a frame,
about $0.10 in GPU time for the same take. The source goes to the `aigent-studio-video` Volume once, named by its hash
(51 MB took 46 s up from this box). Licenses: SAM 2.1 Apache-2.0, ViTMatte code MIT and weights Apache-2.0.

Word times from the sound (kit/cloud/modal_align.py, its own app `aigent-studio-align`). After Whisper on the cloud, the
bridge aligns its words to the audio with WhisperX's forced alignment (wav2vec2, English), on 4 CPU cores; `TX_ALIGN=off`
skips it, and a failure keeps Whisper's times. Measured 12-12 against true word starts (36 s of synthesized speech with
pauses of 1.2 to 3 s, 74 words): Whisper small.en scatters 0.060 s around its mean, 6 words over 0.1 s and one 0.28 s
early into a pause; aligned starts scatter 0.023 s around a constant +0.06 s, none over 0.1 s. A 30 s take (100 words):
22 s cold and 4.8 s warm on CPU, about $0.002 and $0.001 with the 15 s scale-down; the same times on an L4 cost about
$0.008 cold. Licenses: WhisperX BSD-2-Clause; the wav2vec2 weights (torchaudio WAV2VEC2_ASR_BASE_960H, fairseq) MIT.

## The whole render on one machine (kit/cloud/whole.mjs)

Off by default. Turn it on in Studio: Settings, Rendering, "Render on a cloud machine". `STUDIO_WHOLE_RENDER=on|off` overrides the setting. It needs Modal (the three steps above).

From `kit/reel.cjs` on, every step of a render runs on one Modal machine (16 cores kept, up to 32 used) with the same code: the picture, the captions, the checks, the effects, each size. The take goes up once and stays on the app's Volume by its content, so a second render of a video sends only what changed. Keys, other videos and earlier reels are never sent. The finished files come back and are checked by their hash before they go into the job folder.

| 93 s reel with one effect | Time | Cost |
| --- | --- | --- |
| First version, take sent for the first time, with the one-time image build | 18 min 23 s | $0.44 |
| Now, take already there | 7 min 7 s | $0.24 |

A 12 s reel with a 4:5 version took 3 min 58 s and $0.11, against 2 min 10 s on a fast PC: a short reel is quicker at home. Prices are Modal's list prices for 32 cores and 64 GiB, so they are the most a run costs; the GPU cut-out adds about $0.02.

- **No free machine:** the wait is printed every 30 s. After 5 minutes the render is made on this computer.
- **Modal takes the machine back in the middle:** the render starts again once on another one.
- **Any other cloud error:** the same steps run on this computer.
- **Cancel:** this computer stops at once. Modal ends its side by itself in under 2 minutes.

The picture matches a render made at home. A caption can sit up to about 20 px away from where it sits at home: the face reader's answer differs by a few pixels between OpenCV versions, and the layout keeps words off the face.

The app is `aigent-studio-whole`, with a Volume of its own. It deploys by itself when `kit/cloud/modal_whole.py` or a requirements file changes.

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
