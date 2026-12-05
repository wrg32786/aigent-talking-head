---
name: noise
kind: effect
moments: hook, proof
---
# Noise

Your reels (or frames from this clip) pile up behind your head, one every quarter second.

**Use it when:** The line says how much there is of something, like 90 reels or a crowded feed. The growing pile shows the amount.
**Where:** Behind the speaker, over the wall from the top down to the chest. Set captions to on, or they jump to the top and land on the pile.
**Goes with:** A plain shot before it. backdrop-word on the next line, once the wall is clear again.
**Avoid:** Close shots and busy walls, where the pile is lost. With no covers given it repeats this take. Once a reel, away from orbit, carousel-spin and fan-build.
**Example:** On "I posted 90 reels in 90 days", reel covers start piling up behind the head on "90 reels".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "noise" }] } }`.
2 to 4 s, high energy. Captions: Cards land anywhere behind you, including behind the caption band; read a check frame for legibility.
