# Safe areas: keep words and logos out from under the app's buttons

Every app draws its own stuff over a video: a bar at the top, the caption and audio line at the bottom, and the like, comment and share buttons down the right side. Anything you put under those is hidden or hard to read. So the kit has one rule, and it is always on: titles, captions, logos and cards stay inside the part the app leaves clear. You do not turn it on for a video and you cannot forget it. It is in `kit/safe-areas/`.

## How it works

You do nothing. Every draft writes the app's frame into `captions.js` as `safeFrame`, and the layout pass in `kit/overlay.html` moves whatever sits outside it back in. Studio lays every video out for the Reels export, and that layout keeps to the app's frame too (see the export presets below). It moves a thing the least it has to, and shrinks it to no less than 60% when it is simply too big. Two parts go beyond the four margins. Anything that reaches below the top of the button column ends left of the column. And the first title, the one that starts in the first second and a half, also stays inside the middle 3:4 of the frame, because that is the tile people see on your profile grid.

**Titles start under the top bar, with room** (`kit/safe-fit.cjs` `top()`). How: a title is set from the start no higher than the app's top bar plus 32 px, so it never touches the bar, and it is not set in the bar and then pushed down the least it can (that made it smaller and put its foot on the head: MINI in Loop 4d). Where the head is high, a title that would reach the head with that room starts at the bar itself; one that still lies on the head goes behind it or moves off it by the HEAD IN FRONT rule (topics/words.md). When: every title, every draft, by itself. Where: the top of every frame. Avoid: a `y` or `lock` of your own over the bar; for a title above a high head, fewer lines rather than a smaller size.

Art that fills the frame is left alone. A full screen B-roll shot, a type card or a background runs edge to edge like before. Three more things keep their place in the column step: a title locked in place, a title whose words were placed one by one (a cluster, an arc, a pile, a ring, a card), and a drawing with no words in it. The check still names the first two when they end under a button, so place them inside the room yourself.

The app is Instagram Reels unless you say otherwise. To change it:

- In Studio, the person picks it in the little list next to "Show safe zones" on the storyboard, or tells you. You set it with `studio_set_selections` and `safe`, for example `safe: { preset: "tiktok" }`, `safe: { paid: true }` or just `safe: "safe-everywhere"`. `safe: null` puts Instagram Reels back. The storyboard pictures are laid out again for it at once, and the next draft and the next render use it.
- On the command line it is `npm run reel -- ... --platform tiktok`. With no `--platform`, a 9:16 `--export tiktok` or `--export shorts` is the app by itself (TikTok, YouTube Shorts), and the check judges the same app; an app named now or saved before wins. Add `--paid-ad` when the reel runs as an ad, and `--ad-disclaimer` when that ad carries a disclaimer. The choice is kept in the job's `cut.json` as `"safe": { "preset", "paid", "disclaimer" }`, so a later `--rebuild` keeps it. Naming a platform again starts from scratch, so `--platform tiktok` without `--paid-ad` is organic again.

Reading the overlay: tick "Show safe zones" at the top of the storyboard. The red parts are the margins, the amber strip is the button column, and the dashed box is what the profile grid shows. The app's name is in the corner. It is drawn on the page, over the card pictures and the preview. It is never in a draft, a sample or a render, and the switch lives in the browser only. Under a card you may see a red line like "This title runs 40 px into the like and comment buttons on Instagram Reels. Move it left or up." That is a real problem on that card, in the same words the checks use.

## When to use what

Every storyboard and every render has the rule, so the only question is which app.

Leave it on Instagram Reels when the person has not said where the video goes. Use the app they name when they name one. Use `safe-everywhere` when the same file goes to Reels, TikTok and Shorts: it is the part all of them leave clear, so it is the smallest and the safest. Turn on `paid` when the video will run as an ad, because ads get a call to action button and a longer caption and the app's own guidance asks for much more room at the bottom. Turn on `disclaimer` too when the ad carries one. Ask once if you cannot tell whether it is an ad; do not guess paid on your own.

