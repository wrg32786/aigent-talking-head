---
name: headline-wall
kind: effect
moments: proof, number
---
# Headline wall

Your own headlines pile up behind your head, then a total pops in front.

**Use it when:** The speaker gives a track record in headlines that ends on a total. Posts pile up behind them, then the sum pops out.
**Where:** Headlines behind the head, the total on the chest in the caption band. Set captions to off, or they land on the headlines.
**Goes with:** Start it about 1.3 seconds before the total is said. A plain shot after it.
**Avoid:** Fewer than 6 real headlines: they repeat to fill the wall. A total nobody can check. Close shots, where the total sits too low. profile-wall in the same reel.
**Example:** On "seven posts, 672 thousand views", headlines pile up from "seven" and the total pops in with the number.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "headline-wall", fields: { text: "...", total: "...", label: "...", handle: "..." } }] } }`.
It needs text: headline::meta joined with |; total: the total, e.g. 672K; label: label under the total; handle: handle on each card (injected). Use words the person says.
3 to 5 s, high energy. Captions: The total pill lands at 60% or lower; read a check frame.
