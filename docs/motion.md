# Animations (motion tracks)

Some reels you want to copy have designed animation on them: a split screen where the top half is a panel of animated cards (a hook title with an icon row and a stamp, numbered list cards with a meter, an AI answer with words marked, a prompt typed into a chat with result cards, a map pin, a recap grid) and the bottom half is the speaker. Studio rebuilds that panel as a **motion track** and times it to your words. You do it all in Studio's chat; you never touch the files.

## How you use it

1. **Paste the reel in the chat** and say you want to recreate it (or its animations). Studio downloads it and tears it down. The breakdown, script and frame sheets are saved in the **Teardowns** tab.
2. **The agent builds the track** while you film. It goes shot by shot through the reference's frames and builds one scene per panel shot from the template that fits, with the reference's own words, icons and lines swapped for yours. Each scene is timed to a spoken word ("when you say *illegal*"), not to a second, so it follows your pace. It checks each scene against the reference's frames at the same moments and fixes what differs. Full-frame moments (where the reference goes back to the speaker alone) stay full frame.
3. **Film your take**, for example with **Record** and the script in the teleprompter ([chat-first.md](chat-first.md#record-with-the-teleprompter)), and add it to the chat.
4. **Sign off the transcript.** The words matter here: every scene is cued to one.
5. **The draft uses the track.** The agent puts it in your video (`use_motion_in_video`). Every draft and render re-times the panel to the words you actually said, renders it and shows it as the top half of the split screen. Check the storyboard cards and render as usual.

Ask in plain words: "make the title card bigger", "the map should come in on *location*", "keep my face full screen when I say *number seven*". The agent changes that scene and shows you a preview sheet.

It takes time on a normal computer: the panel renders at about 5 frames a second (a 48 second reel is about 5 minutes).

## What it can draw

`motion_library` lists it all. The 16 templates: hook title with icon row and stamp, numbered item card with a meter, big numeral, AI text with marked words, ads labelled, prompt to tagged results, leak scan, photo to map pin, paid app to free clone, recap grid, kinetic words, stamp, logo reveal, a mascot hopping across cards, a terminal with exact lines, and real screenshots as a grid or a browser window. Plus:

- **Real logos.** The agent finds each product's own logo online (its site, then GitHub, then an image search) and uses that, not a drawing.
- **Matched mascots.** A character in the reel you like is rebuilt on its own pixel grid, in its own colours, and can hop, bounce or stand there blinking in any scene.
- **Your own scenes.** Anything the templates lack, the agent writes as a small HTML and CSS scene (no scripts, no outside links) and can keep it for later reels.
- **3D moments** with [Blender](https://www.blender.org) (optional, not shipped): a word slammed down as a thick 3D stamp, a logo that spins. Studio finds Blender at `BLENDER_PATH` or `~/apps/blender-*`, and runs it headless on the CPU (about 1 to 2 s a frame, so these stay short).
- **Springy kinetic type and particles** with [MotionForge](https://github.com/codedbytahir/motionforge) (optional, not shipped). Install it once with `npm run motion:mf-setup`. It goes into `kit/motion/mf-runtime/` (about 230 MB, ignored by git). Until then, `motion_library` says how to get it and the HTML scenes still work.
- **Sounds** on scenes (pops, hits, ticks, typing, whooshes) from the kit's sound library, and a music bed.

- **Real screenshots.** A site, app or repo the reel shows is shown as it is: its demo pages, README pictures, home page and repo page.
- **Thin rings and exact places.** `rings` draws the circles behind things; `layout.box` puts a scene's content exactly where the reference has it.
- **Checked against the reference.** `compare_scene` shows both side by side and lists what differs: place, size, type size and text.

Frames cut out of someone's video and photos of private people are never copied into a scene. The agent draws a stand-in or uses yours, and says so. If no real logo turns up, the agent says so and draws a stand-in. A logo or character stays its owner's trademark: use it to name what you talk about, not as your own.

## Your own changes to a scene

On the Storyboard, the Motion box lists the scenes of the track the video uses, with their plain settings (the big line, the words, a size). Change one and Save: it is kept as yours (`card-pins.json`), and every render of the panel (`motion.json` pick, draft, rebuild) draws the scene with your value on top, while the saved track is left as it was. The person can also **Lock motion**: the agent's `build_scene`, `remove_scene`, `build_mf_scene` and `use_motion_in_video` then refuse on that track until it is unlocked. From the command line: `node kit/motion/render.mjs --track <name> --overrides file.json` with `{ "<scene id>": { "<param>": value } }`. Scenes written as raw html have no settings to change.

## For agents

The tools: `motion_library`, `motion_new_track` (with `from_teardown`: the teardown bank slug), `motion_get_track`, `build_scene`, `remove_scene`, `preview_scene`, `render_motion` (with `compare: true` for a side by side with the reference), `motion_status`, `build_3d`, `build_mf_scene`, `use_motion_in_video`, `compare_scene`, `fetch_logo` and `match_mascot` (files in the video's `assets/logos/` and `assets/mascots/`). Real media from the internet: `web_search`, `fetch_image`, `capture_page`, `fetch_screenshots` and `fetch_clip` (`kit/web-media.mjs`). The steps are in `skills/aigent-studio/CHAT-FIRST.md` (4c). The track format is at the top of `kit/motion/engine.cjs`.

From the command line: `npm run motion -- --track <name> [--words take-words.json] [--out file.mp4]`, `--stills 1.2,3.4` for a contact sheet, `--compare <reference.mp4>` for a side by side. Tracks are kept beside the Studio session (`MOTION_DIR` moves them).

## Licences

The motion engine, the templates and the Blender script are ours (Apache-2.0, like the kit). MotionForge is MIT and optional; it bundles Mediabunny (MPL-2.0), which Studio does not use. Blender is GPL-3.0 and runs as a separate program; what it renders is yours. The ten icons added for the templates are Tabler Icons (MIT), and the Bebas Neue and Oswald fonts are under the SIL Open Font License. See [THIRD_PARTY.md](../THIRD_PARTY.md).
