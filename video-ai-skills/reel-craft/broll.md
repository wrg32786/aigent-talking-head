# The B-roll ledger

After the footage ledger and the B-roll rules of Nate Herk's [herk-edit-kit](https://github.com/nateherkai/herk-edit-kit) (MIT, with the kit's use-permission notice; `.claude/skills/short-form-edit/scripts/validate-footage.mjs` and `docs/EDITING-PLAYBOOK.md`), in our own words. Studio reads the shots where they already are, in `cut.json` `inserts`, so nobody keeps a ledger by hand (`kit/broll-ledger.cjs`). Each warning comes back in the judge as `b-roll ledger`, with `at`, `what` and `fix`. They are warnings only, and nothing waits on them.

## What is measured

- **Each scene plays once a reel.** A shot is known by its stock clip's own id, or else its file name, and by a fingerprint of the file (its size and the first megabyte), so a copy under another name is still the same footage. The same interval twice, or overlapping, is a repeat. Another moment of the same file less than 2 s away is the same scene again (reuse). A moment further off is another scene, and fine. A still picture has one scene. Why: a second showing of a shot the viewer has seen reads as padding.
- **Footage blown up past what it holds reads soft.** A shot over the whole frame that has to grow more than 2 times its own size (a landscape clip fills the frame's 1920 px height, a tall one its 1080 px width) is named. A 1280 x 720 stock clip grows 2.7 times. Look for sharper footage, 1080 tall or more for a landscape clip, or put it in a panel (`place: "top"`). This was the elk shot on 2026-12-06.
- **Video beats a still.** A still picture over the whole frame, not cropped to the part that is talked about, is named. A page or a picture cropped to its phrase (`region`) in a panel is fine. Why: a shot that does not move is the fastest tell of an AI edit.

## What the agent decides (not measured)

- Prefer, in order: real footage of the thing named; a real screen recording zoomed into the part being talked about; an animated example, labelled as one; AI video for a concrete metaphor; a short crop of a real page on a name or a price.
- Crop to the phrase, never a whole page shrunk to phone size. Zoom small UI until it fills its panel: small UI floating in empty space reads as an AI edit.
- Fit the whole action and its result before you tighten a crop. A filled frame is no use if the viewer cannot see what happens.
- Never invent a number, a result or a test that passed to decorate a claim.
- AI video often cuts to a second angle around 2.5 to 3 s, and text on AI screens turns to gibberish. Use the first continuous seconds and keep screens small in the frame.
