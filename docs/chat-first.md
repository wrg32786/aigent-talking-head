# Studio's chat page

Studio is one page where you make the video by talking to your agent. There are no steps to click through. It opens at `http://127.0.0.1:4757/` (`/chat` opens the same page).

- **Left:** the chat. You type, drop files, or press **Record**.
- **Right:** the **Storyboard**, plus the Transcript, Effects, Looks and templates, Music, Teardowns and Files.

**Make the chat smaller or bigger.** Drag the bar between the two sides. The chat starts 380 px wide and the storyboard side gets the rest. Double-click the bar to go back to that. Your browser remembers the size. With the keyboard, Tab to the bar: the left and right arrows move it, Home and End go to the narrowest and the widest chat, and Enter resets it. In a window under 901 px wide there is no bar and the two sides keep their fixed share.

Your agent does the editing with the Studio tools. The page shows you the result.

## Start it

You need two things running: the Studio server, and an agent that listens to the chat. The easy way is the one-line install in [install.md](install.md): your agent sets everything up and starts both.

**1. The server.** From the kit folder:

```
npm run studio
```

or in the background, returning at once: `npm run studio:agent` (your agent's `studio_start` tool does the same). Both open `http://127.0.0.1:4757/` with the two sign-off stops below on (the transcript and the storyboard). They pass `--signoff` to the server, which is the same as `STUDIO_TX_SIGNOFF=1`. `STUDIO_TX_SIGNOFF=0` turns the stops off. Started by hand without `--signoff` (`node kit/studio/server.mjs`), Studio works as it did before the chat page, without the stops.

- `--port` picks the port (`STUDIO_PORT` works too; the default is 4757).
- `STUDIO_DIR` is where this session is kept. Leave it out to use `jobs/.studio/`. Set it to a different folder when you want a session apart from your normal one.

**2. The agent.** Connect your agent to the kit's MCP server once (`npm run studio:connect -- claude`, or `codex`, `cursor`; see [mcp.md](mcp.md)). Then ask it to listen to Studio. It loops:

1. `studio_wait_for_message` waits for what you type on the page.
2. It makes the change with the normal tools.
3. `studio_reply` answers you in the page chat.
4. It waits again.

If the agent talks to a Studio on another port, it passes that port to the tools. The agent's guide for this page is `skills/aigent-studio/CHAT-FIRST.md`.

With Claude Code you can start a locked-down chat agent in one line instead. It gets only the Studio tools and Read (no shell, no file writes, no web, no publishing), and it drafts and renders through `studio_run`, so the sign-off stops always apply:

```
STUDIO_PORT=4757 STUDIO_DIR=/path/to/a/session/folder kit/studio/chat-agent-launch.sh
```

Its instructions are in `skills/aigent-studio/chat-agent-prompt.md`. Set `CLAUDE_MODEL` to pick the model.

## Record with the teleprompter

Press **Record** under the chat. The recorder opens over the right side, with the chat still on the left. It is the same recorder and teleprompter as the step-by-step page:

- **Turn on camera**, pick the camera, mic and frame (9:16, 16:9 or 1:1), framing guides and a 3, 2, 1 countdown.
- **Teleprompter**: the script scrolls over the camera picture at your speed. Set the **Speed** (words a minute) and **Text size**, turn on **Mirror text** for a beam-splitter prompter, press **Rehearse** to run through it without recording, and **Pop out the teleprompter** into its own window to put it next to your lens. Up and down change the speed while it scrolls, left and right move a line, Space records or stops, P pauses.
- Press the red button to record and again to stop. The take is saved into this video, and the chat says "I recorded take N here." so the agent picks it up.

**Where the script comes from.** Every script box the agent writes in the chat (the "Script to film" box after a teardown, for example) has **Read it in the teleprompter** next to **Copy**. Click it and the recorder opens with that script loaded. The Teardowns tab has the same button on every saved script. The agent can also load a script itself with `load_teleprompter`. Or paste your own into the recorder's script box. The script you read is kept with the take. You can also ask the agent to **check my script**: it suggests tighter lines (a hook that starts in the first 1 to 2 seconds, concrete details you actually gave it) and puts the result in the teleprompter once you agree. A word-for-word recreate of someone else's reel stays as that reel said it.

## Starting from someone else's video

Paste any reel or short in the chat and say what you want from it: recreate it shot for shot with you in it, remix it with your own topic, or pull ideas from it. The agent breaks it down (the hook, the pacing, the captions, the animations), saves it in the **Teardowns** tab and writes you a script to read off the teleprompter. Its animated panels are rebuilt as a motion track timed to your words: see [motion.md](motion.md).

## The conversation

The agent asks one thing at a time. Skip anything you like.

1. **The take.** Drop your recording into the chat, or press Record and read your script off the teleprompter. The agent reads it and tells you what it heard.
2. **A repo link.** Paste a GitHub link and the README pictures become B-roll.
3. **An Instagram reference.** Paste a reel you like (TikTok and YouTube links work too). The agent breaks it down and says what it would copy: pace, captions, music energy, effects. You choose the look only, or the timeline too. Then two questions come, and the first draft waits for your answers: which of its effects you want ("all you can do", or the numbers), and your title fonts and colors. You see the fonts as a picture next to the reel's own title, with one line on why they work together, and others you can swap them for with a click. The colors are swatches to click.
4. **A template.** Name one, or say "like last time".
5. **The cut.** The agent picks the lines that fit your point and length, and tells you the hook.
6. **B-roll.** The agent says where it would put B-roll and asks before it fills it.
7. **The draft.** The agent drafts, and the Storyboard fills in. It looks every picture of the draft over first, and fixes words that lie on words or stand in the wrong order, before it tells you about it. Then it walks you through it card by card, and says what it kept and why.
8. **Storyboard edits.** Click **Change this card**, or say "on card 3, swap the B-roll". The agent changes it, drafts again, and says what changed.
9. **Render.** Say it looks right. The file shows up under Files.
10. **Save template.** Say "save this as a template called …" to reuse the setup next time.

## What the storyboard shows

The storyboard appears after the first draft. Before that it says "not drafted yet".

- **The draft to watch**, at the top. If it is older than your edits (the cut, the captions, the agent's card edits, your own hand changes, the effects or the motion pick), the page says so once, at the top, with what changed, and folds that older video under **Watch it anyway**: it is not a video of this draft, so no card plays it. **Quick render** makes the whole draft small and rough in one to three minutes.
- **How it measures up.** Every quick render and render is checked on its own frames, against your references: words you say that never show, how long the key words stay, how much text there is, pace, colors, cuts. A video with open flags says so in yellow.
- **How long the render takes and what it costs**, before you start it.
- **The music**, with a player, and whether the cuts follow the beat.
- **One card per line you say.** Each card has:
  - pictures of it as the render will draw it, with your B-roll, titles, scenes and graphics, and one in the middle of every drawn cut
  - the cut into it (for example "whip cut")
  - titles, graphics, B-roll and effects that land on it
  - a **Lock** box and an **Edit by hand** fold (see below)
- **Show safe zones**, a box at the top. Tick it and every card picture and the draft get the app's own bars and buttons laid over them: red for the top bar, the caption line and the side margins, amber for the like and comment buttons, and a dashed box for what your profile grid shows. The list next to it picks the app (Instagram Reels until you change it, or tell the agent "this one is for TikTok" or "it runs as an ad"). The zones are drawn on this page only and are never in a draft or a render. The kit keeps titles, captions, logos and cards out of them by itself; when something still sits in one, the card says so in a red line, for example "This title runs 40 px into the like and comment buttons on Instagram Reels. Move it left or up." The numbers and where they come from are in [skills/aigent-studio/safe-areas.md](../skills/aigent-studio/safe-areas.md).

The agent sees more than the page draws. Ask it:

- **"Where is the dead air?"** Each card lists the pauses longer than half a second, with when they start and how long they are.
- **"How is the pace?"** Each card has its words per second. The whole draft has words per second, the longest pause, and how many pauses run over half a second.
- **"Does this land on the beat?"** After a draft with beat sync on a music bed, each card lists the music beats inside it.

The storyboard reads your draft. The things it writes are the small stills (`jobs/<job>/build/storyboard/`) and, only when you press something on the page, your locks and hand changes (`jobs/<job>/card-pins.json`).

## Point and say

Click the thing you mean on a card's picture or its clip, or press **Point at something** under the player and click there. Say what should change ("make this word red", "show the lake here"). Your agent gets the moment, the place and what is there, and changes only that.

## Undo, redo, compare

Every change after the first draft is a version. **Undo** and **Redo** are under the player, and **Before and after** shows what is different, with pictures. Under each answer Studio writes what changed and what was left alone, read from the edit itself.

## Effort

The switch at the top: **quick** to try things out (a rough cutout), **normal** for most videos, **best** for the final render (the finest cutout, much slower).

## My styles

Under **Looks and templates**: paste the link of a reel you like, give it a name, and press **Create from a reel**. Studio reads every frame and keeps its fonts, colors, text, pace, cuts and effects. You can also drop a video in the chat and choose "a style to keep". Later say "make it like <the style>".

## Play one card

Hover a card's picture and that line plays from the draft to watch: only its own seconds, looping, silent, so you see the kinetic captions, motion panels and effects for exactly that line. **Sound**, in the corner of the picture, plays it with sound until you press it again. When the draft to watch is older than your edits, the cards do not play it; the note at the top says what changed since.

If you ask for a change while a card has been playing, the note goes to the agent with the card and the exact moment you were watching: `[Card 3, 0:06.0 to 0:08.0, "Go make videos"] (watching at 0:07.1 of the draft) make the caption bigger`. Without a playing card the note is the usual `[Card N, m:ss to m:ss, "line"] text`. The board does not redraw while a clip plays, a note has text, or an **Edit by hand** fold is open.

## Your hand changes and locks

Edit by hand (the fold under each card) changes a title's words, a caption's words, or the B-roll clip on that card; the Motion box at the top of the cards changes a motion scene's plain settings (text, numbers). They are saved as yours in `jobs/<job>/card-pins.json` and every later draft, rebuild and render puts them back on top, after the picker, the locks and the agent's card edits, so a redraft does not wipe them. **Take back** returns that spot to what the agent picked. They show on the card as "your title", "your caption" or "your B-roll", and on the next draft in the video.

A hand change is tied to the cut it was made on. After a re-cut (tighten, other pieces, new footage) the times would land on other words, so the draft skips them with a line saying so; make them again on the new cards.

**Lock** a card, or the motion track, and the agent's tools refuse to change it, with the reason in the error so the agent can tell you: `set_card_edits` and `set_spoken_effects` on a locked card's time, `fill_slot` and `clear_broll` on its B-roll, and `build_scene`, `remove_scene`, `build_mf_scene` and `use_motion_in_video` on a locked track. You can still edit a locked card by hand. Only you can lock or unlock or make a hand change: the route needs the page's own header and no MCP tool writes the file. The agent sees it all in `get_storyboard`: each card has `pin` (`locked`, `changed`, `overrides`) and the top level has `pins` and `motion`.

## Sign off the transcript first

Before anything is cut, the agent reads the transcript, fixes what the speech reader got wrong, and shows you the result. Open the **Transcript** tab: the words it changed are highlighted, and "What changed" lists every fix with the reason for it. If something is off, click **Ask for a fix** or just say it in the chat. When it is right, tell the agent or click **Approve transcript**.

Until you approve, Studio refuses to draft or render and says why. Any later change to the words needs a new sign-off.

## The storyboard is a required stop

Under every storyboard card there is a **Looks good** box and a text box with its own **Send** button. Typing alone sends nothing; your note goes to the agent as `[Card N, m:ss to m:ss, "line"] your note`, and it answers about that card or changes only that card.

Studio reads every frame of the draft for text nobody can read: letters or words on top of each other, a stretched font, words in the wrong order, text on the face or cut off. A card like that says what is wrong and when, and you can't check it until it is fixed. **It's fine like this** keeps it as it is.

Studio will not render until every card is checked. A card unchecks itself when it changes or when you write under it, so check it again after. Only you can check a box; the agent cannot. The agent reads what is still open with `get_storyboard` (`ready`, `readyWhy`, `signoff`) and `get_task_log` (`storyboard.open`, `notes`).

## Effects you say out loud

For an effects reel, say each effect's name in the take and it fires the moment you say it. The agent places them with `list_spoken_effects`, `get_spoken_words` and `set_spoken_effects`, and they show on the storyboard cards. The call to action defaults to the `the_aigent_academy` handle with The AIgent logo as the avatar; tell the agent if you want another account.

## The empty room (clean plate)

Effects like Dust away need a picture of your room with nobody in it. Film 3 to 10 seconds on a tripod from the same spot as your take, then add it in the chat and pick "the empty room (no me in it)". A still photo works too. Studio takes the middle of the frames (so a bit of movement is fine), lines the room up with your take and matches its colour. Without one, Studio builds the plate from the take itself.

## Low memory

If your computer does not have the memory for the best person cutout, Studio says so in the chat before the render starts, and the agent tells you which effects it affects. It is also in `get_task_log` `notes`.

## The step-by-step page

The older Studio page, with its Recording, New video and Teardowns tabs and the eight steps, is still there at `http://127.0.0.1:4757/classic`. Nothing links to it from the chat page. It is a fallback, described in [studio.md](studio.md). With the sign-off stops on, a draft from it waits for the transcript sign-off like a draft from the chat, so approve the transcript in the chat's Transcript tab first, or start Studio without `--signoff`.
