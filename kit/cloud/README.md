# Cloud boost (kit/cloud/)

The heavy steps of a render can run on the user's own [Modal](https://modal.com) account instead of this machine:
the person cut-out (BiRefNet keyframes for `kit/mask.py`), Whisper word timings (`kit/tx.py`,
`kit/studio/tx_chunks.py`), and, for builders, the test files spread over many containers. Everything else stays
local, and every cloud step falls back to running here on any error. Off by default, so nothing is billed unless
someone asks for it.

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
  four GPUs at once, and this machine needs under 1 GB for the whole mask step.
- Transcripts of takes longer than about 30 s, or while the machine is busy (a 68 s take: 2 min 20 s here under load,
  12 s on Modal with a cold start).
- `STUDIO_CLOUD=modal node kit/cloud/shards.mjs --retry-local` for a fast lap over `tests/` while building.

## Where

| Step | Hook (thin) | Cloud part |
| --- | --- | --- |
| person mask | `kit/mask.py`: `CLOUD.prefetch()` before the frame loop, `CLOUD.session()` for single frames | `cloud_matte.py` -> `modal_app.matte` (L4/A10, max 4) |
| word timings | `kit/tx.py` (`CW.plain`), `kit/studio/tx_chunks.py` (`cloud_chunks`) | `cloud_whisper.py` -> `modal_app.whisper` (L4/A10, max 4) |
| test shards | `kit/cloud/shards.mjs` | `modal_app.shard` (4 CPU, 8 GB, max 16) |
| setup page | `kit/setup.mjs` | `index.cjs` -> `cloud_env.py` |

`providers.py` is the backend interface (`Provider.run(task, job_dir)`); Modal is one entry in `REGISTRY`, so RunPod
or a home GPU box is one more class. `modal_bridge.py` is the only file that imports `modal`; it runs in whatever
Python has it, so the effects venv needs nothing new.

The cut-out on the cloud is the same BiRefNet ONNX the kit uses locally (MIT), run by the same `kit/mask_refine.py`, so
cloud mattes land in the same cache (`maskcache/<model>/`) and the optical flow, cleanup and person layer after them
are unchanged. Whisper on the cloud runs `tx_chunks.read_chunk()`, the same VAD, second listen and dense re-read.

## Avoid

- Robust Video Matting. It is GPL-3.0 and the kit is MIT, which is why `kit/mask.py` never used it; BiRefNet on a GPU
  is fast enough that it is not needed.
- Long scale-down windows or `min_containers`: every function stops 15 s after its last call, with short timeouts and
  container caps, so an idle Studio never bills.
- Turning it on in CI or in tests: tests set `STUDIO_CLOUD=off`, and the shard containers do too.
- Sending footage you may not upload: the frames (JPEG, quality 95) and 16 kHz audio go to Modal while a job runs.
  Say so when you offer the cloud boost to someone.
- Printing tokens. Nothing here prints one; `cloud_env.py` only checks their shape.

## Cost (Modal list prices, December 2026; L4 about $0.80 an hour)

Measured on the office take (December 2026). A 12 s title window (289 frames, 43 keyframes): the keyframes took 21 s
on four L4s, the whole mask step 2 min 31 s, against 10 min for the same size of window on this box's processor
(55 keyframes at 8.8 s each); what is left is the local flow and cleanup. A 6 s window: 22 keyframes in 19 to 24 s. A
full lap (a 60 s reel with around 60 keyframes, plus a transcript) is about 2 to 3 GPU-minutes with cold starts,
roughly 3 to 5 cents. Whisper on a 68 s take is a few GPU-seconds. A 167-file test shard run across 12 containers
took 303 s wall (2,199 s of test time), roughly 10 to 20 cents.

## Not on the cloud yet (and why)

- The overlay render (`kit/render.mjs`): 1,500 frames take 12 to 14 s here with in-page PNG capture, so shipping the
  build folder and pulling back hundreds of MB of PNGs would cost more time than it saves. Plan if the picture pass
  (`kit/assemble.cjs`, ffmpeg) turns out to be the long step: split the timeline at keyframes into N time ranges,
  run assemble on each range in a CPU container with `-ss/-t` on every input and a closed GOP at the range start,
  then join with ffmpeg's concat demuxer and `-c copy` (lossless, no re-encode). That needs the build folder's
  absolute file URLs mounted at the same path in the container.
- The flow and cleanup half of the mask (local, about 0.5 s a frame): the next step is running the whole of
  `kit/mask.py` in a CPU+GPU container on the uploaded `base.mp4`, returning `mask.mkv`.