The 4:5 feed post is its own frame. `instagram-post` treats the middle 1080x1350 of the reel as the post. The real 4:5 file still comes from the Feed size (`--export feed45`), which follows the face and lays everything out again.

## Where the numbers are

All in pixels of a 1080x1920 frame. Column means: that many pixels in from the right edge, from that height down to the bottom margin.

| Preset | Top | Bottom | Left | Right | Button column | Grid tile | As a paid ad |
|---|---|---|---|---|---|---|---|
| `instagram-reel` (the default) | 250 | 430 | 65 | 130 | 200 wide from y 960 | middle 1080x1440 | top 269, bottom 672, or 768 with a disclaimer |
| `facebook-reel` | 250 | 430 | 65 | 130 | 200 wide from y 960 | same as Instagram | same as Instagram |
| `instagram-story` | 250 | 290 | 60 | 60 | none | none | 269, 672, sides 65, or 768 with a disclaimer |
| `instagram-post` (1080x1350) | 60 | 120 | 60 | 60 | none | middle 1012x1350 | no change |
| `tiktok` | 160 | 480 | 140 | 140 | 300 wide from y 840 | none | top 240, bottom 660 |
| `youtube-shorts` | 150 | 420 | 140 | 140 | none, the right margin covers it | none | no change |
| `safe-everywhere` | 250 | 480 | 140 | 140 | 300 wide from y 840 | Instagram's | top 269, bottom 672, or 768 |

Where they come from, all checked on 2026-12-04 and listed with links in `kit/safe-areas/presets.json` under `sources`:

- The organic numbers are the careful end of what Will measured on an Instagram chart and his own starting margins.
- Paid Reels and Stories come from the Meta Ads Guide: keep about 14% at the top, 35% at the bottom and 6% on each side free. On 1080x1920 that is 269, 672 and 65. Meta's help page on safe zones for ads says 40% at the bottom, 768, when there is a disclaimer. For a paid ad each edge takes the larger of the two numbers, which is why the right side stays at 130.
- TikTok publishes a safe zone template only for in-feed ads: 240 top, 660 bottom, 120 sides, and the button rail 300 in from the right from y 840. There is no organic template, so the organic margins are Will's and the rail is TikTok's.
- YouTube publishes no pixel numbers for Shorts at all. Other people's checkers disagree (110 to 210 at the top, 380 to 420 at the bottom), so we keep the careful end. Paid Shorts have nothing published, so paid changes nothing there.
- The 3:4 profile grid tile is measured by others and by Will. Instagram has not published it. The 3:4 photo format itself was announced by Adam Mosseri in May 2025.

The export presets in `kit/exports.json` are older and keep their own numbers. They are a bit looser: `reels` is 220, 420, 60, 120 with no button column, `tiktok` has 440 at the bottom and 60 on the left, `shorts` has 160 at the top, 380 at the bottom and 60 on the left. `feed45` is the same as `instagram-post`. `tests/safe-areas.test.cjs` lists every difference, so changing either file means changing that list on purpose.

A 9:16 export does not get to be looser than the app, though. Its layout takes the larger margin of the two on each edge, and the app's button column and grid tile (`kit/safe-fit.cjs`). This matters more than it sounds: Studio lays every video out for the `reels` export, so before this the app's frame was never asked in Studio at all, and titles stood 220 px from the top, in the top bar. With TikTok picked in Studio the layout is TikTok's frame with the export's 220 at the top. A 4:5 or square export (`feed45`, `square`) is a frame of its own: it follows the face, is laid out again, and keeps its own margins. On the command line, `--export tiktok` alone does not pick the app: say `--platform tiktok` too, or the frame is Instagram's.

Where the rule runs:

