# References, styles and real media

Read this when the person gives a reel to copy, a link, or wants something real on screen. Then follow [EFFECT-INVENTORY.md](../EFFECT-INVENTORY.md) for every reference.

## Reference links

`studio_add_reference_url { urls, mode }` downloads each link (YouTube, Shorts, TikTok, X, Vimeo through yt-dlp, a direct video file, or one public Instagram post fetched anonymously with instaloader) into the user's download folder, then tears it down. Read the result with `studio_get_reference_teardown`: cuts, pacing, BPM and beats, energy, caption style, detected effects, and suggestions as menu refs. "Use the transitions from this reference but calmer" means: allow the reference's transitions, then lower the energy and forbid the harsh ones. Only use videos the user has the rights to use as a reference. Never log in to Instagram.

Before you draft from a reference look, match the fonts of every reference ([fonts.md](fonts.md)), then ask how the titles look: `studio_color_pick` posts one question in the chat, the pair of title fonts as a picture with named palettes as swatches, one from each reel and the colors they used before. Wait for a click or an answer. Then ask which effects they want: `studio_effect_pick`. Studio refuses a draft until both are answered. Tell the user every line in `warnings`.

## A reel is read once

What: Studio reads a reference reel once, whatever job it comes in (kit/read-cache.cjs; laps 4 and 5 read the same two reels again on every fresh job, 12 to 15 minutes each). The reading is found again by the reel's own bytes, so a link downloaded again or a file under another name counts, and copied into the new job: the breakdown, the frame log, the font match, your frame by frame read and its list of effects. How: by itself, in every breakdown (kit/teardown.mjs prints "reused the reading of this reel"). Another version of the kit's reader, or a reading whose folder is gone, reads it again. When: a reference you or the person added to an earlier job. Where: the reference queue and the Teardowns tab, and `npm run teardown`. Avoid: going through its frames again when Studio says they are read (`studio_reference_frames` with `every` says done); read them again only when the person asks, with `--fresh` on a teardown run by hand.

## The color of the captions

- **What happens:** the captions of a draft have the color of the captions of the reel it copies, by themselves. Gold captions under gold titles stay gold, in the gold the person picked. White, grey or black captions stay as they are.
- **When:** every draft from a reference look, and every look saved from one. Picking title colors (`studio_color_pick`) changes the captions only where the reel's captions have the color of its big words: then they follow the big words.
- **Where:** nothing to set. The "small words" color in the palette question is for the small words of a title, not for the captions.
- **Avoid:** saying "white captions" because the palette has white in it, and setting a caption color of your own to match a reel: it is read off the reel. Only when they ask for another color, say which.

Effects: before a draft that copies a reference, go through it frame by frame and save every effect ([EFFECT-INVENTORY.md](../EFFECT-INVENTORY.md)). Then plan from those lists with `studio_plan_video` and show the plan in plain words: people never pick effects from a list.

Logos and mascots in a recreated reel match the real ones: call `fetch_logo` for every product the reel names or shows and `match_mascot` for every character, by default and before you build scenes (CHAT-FIRST.md, 4c). Draw a stand-in only when the tool finds nothing, and pass on its message.

**A logo on a tile is always seen** (app label, icon badge, logo bug; kit/logo-tile.cjs). How: the page measures the logo where it draws it. An app icon with its own ground fills the tile; a mark on a clear ground sits whole on the tile it stands out from (dark for a white mark, white for a dark one); a mark that would be blank there or too small to read, such as a long word mark in a square, leaves its tile out and the name stays. When: on every storyboard picture, quick preview and render, by itself. Where: the tile of the sticker only. Avoid: putting a logo on a tile yourself to get round it. In Loop 4d the Starlink word mark from its site was white on a clear ground and filled a white tile: an empty white square. When they want the tile, look at `fetch_logo`'s `others` for a square mark (the site's touch icon) and pass that picture.

**The logo of a product named comes by itself** (kit/studio/brand-fetch.mjs). How: when a plan finds a product or brand named in the script that has no logo in the video yet, Studio asks the logo finder (the one `fetch_logo` uses) once, in the background. A logo it is sure of goes into their Words and brands with where it came from beside the file, so its plate lands on the word when it is said; one it is not sure of (a person's name, a word that only sounds like a brand) is left for you to check with `fetch_logo`, which stays on the plan's to-do list. When: on each plan, never offline or in tests (`STUDIO_FETCH_LOGOS=0` switches it off). Where: their brand list, and the logos of the job. Avoid: drawing a stand-in or a letter on a tile when no logo is found: the plan says so plainly.

Real media: use the internet on your own whenever a recreation or B-roll needs something real, or when the person asks. `fetch_screenshots` (a site, app or repo), `capture_page` (one page; `phone: true` is the page as a phone shows it, and on a B-roll spot Studio shows it as a page card: the top of the page with its name and picture, or its name in the look of the reel, `cutaway:phone-page`, [broll.md](broll.md)), `web_search` then `fetch_image` (a picture), `fetch_clip` (free stock footage, license checked). They land in the video's assets with their source, and in the Vault for B-roll (`fill_slot`).

Recreations match scene by scene: copy text and places from `onScreen` in `get_teardown_bank`, then run `compare_scene` on every scene and fix its `todo` before you show anything (CHAT-FIRST.md, 4c).
