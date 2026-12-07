# Cloud boost (Modal)

Read this when renders or transcripts are slow, the person mask is skipped for lack of memory, or they ask about the cloud, Modal or a GPU.

Studio can send its heavy steps to the person's own Modal account, billed by the second: the person cut-out behind the
head, Whisper word timings, and the last step of a render (below). Everything else stays on their computer, and a
cloud step that fails runs locally.
The details are in `kit/cloud/README.md`.

**How.** It is on when `STUDIO_CLOUD=modal` is set and Modal is set up (`pip install modal`, then `modal token new`).
Studio's setup page shows it as "Cloud boost (Modal, optional)". You never paste or print their token; if they need one,
send them to modal.com/settings/tokens and let them run `modal token new` themselves.

**When.** Offer it once, plainly, when a render waits on the person mask for minutes, when the mask is skipped for lack
of memory (a laptop with under 8 GB free), or when transcripts of long takes are slow. It does not make the video
better, only faster: the decisions are the same.

**Where.** Nothing changes in how you plan or render. `npm run reel`, Studio's renders and transcripts pick it up by
themselves. The run log says `cloud: ... keyframe mattes from modal` or `cloud: Whisper on modal`.

**Avoid.** Turning it on without asking (it is their bill). Promising a price: say "usually a few cents a video on
Modal's free monthly credit". Uploading footage they are not allowed to share: frames and audio go to Modal while a
job runs, so say that when you offer it. Robust Video Matting or any GPL model in the kit.

## The final render in time chunks

**How.** With the cloud boost on, the last step of a render (the picture with its titles, B-roll, shake and captions,
made from the graded picture) is cut into chunks of about 6 s, each made on its own Modal CPU container by the same
code that makes it here, and joined here with no seam; the sound is mixed once, here. Nothing to set or call: it is
part of every render of 20 s or more. If anything goes wrong in the cloud, the render makes the picture here and the
log says why (`cloud: the final picture did not come back (...); making it here`).

**When.** Offer the cloud boost for renders when a render takes minutes and their computer is busy or slow, or the
reel is long. Measured on a 60 s reel: the final picture took 68 s here (88 to 120 s with the computer busy) and
26 to 31 s on Modal, for about 2 cents. Shorter reels, samples, the 4:5 and square versions and Effort "best" are
always made here, because there the upload and start cost more than they save.

**Where.** The run log says `cloud: the final picture in N chunks on Modal, ... about $0.02`. Each render's line
(chunks, seconds, cost) is kept in `build/cloud-render.json`, and so with the reel's saved build. The details and
the measurements are in `kit/cloud/README.md` ("Final render").

**Avoid.** Telling them the video will look different or better: it is the same picture, only made faster. Promising
it is always faster: the graded picture and the overlay frames go up first (about 550 MB for a 60 s reel, seconds on a
fast line, a minute or more on a slow home line), so on a fast, idle computer with a slow upload it saves little.
Asking for a GPU for it: the picture is made with the same CPU encoder as here.

## Renders run below your own programs

**What happens.** Every draft and render step Studio starts runs below normal priority (nice 10, or Windows' Below normal), and the ffmpeg, Chrome and Python it starts inherit that, so a render on the machine the person watches the preview on does not starve the browser's playback (fleet 15; kit/render-priority.cjs). A step that already runs lower is left as it is.
**When.** Every Studio draft, quick preview and render, by itself. `STUDIO_PRIORITY=normal` in Studio's environment turns it off.
**Where.** The steps of Studio's own runs; `npm run reel` from a terminal runs as the terminal does.
**Avoid.** Saying a render is slow because of this before you look: on an idle machine below normal costs nothing.

## Landscape footage in the final picture

Studio measures the subject in the selected source interval before uploading the clip. The worker uses that measurement for the final crop and keeps the caption band below the sharp foreground. The render judge matches source detail to the encoded insert. It flags a visible subject below 35% of picture height and reports an unmeasurable shot as unknown.

For a full-frame insert Studio tries ranked Vault and stock matches for a subject that can fill at least half the picture height at up to 1.6× enlargement. When the footage falls short, the tool result includes a framing note with the measured height or says the subject could not be measured. Tell the person what the available clip can show.
