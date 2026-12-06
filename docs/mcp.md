# MCP server

`npm run mcp` (or `node kit/mcp.mjs`) is a local [Model Context Protocol](https://modelcontextprotocol.io) server on stdio. It gives an agent the kit's flow as tools, with input schemas generated from `contract.json`, so a tool can never take a flag the CLI does not have. It is built on the official TypeScript SDK (`@modelcontextprotocol/sdk`, MIT), installed by `npm install`. Nothing leaves your machine.

| Tool | Runs | Use it to |
|---|---|---|
| `menu` | `npm run menu` | show the user every option before drafting |
| `list_effects` | `npm run list -- <kind> --json` | get exact names, one-liners and preview paths for one kind (`transitions`, `titles`, `captions`, `graphics`, `effects`); point the user at `docs/effects.md` to see them animated |
| `list_packs` | `npm run pack -- list --json` | every style pack with its locks and preview path; show the user `docs/packs.md` |
| `get_pack` | `npm run pack -- show <pack> --json` | one pack resolved: merged style, locks, weights, previews |
| `draft` | `npm run reel -- ... --draft --json` | transcribe and cut a clip into `jobs/<name>/`; takes `pack` and `lock` |
| `explain` | `npm run choices -- <job> --json` | what was picked per beat and why; with `apply: true`, write the user's edits in `jobs/<job>/choices.json` back first |
| `set_locks` | `npm run choices -- <job> --lock "..." --json` | pin the user's choices on a drafted job (a string like `"transitions=whip,zoom; titles=typewriter"` or an object), then `render` with `rebuild` |
| `plan` | `npm run plan -- <job> --json` | propose graphics from what was said into `jobs/<job>/Reel.md` |
| `validate` | `npm run reelmd -- check <recipe>` or `npm run check -- <job>` | check a Reel.md, or lint a job's copy and plan |
| `render` | `npm run reel -- ... --json` | render the reel (and an `export`: one preset, a comma list or an array; `feed45` and `square` are their own versions with the frame following the face, written as `reel-vN-feed-4x5.mp4` and `reel-vN-square-1x1.mp4`) |
| `verify` | `npm run verify -- <job> --json` | check the finished reel: size, loudness, overlap, safe area, copy |
| `studio_get_state` | reads the Studio session (`jobs/.studio/state.json`) | what the user picked in Studio (`npm run studio`), their reference, music, pace, the chat and the running task, and the reel arguments it adds up to; with `catalog: true`, every menu item as a `kind:id` ref by category |
| `studio_set_selections` | writes the Studio session | change picks (`{"transition:whip": "allow"}`, `deny` or `clear`), pack, music, sound, pace (with `keepPauses`), export or reference mode (`influence`, `recreate`, `look` for Copy the look, or `off`), `useReferenceLook: true` (the board is set from the reference alone; `savedLook` in `studio_get_state` says when an earlier look is in use), `styleLook` (a saved style look or null), footage order (`footage`), `asIs`, `clips`, `glossary` and `brands`, `boost` (`on`, `off` or null: the soft shadow behind hard-to-read caption words), `safe` (the app the video is posted on, so words and logos stay clear of its bars and buttons: `{ preset, paid, disclaimer }` or the name alone, null for Instagram Reels again; skills/aigent-studio/safe-areas.md), and answer the user in the Studio chat with `reply`; a change that clears or denies something they picked from their references is refused until it carries `theySaid`, the id of their message that says so; the page updates live, and unknown names are refused; a change that does nothing returns `noChange` |
| `studio_run` | POSTs to the running Studio | start a draft or the one render the user watches on the Review and Render steps, then poll `studio_get_state`; `from: pieces \| take` drafts from the user's kept pieces or the whole take, `exports: { reel, clips, plain }` also renders each piece as its own reel or a plain clip in the same run; `sizes: ["9:16", "4:5", "1:1"]` picks the sizes of the reel (the 9:16 is always made; 4:5 is the Instagram Feed version) |
| `get_edit` | reads the running Studio | Your edit, as the page shows it on every step: making, from (pieces or the whole take), look, b-roll, sound, whether the current pieces are drafted, the next action; also `referenceMode`, `styleLook`, the saved `styleLooks` (names and summaries) and `match` (how close a Recreate or Copy the look draft is, an estimate) and `sizes` (what the next render makes: each size, what it is for and its file name) |
| `studio_start` | starts Studio in the background (as `npm run studio:agent`) | returns the URL and opens the page |
| `studio_wait_for_message` | long-polls the Studio chat (default 45 s) | the lines the user typed in the Studio page since you last read, marked seen, plus the session context; the page shows you as listening while it waits |
| `studio_get_pending` | checks the Studio chat without waiting | the same, for the start of each turn while you work in the terminal |
| `studio_reply` | writes to the Studio chat only | your answer to Studio message ids (`replyTo`), with an optional `patch`; those messages show as answered. `suggest: { patch, combo: { ids, reasons }, step, label }` adds an Apply button instead: nothing changes until the user clicks it, and a bad patch is refused first |
| `run_wizard` | changes the session (output, Look, Combo, reference) | a guided start (the page uses the builder now; a `goal` also sets the plan's pace and a line in Your notes): `wizard: reel` with `goal` (grow, sell, teach, clean), `look`, `choose: true`; `wizard: clips` with `clips` (1 to 12) and `ads`; `wizard: reference` with `url`. Returns what it did and the step that comes next |
| `get_video_plan` | reads the session | the Studio builder plan (`format: aigent-video-plan`, see [docs/specs/studio-builder.md](specs/studio-builder.md)): pace, words on screen, transitions, presenter effects, graphics, filters and when they show, repo feature, music and the user's notes for you; `summary` in plain words and `pending`, the choices the engine cannot draw yet. A session made on the classic steps is read into a plan |
| `set_video_plan` | changes the session | sets the whole plan, checked first with plain errors, then the picks exactly as the builder page sets them; `plan: null` clears it and keeps the picks. Repo feature on turns Frame breakout on unless repo mode stays on and the previous plan had it and this one does not, or `presenter.frame-breakout` is in `touched`. A non-repo template does not count as turning it off. Repo mode uses a 45/10/45 framed layout, 2-5 s full screen takeovers and 2-4 s picture changes unless the plan sets `bands`, `takeoverSec` or `swapSec`. The **Repo feature (breakout)** starter turns the mode on; add a repo link before Make |
| `list_templates` | reads the library | the Template Library: your templates (Built by you, from a teardown, copies), saved looks with no template yet, and the six starter templates (`readOnly`); each with `name`, `label`, `kind`, `source`, `createdAt`, `pace` |
| `save_template` | writes `looks/local/<name>/template.json` | saves the current builder plan as a named template, without notes; a name already used is refused. `teardown: true` saves the broken-down reference instead (Studio must be running) |
| `use_template` | changes the plan (Studio must be running) | starts this video's plan from a library entry by `name`, as Use a template on New video does; your notes stay out of it, and a reference (Influence, Recreate or Copy the look) steps aside. `edit: true` makes a saved look's choices your own. Returns the plan, its summary and what changed |
| `plan_checkpoints` | reads the job | the moments of the drafted video to look at against the builder plan (`{ id, time, what }`): first caption, hook end, call to action, each title coming in and settled, each named transition, each filter boundary, each repo shot |
| `check_frames` | writes `build/plan-check.json`; with `fix`, `cut.json` and `captions.js` | the measured plan checks (no model): filters only in the picked sections, only picked transitions where their timing keeps them, key words, titles, repo shots, a call to action, and the render's face, text and contrast checks; `fix: true` applies what it can, up to 3 rounds, then render again |
| `report_plan_check` | writes `build/plan-check.json` | an agent's looked-at checks (`looked: [{ id, selection, ok, note, time }]`), shown beside the measured rows in Review's Plan check |
| `clear_reference` | changes the look | take the reference off with every pick Influence added (and the Look or bed it set), as one undo; `undo: true` puts it back |
| `save_look` | adds a Look | save the current Look (pack, layer picks and the reference's look when one is in use) as `packs/local/<name>`; `fromReference: true` for a reference set to Recreate it or Just my footage; `styleLook: true` saves the reference's style as a style look in `looks/local/<name>` instead |
| `studio_add_reference_url` | POSTs to the running Studio | queues reference links to download and tear down |
| `studio_get_reference_teardown` | reads the session | the reference queue and each teardown summary (cuts, pace, BPM, beats, energy, captions, detected effects, menu suggestions) |
| `studio_reference_frames`, `studio_reference_hints` | ffmpeg, the breakdown | frames of a reference as JPG files with their times (`from`, `to`, `fps` or `times`, at most 48 a call, `next` to go on), and what the breakdown measured. `every: true` gives the next 180 frames, every one, on sheets, and remembers what the agent said it `saw`: a draft waits until all frames of every reference were looked at |
| `studio_reference_timeline` | `kit/frames_log.py` (Python with OpenCV) | what happens on every frame of a reference: words that come and go with their color, size and place next to the head, cuts, transitions, flashes, shakes and zooms; `frames: true` gives each frame with its numbers |
| `studio_reference_transitions` | `kit/tx_hints.py` | every cut of a reference with its likely transition and the word or beat it lands on |
| `studio_match_font` | `kit/title_fonts.py` | the closest font of ours and the colors of each title role in a reference, with a picture of the reel's title next to ours. `fetch` compares open fonts of Google Fonts too. The pair it makes is in the next draft by itself |
| `studio_use_reference` | Studio | another reference that is already read takes the lead; the chosen effects stay on |
| `get_word_edits`, `set_word_edits` | `jobs/<job>/word-edits.json` | titles, graphics, effects, cuts and shadows pinned to the words that are said; a graphic can be a scene you made, `iris` or `drifting-light`, in front of or behind the person. `words` on a title sets each word's time, place against the head and shoulders, size, angle, curve, font, color, layer and stay; `hero` marks its big word; `lock: { at, width }` keeps a title where it is, and says so when it can't; `density: "dense"` leaves no stretch of talk without text |
| `studio_judge` | `jobs/<job>/review/judge-<video>.json` | the strict judge: pass or fail with numbers and times, measured on every frame of the newest render, or of a quick render it makes first when the draft changed, against every frame of each reference. Missing and covered words, word timing, how long key words stand there, text density, stretches without text, text on the face, title size, colors, cut pace, cuts missed or extra, transitions, black or stray frames on a cut. Each flag says how to fix it |
| `studio_versions` | `jobs/<job>/versions/` | every change after the first draft is a version: list, `undo`, `redo`, `go` to one, or `compare` two with pictures of the changed cards. Studio writes what changed and what stayed the same under each reply |
| `studio_create_style` | `memory/styles/` | a style from a reel (`url` and `name`, then `ref` and `name` to take up its effects and fonts): every frame is read; fonts, colors, text, pace, cuts, effects with how to use each, and a contact sheet, kept as a skill |
| `studio_build_tasks` | `build-tasks.json` in the Studio folder | what references do and Studio cannot make yet, with frames of each. It fills when an effect list is saved and empties when the effect is built and saved |
| `studio_review_draft` | `jobs/<job>/review/draft.json` | the storyboard previews of a draft next to each reference's frames at the same moments, as sheets to read, and what is off: no text, text on the face, covered titles, text smaller than the reference uses, a call to action that goes too fast |
| `get_storyboard_previews` | `kit/studio/board-preview.mjs` | frames of each card as the render will draw it (words, full and split B-roll, scenes, graphics, and the middle of every drawn cut), as JPG files, and `problems`: text on that card nobody can read. A card with a problem is never ready |
| `studio_effect_catalog` | the Studio menu and the memory | every effect Studio has, with the ones the agent built before (`learned:...`). `kind`, `moment` or `ids` bring the whole `use` block: when, where, what it goes with, what to avoid, an example |
| `studio_save_effect_inventory`, `studio_get_effect_inventory` | `effects.json` beside `Reel.md`, `effects-library.json` in the Studio folder | every effect seen in a reference with its times and whether Studio has it, and the library of all references. An effect built before counts as there |
| `studio_effect_pick` | the Studio chat | asks the person which effects of their references they want, as a numbered list in the chat, and keeps their answer with the id of their message. A long list is the 8 the reels do most, in groups; each "more" from them shows the next part by itself (`more: true` when they ask in other words), and the numbers stay the same. Studio refuses a plan and a draft (409) until there is an answer |
| `studio_color_pick` | the Studio chat | one question in the chat, when the fonts of every reference are matched (`studio_match_font`): the pair of title fonts as a picture next to the reel's title, why it works and others to swap it for (each by a name people can say back, the reel it is from or the name of the pair, never an id), and four to six named palettes as swatches: one from each reference, the colors they used before, and some built from the reference and their own footage, without any color they said they are over. Their pick sets the fonts and colors of the titles, role by role. With a reference a draft waits for the colors |
| `studio_watch` | the quick preview | every frame of a card or a stretch of the draft, on sheets, with what the text check found there, before any render |
| `studio_memory_index`, `studio_memory_get` | `jobs/.studio/memory/` | what Studio remembers from earlier videos: lessons, styles, references, effects the agent built, and the built-in effect skills. Read the index first, load only what fits |
| `studio_memory_lesson` | `memory/lessons/` | keep a lesson; the same point again is merged and counted |
| `studio_save_to_library`, `studio_use_library_item` | `memory/effects/` | save what the agent built with its parameters, its `use` block, the reference it came from and a picture; put it on words of any later video |
| `studio_save_style`, `studio_use_style` | `memory/styles/` | keep the style of a video after the person's yes in the chat (`message`), as a skill of its own (`SKILL.md`), and use any saved style on another video |
| `studio_job_notes` | `jobs/<job>/NOTES.md`, `notes.json` | what was asked, decided, pushed back on and signed off in this video, with the chat messages |
| `studio_names` | `jobs/<job>/names.json` | the names of the video, written on screen letter for letter. With nothing: the list. `remove` takes back one that was learned wrongly: it stays out, wherever it was learned, until the person writes it again or it is added. `add` gives one that was not found. Draft again after a change |
| `find_reference_recipes` | reads `library/recipes/` (no network, no model) | the closest 2 to 3 recipes of real top reels for a brief (`topics`, `text`, `energy`, `density`, `style`, `asks`, `n`): a compact card each (summary, pacing, type and font pairs, effects by word kind, placement, palette, the creator style skill). `id` returns one recipe's full timeline, `list: true` the styles and ids. Call it before you storyboard |
| `studio_plan_video` | `notes.json`, `word-edits.json` | the plan before a draft: what fires on each part of the script and why, in plain words for the person. Their yes goes in as `message`. A draft the agent starts waits for a plan |
| `waive_flag` | `jobs/<job>/storyboard.ready.json` | keep one plan flag the person chose on purpose: `card`, `drift`, `why`, `message`; noted, shown on its card, blocks neither sign-off nor render (text faults are never waived) |
| `approve_storyboard` | `jobs/<job>/storyboard.ready.json` | sign off storyboard cards for a person who said so in the chat: `message` (newer than the last change), `cards` or all |
| `studio_review_render`, `studio_judge_render` | `jobs/<job>/review/` | a report on the newest render with sheets of it above each reference, then the agent's score with what it saw; gaps become lessons. Neither changes the video |
| `studio_run_report` | the notes, plan, reviews and memory | what was asked, chosen and why, what came from which reference, what was saved or reused, scores, warnings and gaps |
| `set_reference_titles` | Studio's `POST /api/reference/titles` | send the designed titles you read from a reference's title sheets (1.29.0). `titles`: a list, each with `start` and `end` in seconds, `lines` (1 to 3, as designed), and when you saw them `key` (the key word), `font` (italic serif, serif, sans, script or mono), `glow`, `build` (word, letter or line), `effect` (type, slot-roll, count-up, stack-fade, decode, split-flap or none), `exit` (blow-up, polaroid, glitch-slice, dip-black or none), `swap` (slot-roll: the words that roll) and `count` (count-up: `from`, `to`, `unit`, `final`). The fields may come in two groups, `set` (lines, key, font, glow) and `move` (build, effect, exit, swap, count). A title you can see and cannot read is `{ start, end, unread: true }`: it is left out, never guessed. `ref`: a reference id, or leave it out for the one in use. They are checked, kept as `titles.agent.json` beside the teardown and the recipe is made again; bad input is refused with the reasons. `studio_get_reference_teardown` returns `titles.sheets` (the pictures, full paths), `titles.instruction` (what to look for) and `titles.agentTitles` (what was sent before) |
| `studio_settings` | reads or writes `jobs/.studio/settings.json` | download folder, renders folder, chat backend, action notes |
| `list_scripts` | reads `jobs/.studio/scripts/<job>/` | the user's scripts: title, words, seconds at its WPM, sections, who wrote it |
| `get_script` | reads one script | full text with `[hook]`, `[body]`, `[cta]` and `[pause]` marks |
| `write_script` | writes one script | creates or replaces a script; the page shows it at once. Follow `skills/script-craft` (skip a word-for-word recreate), then run a humanizer skill on the draft (`skills/humanizer`) |
| `set_output` | changes the Cut step's choice | what to make from the take: format (short, long, square), length (short, medium, long), kind (full, clips, both), split, clips, goal (organic, ad), adCuts, cta, and under More aspect, seconds, clipSeconds, max; returns the one-line summary |
| `get_cuts` | reads the Cut step | the take, its length, the choice and summary, the transcript as numbered sentences with times, and the candidates with ranges, score, reason and keep; `find: true` runs the rules first |
| `find_highlights` | finds moments in a long talk | transcribes locally if needed, then up to `n` complete moments (default 10, `min` to `max` seconds) with a score, reason and start time; poll `get_highlights` while it transcribes |
| `get_highlights` | reads the Highlights view | the source talk, transcript status, the brief, and the candidates |
| `score_highlights` | sends your scores | `{ scores: [{ id, or start and end, score, reason }] }`; times snap to sentence ends |
| `pick_highlights` | uses moments as the take | extracts the ticked ids (or `ids`) as trimmed files and moves on to Cut; the original talk stays on disk |
| `set_cuts` | replaces the candidates | your picks, `[{ kind, ranges: [[start, end]], score, reason, label }]`, labelled as scored by you |
| `render_cuts` | renders | every kept candidate (or `ids`) as its own video, one after another; `file: true` only saves each as a plain clip |
| `get_lines` | reads the Lines view | every line of the take with its number, times on the audio, length, text, keep and hint (retake or fragment, and why), the bites so far and the clean take |
| `set_bites` | replaces the bites | your picks, `[{ name, lines: [line numbers in play order], reason }]`, plus `keep` per line, `clean: true` for the clean take, `replace: false` to add; labelled as picked by you |
| `render_bites` | renders | every bite (or `ids`) as its own video; `file: true` only joins the lines into one plain file |
| `list_broll` | reads the B-roll step | every beat of the draft (number, times, caption words), `brief` and `candidates` on every B-roll slot of the plan (what it should show, and the best Vault items for it with a reason each), `need` on a B-roll slot from the plan with no clip yet (what it should show and `ask`, the instruction to capture it), what fills it and how it sits (full cutaway, split top panel, picture in picture, framed cards), pending ideas and generate asks, the sources that are on, and the library (`q` searches it) |
| `replace_broll_file` | changes a library clip | `clip`, `file`: a fixed file for a clip that keeps its id, so every spot, plan and colour pick that uses it shows the new file on the next draft or render; the old file stays beside it (nothing is deleted); a video for a video, a picture for a picture (`POST /api/broll/replace?id=&name=` with the bytes is the same for the page) |
| `add_broll` | adds to the library | one of: `run` (a fast run: 2 to 40 library clip ids or public links in play order, cut on the beat as one insert, each shown whole; `step`: `half` or `beat`), `card` (chart, counter, quote, code, terminal, an HTML scene, or an animated built-in: kinetic, list, icon, diagram, versus, mockup, emoji, headline, still; made on this computer), `url` (a scrolled capture of a public page), `stock` (top Pexels or Pixabay result, with the user's key) or `file`; `beat` and `place` also put it on a beat. `type` (testimonial, product-demo, screen-recording, lifestyle) says what a file is; `raw: true` with a file cuts it into pieces on whole words first. |
| `suggest_broll` | proposes | ideas per spot (`beat: n`; `clip`, `query` or `card`, `place`, `why` and `offset`) that wait on the B-roll step for the user to approve or dismiss |
| `get_broll_research` | reads | the B-roll shots that want real footage from a free library (`beat`, `line`, `brief`, `query`, `kind`, `seconds`, `avoid`), the libraries usable now, the license rules in two lines and the content type. The built-in cards stay until you place something better |
| `search_free_library` | searches | every free library for `query`, then for fewer of its words, clips before photos (`asked` says where it looked); or one of them with `provider` (`openverse`, `commons`, `nps`, `nasa`; `pixabay` or `pexels` with the user's key) and `kind`; `subject` (exactly what to show) and `setting` (the place of the take) rank the results, and `clash` says what is wrong with one; every result has its license and author from the library's own API. Only the search words leave the computer |
| `use_found_asset` | places | a `search_free_library` result on a `beat` (`provider`, `extId`, `query`, `why`). Studio checks the license with the library again, refuses BY-SA, NC, ND, unknown and people, downloads from the library's own host and writes the credit. Returns `{ placed, license, credit }` or `{ refused, why }` |
| `web_search` | searches the web | `query`, `kind` (web, images or videos). No key |
| `fetch_image` | downloads, adds to the Vault | one picture by its `url`; `clean: true` clears a plain background. One with a play button or a stranger's face is refused, unless `as_is: true` |
| `capture_page` | visits one page, adds to the Vault | a picture of a public page; `full_page`, or `selector` for one element; `phone: true` (or `"frame"`) takes it as a phone shows it, 1080x1920, `find` scrolls to words on it, `without` leaves out the lines with some words. Fine print (a price, a member count, a guarantee, a discount), videos and strangers' faces are taken out, unless `as_is: true`. On a B-roll spot it is shown as a page card: the top of the page with its name and picture, or its name in the look of the reel |
| `fetch_screenshots` | visits a few pages, adds to the Vault | the real screenshots of a site, app or repo (`name`, `url` or `github`): demo pages, README pictures, home and repo page |
| `fetch_clip` | downloads, adds to the Vault | real footage of `query` from every free library, a photo only when none has a clip, its license checked with the library. `look` is a sheet of its frames with times, `others` more finds (`take` one), `asked` where it looked |
| `compare_scene` | measures | moments of a reference next to a motion track or a video: the picture pair and what differs (place, size, text) |
| `fill_slot` | changes a slot | put a clip on a beat, change its place, offset, length or in point, or clear it. `box: { x, y, w }` places a picture in picture; one that would cover the face fills the frame instead. `clear` and `all` together take b-roll off every spot (library clips stay). `generate` only asks: the user sees the estimate and approves on the page |
| `clear_broll` | changes the timeline | take b-roll off every spot, like **Clear all B-roll**; `undo: true` puts the last clear back. Library clips are never deleted |
| `pick_broll` | proposes, may place | the rules Studio runs after every draft: about one idea every 6 to 10 s (`gap`, or `all`), numbers as counter cards, quotes as quote cards, else library or stock; `fill: true` places what is free (never a generate). `auto` turns "picks itself after each draft" on or off |
| `add_spot` | changes the spots | split a spot at `at` seconds, or `remove: true`; placed b-roll stays on its words |
| `add_testimonial` | changes the Combo | play a testimonial piece (from a raw upload, `add_broll` with `file`, `type: testimonial`, `raw: true`) in the reel with its own sound, `after` one of your pieces; `remove: true` takes it out. Draft again to hear it |
| `get_pieces` | reads | the take's pieces: every line with its category (hook, story, tip, proof, list, cta, aside, retake), times, score and topics, and the user's Combo (ids in play order, a reason each, who built it) |
| `set_combo` | changes the Combo | the piece ids in play order with an optional reason each (`reasons`), `cats` to move pieces to another category, `clear: true` to empty it. The Combo drafts and renders ahead of the kept cuts |
| `choose_combo` | changes the Combo | Let AI choose: the strongest hook, the best middle in the take's order up to the length, the CTA last, each with a reason |
| `list_outputs` | reads | every rendered version of this video with the settings that made it and whether it can re-open; `all: true` adds the other videos |
| `add_to_vault` | adds to the Vault | a `file` on this computer or a `link` (captured like `capture_link`); `mine`, `title`, `tags`, `brand`, `description`. The same file or link twice returns the item already there. Someone else's video or post is saved as reference only and is never placed |
| `capture_link` | adds to the Vault, visits one page | a public page the user confirmed, opened in a fresh browser with no cookies: share image, title, the top, the full page, a short scrolling recording and the text on it. `slot` also offers it on that B-roll slot, where it waits for the user's yes. Never a signed in page |
| `search_vault` | reads | plain words over names, tags, brands, page titles and page text, with `kind`, `source`, `tag`, `used` and `rights`; `slot` ranks for that slot's brief with a reason each. Words only: no picture or path unless the user turned on "Let my agent see Vault pictures" |
| `set_broll_brief` | changes the plan | rewrite what a slot should show: `slot`, `subject`, `shot` (screen recording, product, hands, place, person, graphic), `setting` (the place of the take), `why`. The card shows it and the Vault is matched again |
| `broll_providers` | reads | each provider key as set or not and where from (env or Studio settings), never the key; which sources are on; whether generating is allowed |
| `buffer_channels` | reads | the user's Buffer channels (id, name, service) with each network's video length and caption limits, and whether a Buffer key and a video host are set up; never a key |
| `buffer_post_reel` | sends to Buffer | a rendered reel to the picked channels (ids, or a service such as `instagram`), one post each, saved as Buffer drafts unless `mode` is `queue`, `schedule` (with `dueAt`) or `now` (needs `confirmNow: true`, only when the user asked to publish now). Uploads to the user's R2 or Cloudinary, or takes `url`, a public https link; re-encodes to H.264 when needed; skips channels the reel is too long for. `placements: { "<channel id>" or "instagram": "feed" }` makes an Instagram Feed post, which is sent the 4:5 file of the same version (skipped with `needs: "feed45"` when it is not made yet; a 9:16 never goes to the Feed). See [posting.md](posting.md) |
| `get_publish_kit` | reads the kit on Render | the cover still, post copy per platform, and the ZIP beside a finished reel |
| `set_post_copy` | saves post copy | `{ copy: { title, description, hashtags } }`; refreshes the ZIP; does not post |
| `make_publish_kit` | makes the kit | a cover with the title off the face, post copy, and a ZIP of the reel, the .srt, the cover and the copy |
| `reopen_reel` | restores `jobs/<job>/reel-vN.build/` into `build/` | brings back the build behind a finished reel (cut.json, captions.js, choices) after a later Draft replaced it; the build it replaces is kept as `draft-<time>.build/`. Then edit and run the reel with `--rebuild` |
| `list_videos` | reads | every past Studio video (job), newest first, with its last change, reel count, footage count and whether Studio saved its session; the open one is `current` |
| `new_video` | changes the session | clears the board for a new video, like **New video** in Studio: footage, clips, cuts, reference, b-roll, review, the draft and the chat reset for the new job. `keepLook` (default true) keeps the pack, picks, music, sound, pace, export and brand logos for this video, including when the user later uploads footage. After a Recreate, Copy the look or Influence it is your own look, not the reference's; Save as a new Look keeps the reference's. `name` is cleaned like the job field (empty: `video-<date>`); a name already in use is refused. Never deletes a file; the old job's session is saved to `jobs/.studio/videos/<job>.json`. Refused while a draft, render, download, take, transcript or generation is running. Uploading new footage onto a board that already has an edit also starts a fresh edit on this job (the look stays only when `keepLook` was set). Review shows only the current draft; earlier reels stay in Outputs (`list_outputs`) |
| `open_video` | changes the session | opens a past video from `list_videos`: its saved session comes back as it was left, or, for a job Studio never saved, its footage and reels load so Outputs and Edit this reel work. The current video is saved first |
| `cut_range` | writes `jobs/<job>/manual-cuts.json` | cut a stretch out of a clip (`job`, `clip`, `from`, `to` in clip seconds, or take seconds with `source: true`); it applies on the next draft as a jump with short audio fades |
| `find_noises` | reads the clips' audio | short non-speech sounds (0.08 to 0.3 s) inside pauses: clip, times, the words around them and a ready `cut_range` call |
| `setup_status` | reads what is installed | each dependency (Node packages, Python and requirements, ffmpeg, Chrome, the Whisper model, yt-dlp, instaloader, the effects pass and the person mask weights, the humanizer skill, the Studio page) as ready or missing with its one fix, plus `forUser`, the plain-words list of what only the user can do. Run `npm run setup:all` for the rest |
| `studio_takes` | reads or writes the session | takes filmed with Record now (file, thumbnail, seconds, status, kept); keep, unkeep or discard one, or `only` to keep one and take the others out of the footage |

The Studio tools work on the same session file as the page. The Studio chat is its own channel: answer page messages with `studio_reply`, keep the terminal conversation in the terminal, and set `origin: "terminal"` on `studio_set_selections` for edits asked in the terminal (Studio then shows only a one-line action note). Setup per agent and the chat loop: [AGENTS.md](../AGENTS.md#studio-set-it-up-and-be-the-agent-in-it), so the assistant and the page stay in step ([docs/studio.md](studio.md)). Each other call returns the command line, its exit code and the end of its log as text, and the command's JSON result (the last line it prints with `--json`) as structured content. A value the contract does not list (a `look` or `export` name that does not exist) is refused before anything runs.

Install the kit first ([INSTALL.md](../INSTALL.md)): `npm install`, the Python venv with `PYTHON` set, and Chrome. The server finds the repo from its own path, so any working directory works. Use the absolute path of your checkout below (`/path/to/aigent-talking-head`).

Rendering takes a few minutes on a CPU. Give the client a long tool timeout (10 minutes or more) for `render`, `draft` and `verify`.

## Claude Code

```
claude mcp add aigent-talking-head -e PYTHON=/path/to/aigent-talking-head/.venv/bin/python -- node /path/to/aigent-talking-head/kit/mcp.mjs
```

Add `-s user` to have it in every project. Set `MCP_TOOL_TIMEOUT=900000` in your environment for long renders. Check with `claude mcp list`.

## Cursor

`.cursor/mcp.json` in your project (or `~/.cursor/mcp.json` for every project):

```json
{
  "mcpServers": {
    "aigent-talking-head": {
      "command": "node",
      "args": ["/path/to/aigent-talking-head/kit/mcp.mjs"],
      "env": { "PYTHON": "/path/to/aigent-talking-head/.venv/bin/python" }
    }
  }
}
```

Then enable it under Settings, MCP.

## Codex

`~/.codex/config.toml`:

```toml
[mcp_servers.aigent-talking-head]
command = "node"
args = ["/path/to/aigent-talking-head/kit/mcp.mjs"]
env = { PYTHON = "/path/to/aigent-talking-head/.venv/bin/python" }
tool_timeout_sec = 900
```

Or `codex mcp add aigent-talking-head --env PYTHON=/path/to/aigent-talking-head/.venv/bin/python -- node /path/to/aigent-talking-head/kit/mcp.mjs`, then add `tool_timeout_sec` to the entry it writes.

## Over HTTP

A running Studio answers MCP itself at `http://127.0.0.1:<port>/mcp` (Streamable HTTP; `kit/studio/mcp-http.mjs`), with the very tools above: same names, same handlers, same results as `npm run mcp`.

- **What happens:** each call is a request of its own, with no session to keep. When the stdio pipe of an agent drops while Studio still runs (fleet 9: "the Studio MCP dropped mid-session while the server stayed up"), the agent goes on over HTTP where it was, and a restart of the agent or of Studio loses nothing. The page names the agent from its handshake, as on stdio.
- **When:** add it next to the stdio server, or switch to it when the Studio tools stop answering: `claude mcp add --transport http aigent-talking-head-http http://127.0.0.1:4757/mcp` (Claude Code; the port is the one Studio printed, and `npm run studio:connect -- print` shows the line), or `{ "url": "http://127.0.0.1:4757/mcp" }` in a client that takes a URL. Studio must be running (`npm run studio:agent`); `studio_start` over HTTP finds it already up.
- **Where:** this computer only. Another host name (a page that points a name at this computer) and a cross-site page are refused; only POST is answered.
- **Avoid:** two agents on one Studio at once (they share the session the page shows, and the name of the last one to connect). Without any MCP the page's own API still works: `POST /api/broll/upload`, `POST /api/broll/slot`, `POST /api/render` and `POST /api/task/cancel`, as JSON on the same port.

## The flow

1. `menu` (and `list_effects` for transitions, title entrances or caption entrances, `list_packs` for whole looks), and ask the user what they want (and which platform: `tiktok`, `reels`, `shorts`, `feed45`, `square`).
2. `draft` with `videos: ["inbox/take.mov"]` and `name` (plus `pack`, and `lock` for anything the user pinned). Then `explain` with `job` and show the user what was picked and why; change picks with `explain` and `apply: true`, or `set_locks`.
3. `plan` with `job`. Show the user the proposed lines in `jobs/<job>/Reel.md` and change them together. Misheard names go in its `## Aliases` section.
4. `validate` with `recipe: "jobs/<job>/Reel.md"`.
5. `render` with `recipe`, `clips: "jobs/<job>/clips"`, `name`, `force: true` and `export`.
6. `verify` with `job` and `export`. Hand over `structuredContent.file` only when `ok` is true, after you look at `structuredContent.contact`.

Without MCP, the same results come from the CLI: pass `--json` to `reel`, `plan`, `verify` or `export` and read the last line.
