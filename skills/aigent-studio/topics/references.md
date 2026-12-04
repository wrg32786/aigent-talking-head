# References, styles and real media

Read this when the person gives a reel to copy, a link, or wants something real on screen. Then follow [EFFECT-INVENTORY.md](../EFFECT-INVENTORY.md) for every reference.

## Reference links

`studio_add_reference_url { urls, mode }` downloads each link (YouTube, Shorts, TikTok, X, Vimeo through yt-dlp, a direct video file, or one public Instagram post fetched anonymously with instaloader) into the user's download folder, then tears it down. Read the result with `studio_get_reference_teardown`: cuts, pacing, BPM and beats, energy, caption style, detected effects, and suggestions as menu refs. "Use the transitions from this reference but calmer" means: allow the reference's transitions, then lower the energy and forbid the harsh ones. Only use videos the user has the rights to use as a reference. Never log in to Instagram.

Before you draft from a reference look, match the fonts of every reference ([fonts.md](fonts.md)), then ask how the titles look: `studio_color_pick` posts one question in the chat, the pair of title fonts as a picture with named palettes as swatches, one from each reel and the colors they used before. Wait for a click or an answer. Then ask which effects they want: `studio_effect_pick`. Studio refuses a draft until both are answered. Tell the user every line in `warnings`.

Effects: before a draft that copies a reference, go through it frame by frame and save every effect ([EFFECT-INVENTORY.md](../EFFECT-INVENTORY.md)). Then plan from those lists with `studio_plan_video` and show the plan in plain words: people never pick effects from a list.

Logos and mascots in a recreated reel match the real ones: call `fetch_logo` for every product the reel names or shows and `match_mascot` for every character, by default and before you build scenes (CHAT-FIRST.md, 4c). Draw a stand-in only when the tool finds nothing, and pass on its message.

Real media: use the internet on your own whenever a recreation or B-roll needs something real, or when the person asks. `fetch_screenshots` (a site, app or repo), `capture_page` (one page; `phone: true` with `find` is the page as a phone shows it, scrolled to the part you mean, so a cutaway fills the upright frame, `cutaway:phone-page`), `web_search` then `fetch_image` (a picture), `fetch_clip` (free stock footage, license checked). They land in the video's assets with their source, and in the Vault for B-roll (`fill_slot`).

Recreations match scene by scene: copy text and places from `onScreen` in `get_teardown_bank`, then run `compare_scene` on every scene and fix its `todo` before you show anything (CHAT-FIRST.md, 4c).
