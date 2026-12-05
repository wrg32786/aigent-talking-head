# Cloud boost (Modal)

Read this when renders or transcripts are slow, the person mask is skipped for lack of memory, or they ask about the cloud, Modal or a GPU.

Studio can send its heavy steps to the person's own Modal account, billed by the second: the person cut-out behind the
head, and Whisper word timings. Everything else stays on their computer, and a cloud step that fails runs locally.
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
