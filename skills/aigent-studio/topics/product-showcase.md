# HyperFrames product showcase with an editor UI and a phone

Use `hyperframes_phone_reveal` when a viewer should see the edit in the app and then watch that same clip lift into a phone. It creates a 1920 × 1080 composition with one continuously playing portrait reel. Only the reel supplies audio. The tool leaves rendering, approval and cut selection to you and the person reviewing the video.

## Prepare the shot

1. Open a separate demo job. Put copies of the approved media in that job's Studio inbox or use its footage or the Vault. Keep the original reel and its cut intact.
2. Use a finished 9:16 MP4 for the reel and a clean PNG, JPG or MP4 of the editor for the screen. Keep the preview fixed in the capture. Move the pointer clear of it. Trim both moving sources to cover the shot from the same starting moment.
3. Measure the picture inside the preview, excluding controls and borders. Use the original uncropped screen file's pixels from the top left, even on a high-density display. Read the accent and background from the approved look.
4. A recorded edit can show the real interaction. When using a staged screen or compressing the wait, tell the reviewer and describe it as a demonstration. Never claim the requests finished live.

## Compose

Call `hyperframes_phone_reveal` with a new name. This example uses a 1920 × 1080 capture. Resolve the example files to real local paths in the open job and use its colors.

```json
{
  "name": "reel-lift-01",
  "screen": "inbox/studio/demo/editor.png",
  "reel": "inbox/studio/demo/portrait.mp4",
  "x": 1440,
  "y": 140,
  "width": 360,
  "height": 640,
  "accent": "#64f7d9",
  "background": "#0c1213",
  "duration": 6,
  "lift": 1.2,
  "returnAt": 4.6
}
```

Use seconds on a 25 fps grid (0.04 s steps). Duration is 2–120 seconds. Allow 0.8 s for the lift and at least 0.4 s to hold the phone. Omit `returnAt` to stay on the phone. Otherwise leave 0.8 s from the start of its return for it to dock.

## Check and deliver

- Run `hyperframes_check` with `{"name":"reel-lift-01","full":true,"at":[0,1.6,2.2,4.4,5,5.8]}`. Inspect the edges before and after the move, the caption size on a phone and the placement of the face. Show the stills and wait for the person's approval.
- Render the approved shot with `hyperframes_render` using `{"name":"reel-lift-01","format":"mp4","fps":25,"quality":"delivery"}`. Watch both joins for a jump or a repeated word. Check that the voice plays once.
- For a standalone scene, return the MP4. To make it the **demo job's entire cut**, confirm the intended cut first, then use `hyperframes_cut` with `{"parts":[{"composition":"reel-lift-01","at":0}]}`. This replaces that job's cut selection. For multiple scenes include every rendered part in order with matching settings and no gaps. Respect storyboard sign-off and use `send_to_review` when a review copy is requested.

## Surround the reveal

Lead with a real change, such as pointing above the speaker's head and asking for a title there. Show the result as the captions land. For a second beat, animate product photos into a week of posts, then expand one post into an ad. An orbit effect or an arc of playing phones can close the film. Prepare those shots separately using the [HyperFrames workflow](hyperframes.md).
