---
name: broll-split
kind: effect
moments: proof, name, number
---
# Broll split

Split screen: b-roll on top with a price-tag sticker, you on the bottom.

**Use it when:** The line is about one thing people should see, with a price or a number on it. It fills the top half.
**Where:** The picture is on top, the speaker slides into the bottom half, face in the caption band. Captions move up onto the picture.
**Goes with:** A full frame of the speaker right after it. The price tag graphic instead, when the speaker should stay in place.
**Avoid:** Clips that have to move: only one still frame shows. No picture of the thing. Close shots, where the chin drops below the safe area. split-headline nearby.
**Example:** On "this microphone cost me 40 dollars", the microphone fills the top half on "microphone" with a $40 tag.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "broll-split", fields: { images: "...", text: "..." } }] } }`.
It needs images: folder with the b-roll image or clip; text: price tag. Use words the person says.
2 to 4 s, medium energy. Captions: You move to the bottom, so the caption band may sit on your face; hide captions or check frames.
