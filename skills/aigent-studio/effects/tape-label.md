---
name: tape-label
kind: effect
moments: claim, name, cta
---
# Tape label

A level strip of yellow tape with your line lands on your chest.

**Use it when:** The line labels something in a few words: a person, a product, where the link is. A strip of yellow tape sticks the words on.
**Where:** On the chest, in the caption band. Captions and titles hide.
**Goes with:** A shot with nothing else on the chest. lean-in on the next line.
**Avoid:** More than 30 letters, which run off the sides. A sticker or another big word at the same time. More than twice a reel.
**Example:** On "I am still a beginner at this", tape reading "still a beginner" lands on the chest on "beginner".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "tape-label", fields: { text: "..." } }] } }`.
It needs text: the line. Use words the person says.
1.5 to 3 s, medium energy. Captions: It is a caption-style label on the caption band; hide captions for this window.