- `kit/safe-areas/index.cjs` is the only file other code uses. `get()` gives a preset, `rect()` the rect for text, a logo, a face or the opening title, `check()` judges one box and writes the sentence, `gate()` judges a list of placed things, `frame()` and `board()` feed the layout pass and the storyboard. `build.cjs` in the same folder reads and writes a job's files. No colors or fonts live there, only places.
- The frame is a setting of the words, so it travels through the look like every other one (`kit/look.cjs`): `build.cjs` writes it with `setWords`, and the page and any module read `look.words.safeFrame` from `open(build)`. Nothing reads it off `captions.js` by itself; `tests/look-boundary.test.mjs` and `tests/module-boundaries.test.mjs` fail when a drawer or a module does. A look copied from a reel never takes the frame back: the app is yours, not the reel's.
- `kit/safe-fit.cjs` is the small part that runs in the page: the one frame of an export and its app, and the step that ends a thing left of the button column. `kit/overlay.html` only calls it.
- `kit/reel.cjs` calls it on every draft and every rebuild. `kit/overlay.html` does the moving, in the same pass that already handled export frames. The report it writes, `build/layout.json`, says what moved under `safe.moved`, each with action `safe-area`.
- The plan check has a row called `safe-area`. Before a render it can only judge what the plan places by itself, a graphic with its own box or a line given its own height, and it says the rest needs a render. After a render it reads the layout the render measured. It is in every plan check, and it runs by itself with the B-roll brain's rows at the end of a draft the brain planned.
- `npm run verify -- <job>` fails when something is still outside after the layout pass, and prints the same sentence. A reel made before this rule gets a note asking for a rebuild instead.
- The storyboard gets `safe` (the zones) and `safeIssues` (what is in the way, with the card number) from `get_storyboard`.

For whoever wires the judge (`kit/judge.mjs` on the loop branch, when it lands): do not write a second rule. Collect what is on screen as `{ kind, text, start, end, box, fullBleed }`, where kind is `title`, `caption`, `logo`, `card`, `face` or `background` and box is `{ x0, x1, y0, y1 }` in reel pixels, then call:

```js
const SA = require('./safe-areas/index.cjs');
const pick = SA.choice(cut.safe);                       // the app this job is made for
const r = SA.gate(items, { preset: pick.preset, paid: pick.paid, disclaimer: pick.disclaimer, tol: 6 });
// r.ok, r.fails: [{ what, at, plain }], r.notes: faces, never a fail
```

Use `tol: 6` for boxes measured from pixels and leave it out for planned ones. If you only have the build folder, `SA.checkBuild(build)` does the collecting for you and returns the same thing plus one line in `plain`. Show `plain` to the person as it is.

## What to avoid

Do not put a hook line, a number or a logo low on the right. That is exactly where the like and comment buttons sit, and it was the reason this rule was written. The same goes for the bottom fifth of the frame, which is the caption and audio line.

Do not count on a face in a lower corner being seen. The layout can move a title, it cannot move a person. The check tells you when a face is under a bar, as a note, and the fix is to frame the shot differently or crop tighter.

Do not film so close that your face fills the frame. On Instagram Reels the clear part runs from y 250 to y 1490, and no text may sit on your face either. With your eyebrows at 585 and your chin at 1255 (the kit's sample presenter) that leaves 317 px above your face and 217 px below it. A short title shrinks to fit there. A tall one has nowhere to go and is hidden for the moments it would touch your face. The check says so ("This title is hidden most of the time: between the bars of Instagram Reels and your face there is no room for it."). Sit a bit further back, or keep titles to one or two short lines.

Keep the opening title inside the middle 3:4. It is the cover on the profile grid, and a title that hangs over the top or bottom of that tile gets cut off there even though it looks fine in the feed.

Let full screen art bleed. Shrinking a background to fit the safe area just gives you bars.

Never draw the guides into a video. They are for the storyboard page. If you want to show someone the zones on a frame, screenshot the storyboard with the switch on.

Leave extra room when the caption on the post will be long. On TikTok and Instagram a long caption grows upward and eats into the bottom of the safe area, and TikTok says so in its own template. The presets assume a short caption.

Do not treat the numbers as permanent. Apps move their buttons a few times a year. Before a campaign, open the sources in `presets.json` again, and if something changed, change the number there and in the test that pins it.
