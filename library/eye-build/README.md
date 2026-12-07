# Building a trained-eye entry

Offline tooling, not part of Studio's runtime. It turns one public reel into `library/eye/<account>/<shortcode>.json`. Run it from this folder with the kit's Python (OpenCV and faster-whisper, as `npm run setup` installs them) and `REELS_DIR` pointing at the downloaded reels (`<REELS_DIR>/<account>/<shortcode>.mp4`, plus the dense sheets' `events.json` from the first library build for the cut times).

1. `python measure.py <account> <shortcode> out/<account>/<shortcode>`: the face on every frame (kit/facezone.py, YuNet), the spoken words with their times (faster-whisper small.en), the cuts and where each lands against the words, and three frame sheets (the first 1.75 s every quarter second, the key moments, the last 3 s) with a 10% grid and the measured face drawn on, so sizes and head placement can be read off the pixels.
2. `./read_frames.sh <account>/<shortcode>`: one vision read of the three sheets with the measurements (`codex exec -m gpt-6.2-astra`, read only). The prompt (`make_prompt.py`) asks for a frame time on every claim and a principle from `library/eye/principles.json` on every "why".
3. `python fontmatch.py <account> <shortcode>`: cuts each title the read found out of the full frame and matches it to our faces with kit/title_fonts.py.
4. `python assemble.py <account> <shortcode>`: writes the entry. `node tests/library-eye.test.mjs` checks it.

Only public reels, downloaded without a login. Never commit the videos or frames: an entry is study notes, see library/CREDITS.md.
