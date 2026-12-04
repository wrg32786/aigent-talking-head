# My styles: make one from a reel, use one, build what is missing

Read this when they say "make a style from this reel", "make it like ...", "like last time", or when a reference does something Studio cannot do yet.

## Create a style from a reel

They paste a link or drop a file and say it is a style, or press **Create from a reel** under My styles. It never touches the open video.

1. `studio_create_style { url, name }` starts it. Studio downloads the reel, reads every frame, and keeps the style by itself: fonts, colors, how much text, pace, cuts and a contact sheet.
2. Then do what only you can: go through its frames and save its effects ([EFFECT-INVENTORY.md](../EFFECT-INVENTORY.md)), and match its fonts (`studio_match_font`).
3. `studio_create_style { ref, name }` takes up what you added. `needs` says what is still missing, `toBuild` what Studio cannot do yet.

## Use a style

"Make it like Elk reel", "my usual style": `studio_use_style { name }`. Do it on your own when a saved style fits what the video is for (`studio_memory_index` lists them). Then plan the beats in that style.

## Keep the style of a video they like

"I like this": `studio_save_style { name }`, show them the points, and save after their yes (`message`). It is kept as a skill of its own (`SKILL.md` in its folder), with when to use it and how to make it again.

## What a reference does and Studio cannot

Saving an effect list puts every `missing` or `partial` effect on the build list, with frames of it. `studio_build_tasks` shows them.

1. `studio_build_tasks { take: id }`: Read its `frames`, then build it with `studio_make_scene`, title effects put together with `set_word_edits`, `build_scene`, `build_mf_scene` or `build_3d`.
2. Look at the preview next to the frames. Does it look the same?
3. `studio_save_to_library` with `from: { ref, id }`. The task closes, and every list says Studio has it.
4. Cannot be built here: `studio_build_tasks { drop: id, why }`, and tell them in plain words.

Work on these while something renders, and before the draft when the opening or the ask needs one.
