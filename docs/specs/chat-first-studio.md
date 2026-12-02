# Chat-first Studio: design note

## The idea in one line
Making a video becomes one conversation, well directed by the AI, that ends in the output you wanted. The storyboard (the draft) is the key moment: it is where you see the effects, hear the music and ask for changes. Everything else is questions the agent asks you along the way.

Not every video is an effects reel. The same conversation makes a talking-head cut, a repo video, a reference match or an effects reel, because the agent picks the pieces from what you say and what you drop in.

## What it builds on
- **The agent in Studio.** Connect agent registers Studio's MCP server (kit/mcp.mjs, about 90 tools) in Claude Code, Codex or Cursor, and the chat loop (studio_wait_for_message / studio_reply) already lets that agent answer in Studio's chat and change the session. It is the brain; today it sits beside a step-by-step UI.
- **Drop and record.** Footage upload and Record now (studio_takes) exist; the agent sees new takes as chat notes.
- **Teardown.** A reference link (YouTube, Shorts, TikTok, X, one public Instagram post) is downloaded and torn down into cuts, pace, beats, caption style, title designs, effects, B-roll slots and a Reel.md recipe (studio_add_reference_url, studio_get_reference_teardown).
- **Repo videos.** Repo feature mode turns a README's pictures into split and full-screen B-roll (kit/repo-broll.mjs, the builder plan's repo feature).
- **B-roll brain.** Slots and briefs from your words, the Vault, free libraries, Make a card (list_broll, suggest_broll, set_broll_brief, fill_slot).
- **Storyboard / draft.** A draft (studio_run draft) makes cut.json, captions, titles, b-roll spots and a draft preview; the storyboard panel on /chat is the visual of it.
- **Looks, templates, effects.** Saved looks (save_look), templates (save_template / use_template / list_templates), the 51-effect catalog and the new spoken effects (list_spoken_effects / set_spoken_effects), music beds and SFX.
- **Checks.** Plan checks and check_frames measure the draft against the plan.

## The conversation
1. **You give it what you have.** Drag in a take (or record one), paste a repo URL, paste an Instagram URL, and say what you want: "make a repo video like this."
2. **The agent reads everything at once.** It transcribes the take, tears down the reference, reads the repo, and tells you in a few lines what it found (length, hook, what the reference does: pace, captions, effects, music, B-roll).
3. **It asks only what it cannot decide.** One question at a time, as you answer: dead air (tight or natural), pace, the point of the video, which line is the hook, whether to keep a retake, music or no music, the call to action. Defaults come from the template or reference, so a returning user often gets no questions.
4. **B-roll planning is part of the talk.** The agent proposes spots from your words ("at 0:07 you name the repo, show its README hero"), asks what you have, and fills the rest from the Vault, the repo or Make a card. You say "use the screen recording there instead" and it does.
5. **The storyboard.** The agent drafts and shows the storyboard in chat: one card per beat with the line you say, the frame, the effect, the title, the B-roll and the transition, plus a playable draft preview with the chosen music and sounds. Here you see the effects and hear the music.
6. **Edits happen on the storyboard, in words.** "Swap the music for something calmer", "no effect on the hook", "fire halo ring when I say it", "cut the pause after 0:12". The agent changes the plan and re-drafts only what changed. A comment on a frame of the preview works too.
7. **Render once.** When you like it: "render it." One render, the reel, a cover and post copy.
8. **Save it.** "Save that as a template for repo videos." The agent saves the template: the look (pack, fonts, captions, titles, grade), the structure (hook length, beat count, where B-roll goes, the repo split shots), the music choice, the effects rules, and the reference it came from. It asks one thing: what to call it and when to use it.
9. **Next time.** "Here's the repo URL and my take, use our brand template for these videos." The agent applies the template, asks only what the template leaves open, and goes straight to the storyboard.

## How an Instagram URL is used as a style reference
The teardown already reads cuts per minute, caption style, title designs (as sheets the agent reads), effects, B-roll kinds, music energy and beats. In chat-first Studio the agent turns that into a plan for YOUR take: same pace and structure, your words, the reference's look. It never copies the reference's words or footage. It says what it could not match ("their 3D card flip is not in the kit; I can make a scene for it or skip it").

## Templates vs looks
- A **look** is how it looks (pack, colour, fonts, caption and title styles).
- A **template** is how this kind of video is built: a look plus the structure, B-roll rules, music, effects rules and the questions it answers for you. A template can name the reference it came from.
- "Our brand template for repo videos" = a template tagged for repo videos with the brand kit (logo, colours, CTA).

## What the browser shows
Chat in the middle. Beside it, things you can look at but do not have to drive: the storyboard and preview, the menus of effects (with samples), looks and templates you saved, music, the Vault. Clicking one sends a message to the chat ("use this effect here") instead of opening a step.

