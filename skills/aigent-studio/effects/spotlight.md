---
name: spotlight
kind: effect
moments: reveal, story
---
# Spotlight

Kills the lights and keeps you lit, with an optional glowing word behind you. look=sparkle (alias glitter-spotlight) adds golden rays and sparkles.

**Use it when:** This is the line people must hear: a confession, the main idea. The room goes dark and only the speaker stays lit.
**Where:** The whole room behind the speaker, while the camera eases in. A glowing word can sit behind the head. Captions stay.
**Goes with:** orbit on top of it, so its covers stand out. A pause right before the line.
**Avoid:** A dark take, or dark clothes on a dark wall. moody, the timeline effect or led-sign at the same time. More than twice a reel.
**Example:** On "here is what nobody tells you", the room goes dark on "nobody".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "spotlight" }] } }`.
2 to 4 s, medium energy. Captions: Darkens the room; captions stay bright on top.
