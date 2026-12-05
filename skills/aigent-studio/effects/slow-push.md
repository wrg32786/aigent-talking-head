---
name: slow-push
kind: effect
moments: claim, story, cta
---
# Slow push

A slow cinematic push-in to your face while the room melts out of focus.

**Use it when:** The speaker has a longer, serious stretch: a confession, an explanation, the ask. The camera creeps closer and the room blurs.
**Where:** The whole picture moves in on the face. Captions stay sharp and in place.
**Goes with:** The moody look for a sad part. End it on a cut, because the zoom snaps back.
**Avoid:** Stretches under 3 seconds. lean-in, locked-on or another camera move at the same time. A take that is close already, which turns soft.
**Example:** On "I nearly gave up that winter", the camera starts creeping closer on "nearly".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "slow-push" }] } }`.
3 to 8 s, calm energy. Captions: Camera move; captions stay sharp on top.
