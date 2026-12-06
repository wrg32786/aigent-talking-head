# Looks, layers, wizards and the plan check

Read this when they pick a look by hand, use the builder, or ask for a template.

## Picture, Text and graphics, Music and sounds

A Look is a pack, picked on the Picture step; the user changes it layer by layer in 9 layers, each option in exactly one. The page shows them on four steps: Picture (Color and finish, Motion, Transitions, Layout), Text and graphics (Text, Fonts, Graphics), B-roll (B-roll) and Music and sounds (the audio layer, which the catalog calls Music and SFX). The reference card and the breakdown of a reference are on Picture. `studio_get_state` with `catalog: true` lists the options by layer. A reference is used whole (recreate), in parts (influence) or off. Choosing recreate or influence sets the Look from it for the user (recreate: every layer it read, its Look, music and pace too; influence: its picks, with the user's Look and sound kept), each badged From reference; off takes out only what it set. Copy the look (mode `look`) keeps the reference's style and uses the user's own words and timing; saved style looks: `get_edit` lists them (`styleLooks`), `save_look` with `styleLook: true` saves the current reference's, and `studio_set_selections` with `styleLook: <name>` uses one when no reference is in use. Tell the user in one line, for example "I set your look from the reference. Change anything you like." `clear_reference` takes it and the picks it added off as one undo (`undo: true` puts them back); `save_look` saves the current Look, with the reference's look when one is in use.

## A look by its era or style

"Make it look Swiss", "more retro", "like a poster", "like a magazine cover": take the nearest of the ten named looks in [The Graphic Design Bible](../../../video-ai-skills/graphic-design-bible/looks.md) (Swiss grid, Bauhaus primaries, Constructivist, protest placard, statement bar, film poster, editorial cover, mid-century pop, vernacular sign, retro digital). Each says when it fits, its fonts, colours and layout on the frame, and what to set: `studio_set_selections` with `fontPair` or `fontRoles` and its picks, the colour of each title with `set_word_edits`. Tell the person in one line why it fits. A look it lists as one Studio does not draw is not promised. Their own picks, a reference they copy and a saved style win.

## Wizards

The Wizards dialog is gone (the page asks one thing per screen in the builder now). `run_wizard` still runs the guided starts, and a `goal` also sets the plan's pace and a line in Your notes: `{ wizard: reel, goal: grow | sell | teach | clean, look, choose: true }` (any of them, in one call or one at a time), `{ wizard: clips, clips, ads }` (finds them on whole words), `{ wizard: reference, url }` (Recreate). When the user asks you to choose for them, make the choice with `run_wizard` or `set_video_plan`, or suggest it with `studio_reply suggest`. If they turn on repo feature mode, Frame breakout is on by default. You can turn repo mode on and send back the plan you just read; breakout is added for you. To turn it off while repo mode stays on, drop it from `presenter` after it was on, or put `presenter.frame-breakout` in `touched`. Using a non-repo template does not turn it off. Repo mode's default look is a rounded repo card on about the top 45%, word-by-word captions in a middle band off the face, and you in a rounded box with your head over the edge, and pictures that change every 2 to 4 seconds. The repo b-roll never cuts to full screen, plain text or README text: it stays in its card. Those values live on the plan (`bands`, `swapSec`, `frameBg`) so a template can change them. The Template Library starter **Repo feature (breakout)** starts from that look; if they pick it, ask for a GitHub link before Make. Do not copy a creator's branding (blueprint grids, mascots, or their headline wording).

## The plan check (after a draft or a render)

When the user built the video in the builder (`get_video_plan`), check that the video does what the plan says, in rounds:

1. `check_frames` runs the measured checks. Read the failures.
2. `check_frames { fix: true }` fixes what it can (filters in the wrong sections, transitions not picked or in the wrong places, key words, leftover repo shots), up to 3 rounds. If it fixed anything, `render` again.
3. `plan_checkpoints` lists the moments to look at. Pull those frames from the newest render and look at each one: does this frame show the selection the way its demo does, and does it follow the notes?
4. `report_plan_check` with one row per selection you looked at (`ok`, and a short plain note when it is off).
5. Something still off after 3 rounds: stop, tell the user what is off and where, in plain words. Never cut their words to make a check pass.

With no agent connected, Review still runs the measured checks; the looked-at checks need you.

## The colour drains out of a moment

- **What happens:** the `drain` finish takes the colour out of one shot's own picture over a moment: from `from` seconds into the shot, over `over` seconds, as much as `strength` says (1 is grey). It is part of the picture, under every title and caption, so a word behind the head stays in colour and in place (fleet 54: Will's grey drain was an insert of his own footage, and it covered the grey AVERAGE behind his head). Numbers only: anything else in it is its default.
- **When:** a moment that should lose its colour as it is said (a loss, a fade into the past, "it all goes grey"). On a piece of the reel through the finish picks and their timing (`finish:drain`), or on one shot in cut.json: `"finish": { "drain": { "from": 0.2, "over": 1, "strength": 0.9 } }`.
- **Where:** the shot's picture, before titles, captions and B-roll go on.
- **Avoid:** making the same moment from an insert of the take (it covers the titles), and a raw ffmpeg filter in cut.json (none is read).
