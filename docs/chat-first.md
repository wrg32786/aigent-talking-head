# Chat-first Studio (`/chat`)

A prototype. One page where you make the video by talking to your agent. There are no steps to click through.

- **Left:** the chat. You type, drop files, or press Record.
- **Right:** the **Storyboard**, plus Effects, Looks and templates, Music and Files.

Your agent does the editing with the same Studio tools as the normal Studio page. The page shows you the result.

## Start it

You need two things running: the Studio server, and an agent that listens to the chat.

**1. The server.** From the kit folder:

```
STUDIO_TX_SIGNOFF=1 STUDIO_DIR=/path/to/a/session/folder node kit/studio/server.mjs --port 4757
```

`STUDIO_TX_SIGNOFF=1` turns on the two sign-off stops below (the transcript and the storyboard). Without it Studio works as before.

Then open `http://127.0.0.1:4757/chat`.

- `--port` picks the port (`STUDIO_PORT` works too; the default is 4757).
- `STUDIO_DIR` is where this session is kept. Leave it out to use `jobs/.studio/`. Set it to a different folder when you want a session apart from your normal Studio one.
- `npm run studio:agent -- --port 4757` does the same in the background and returns.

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

## The conversation

The agent asks one thing at a time. Skip anything you like.

1. **The take.** Drop your recording into the chat, or press Record. The agent reads it and tells you what it heard.
2. **A repo link.** Paste a GitHub link and the README pictures become B-roll.
3. **An Instagram reference.** Paste a reel you like (TikTok and YouTube links work too). The agent breaks it down and says what it would copy: pace, captions, music energy, effects. You choose the look only, or the timeline too.
4. **A template.** Name one, or say "like last time".
5. **The cut.** The agent picks the lines that fit your point and length, and tells you the hook.
6. **B-roll.** The agent says where it would put B-roll and asks before it fills it.
7. **The draft.** The agent drafts, and the Storyboard fills in. It walks you through it card by card.
8. **Storyboard edits.** Click **Change this card**, or say "on card 3, swap the B-roll". The agent changes it, drafts again, and says what changed.
9. **Render.** Say it looks right. The file shows up under Files.
10. **Save template.** Say "save this as a template called …" to reuse the setup next time.

## What the storyboard shows

The storyboard appears after the first draft. Before that it says "not drafted yet".

- **The draft to watch**, at the top. If it is older than the current draft, the page says so: ask for a sample or a render.
- **The music**, with a player, and whether the cuts follow the beat.
- **One card per line you say.** Each card has:
  - a still from your take, the time, and the words
  - the cut into it (for example "whip cut")
  - titles, graphics, B-roll and effects that land on it

The agent sees more than the page draws. Ask it:

- **"Where is the dead air?"** Each card lists the pauses longer than half a second, with when they start and how long they are.
- **"How is the pace?"** Each card has its words per second. The whole draft has words per second, the longest pause, and how many pauses run over half a second.
- **"Does this land on the beat?"** After a draft with beat sync on a music bed, each card lists the music beats inside it.

The storyboard only reads your draft. It changes nothing. The one thing it writes is the small stills, in `jobs/<job>/build/storyboard/`.

## Sign off the transcript first

Before anything is cut, the agent reads the transcript, fixes what the speech reader got wrong, and shows you the result. Open the **Transcript** tab: the words it changed are highlighted, and "What changed" lists every fix with the reason for it. If something is off, click **Ask for a fix** or just say it in the chat. When it is right, tell the agent or click **Approve transcript**.

Until you approve, Studio refuses to draft or render and says why. Any later change to the words needs a new sign-off.

## The storyboard is a required stop

Under every storyboard card there is a **Looks good** box and a text box with its own **Send** button. Typing alone sends nothing; your note goes to the agent as `[Card N, m:ss to m:ss, "line"] your note`, and it answers about that card or changes only that card.

Studio will not render until every card is checked. A card unchecks itself when it changes or when you write under it, so check it again after. Only you can check a box; the agent cannot. The agent reads what is still open with `get_storyboard` (`ready`, `readyWhy`, `signoff`) and `get_task_log` (`storyboard.open`, `notes`).

## Effects you say out loud

For an effects reel, say each effect's name in the take and it fires the moment you say it. The agent places them with `list_spoken_effects`, `get_spoken_words` and `set_spoken_effects`, and they show on the storyboard cards. The call to action defaults to the `the_aigent_academy` handle with The AIgent logo as the avatar; tell the agent if you want another account.

## The empty room (clean plate)

Effects like Dust away need a picture of your room with nobody in it. Film 3 to 10 seconds on a tripod from the same spot as your take, then add it in the chat and pick "the empty room (no me in it)". A still photo works too. Studio takes the middle of the frames (so a bit of movement is fine), lines the room up with your take and matches its colour. Without one, Studio builds the plate from the take itself.

## Low memory

If your computer does not have the memory for the best person cutout, Studio says so in the chat before the render starts, and the agent tells you which effects it affects. It is also in `get_task_log` `notes`.
