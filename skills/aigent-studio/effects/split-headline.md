---
name: split-headline
kind: effect
moments: hook, claim
---
# Split headline

A headline card slides down and pushes you into the bottom of the frame.

**Use it when:** The line is the promise of the whole video in one sentence. People can read it with the sound off.
**Where:** A card over the top third pushes the speaker down, face in the caption band. Set captions to off, or they land on the card.
**Goes with:** lean-in on the next line, once the speaker is back in place.
**Avoid:** A low or close face: the chin drops below the safe area. More than 8 words. broll-split or cover-star nearby. Once a reel.
**Example:** On "I cut my editing time in half", the card slides down on "I" with half in a green box.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "split-headline", fields: { text: "...", pill: "..." } }] } }`.
It needs text: lines joined with |; pill: pill text. Use words the person says.
2.5 to 4 s, medium energy. Captions: You move down, so the caption band ends up over your face; set captionY lower or hide captions.
