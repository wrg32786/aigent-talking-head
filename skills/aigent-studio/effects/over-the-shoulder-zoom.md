---
name: over-the-shoulder-zoom
kind: effect
moments: number, proof
---
# Over the shoulder zoom

The camera pushes into one top corner and a liquid glass graph pops beside your head, pulls back, then the other corner with a second graph.

**Use it when:** The line has two numbers back to back: one post, then the total. Each gets its own graph beside the head.
**Where:** The camera swings to one side of the face and a graph pops in there, then to the other side. Captions stay.
**Goes with:** Start it about 2 seconds before the first number. A calm line before it, and no title during it.
**Avoid:** Close shots: at double zoom the face hides the graphs. A $ or + before a number, which shows 0: write 197K. One number only: use liquid-glass-graph.
**Example:** On "look at this, one reel got 197K and all seven got 672K", it starts on "look" and a graph pops in at each number.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "over-the-shoulder-zoom", fields: { text: "...", to: "..." } }] } }`.
It needs text: two labels joined with |; to: two numbers joined with |, e.g. 197K|672K. Use words the person says.
4 to 6 s, high energy. Captions: Graphs sit at 25% height.
